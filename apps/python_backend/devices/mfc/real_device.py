"""MFC serial driver used directly by the local runtime."""

from __future__ import annotations

import threading
import time
import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from devices.mfc.common import ErrorCategory, MfcCommLogManager, MfcError, validate_mfc_setpoint


@dataclass
class ConnectRequest:
    port: str
    baudrate: int = 19200
    timeout: float = 1.0


@dataclass
class DeviceInfo:
    device_address: int
    gas_type: str
    max_flow_sccm: int | None

    def model_dump(self) -> dict:
        return {
            "device_address": self.device_address,
            "gas_type": self.gas_type,
            "max_flow_sccm": self.max_flow_sccm,
        }


class MfcSession:
    def __init__(self, comm_log: MfcCommLogManager, connection_id: str):
        self.ser: Any = None
        self.devices: dict[int, DeviceInfo] = {}
        self.comm_log = comm_log
        self.connection_id = connection_id
        self.lock = threading.Lock()

    def connect(self, port: str, baudrate: int, timeout: float) -> None:
        import serial

        try:
            self.ser = serial.Serial(port=port, baudrate=baudrate, timeout=timeout)
            self.comm_log.add_log("CONNECT", f"Connected to {port}", self.connection_id)
        except Exception as e:
            raise MfcError(f"Connect failed: {e}", ErrorCategory.DEVICE) from e

    def disconnect(self) -> None:
        if self.ser and self.ser.is_open:
            self.ser.close()
            self.comm_log.add_log("DISCONNECT", "Disconnected", self.connection_id)
        self.ser = None

    def _checksum(self, data: bytes) -> int:
        return sum(data) & 0xFF

    def _exchange(self, cmd: bytes, value_size: int) -> bytes:
        # CS100: ACK + host address/STX/read/length + class/instance/attribute
        # + payload + pad/checksum. A local RS485 echo may precede the ACK.
        response_size = value_size + 10
        with self.lock:
            if not self.ser or not self.ser.is_open:
                raise MfcError("Device not connected", ErrorCategory.DEVICE)
            response = bytearray()
            try:
                self.ser.reset_input_buffer()
                self.ser.write(cmd)
                self.comm_log.add_log("TX", cmd.hex().upper(), self.connection_id)
                deadline = time.monotonic() + 0.2
                while time.monotonic() < deadline:
                    count = self.ser.in_waiting
                    if not count:
                        time.sleep(0.002)
                        continue
                    response.extend(self.ser.read(count))
                    if response.startswith(cmd):
                        del response[:len(cmd)]
                    if not response or cmd.startswith(response):
                        continue
                    if response[0] == 0x15:
                        raise MfcError("设备拒绝命令（NAK）", ErrorCategory.PROTOCOL, retryable=False)
                    if response[0] != 0x06:
                        raise MfcError("缺少有效的 CS100 应答", ErrorCategory.PROTOCOL)
                    if len(response) < response_size:
                        continue
                    header = bytes([0, 2, 0x80, value_size + 3]) + cmd[4:7]
                    if (len(response) != response_size or response[1:8] != header
                            or response[-2] != 0 or response[-1] != self._checksum(response[1:-1])):
                        raise MfcError("CS100 返回帧与请求不符或校验失败", ErrorCategory.PROTOCOL)
                    return bytes(response[8:-2])
                raise MfcError("等待完整 CS100 应答超时", ErrorCategory.TIMEOUT)
            except MfcError:
                raise
            except Exception as error:
                raise MfcError(f"Serial IO Error: {error}", ErrorCategory.DEVICE) from error
            finally:
                if response:
                    self.comm_log.add_log("RX", response.hex().upper(), self.connection_id)

    def _read(self, address: int, group: int, attribute: int, size: int = 2) -> bytes:
        cmd = bytes([address, 2, 0x80, 3, group, 1, attribute, 0])
        return self._exchange(cmd + bytes([self._checksum(cmd)]), size)

    def _ufrac_to_pct(self, val: int) -> float:
        return ((val - 0x4000) / (0xC000 - 0x4000)) * 100.0

    def _pct_to_ufrac(self, pct: float) -> int:
        pct = max(0, min(100, pct))
        return int(pct * (0xC000 - 0x4000) / 100 + 0x4000)

    def read_status(self, address: int) -> dict:
        info = self.devices.get(address)
        max_flow = info.max_flow_sccm if info else None
        flow_pct = self._ufrac_to_pct(int.from_bytes(self._read(address, 0x68, 0xB9), "little"))
        sp_pct = self._ufrac_to_pct(int.from_bytes(self._read(address, 0x69, 0xA4), "little"))
        return {
            "device_address": address,
            "flow_percent": round(flow_pct, 2),
            "setpoint_percent": round(sp_pct, 2),
            "flow_sccm": round(flow_pct * max_flow / 100.0, 2) if max_flow else None,
            "setpoint_sccm": round(sp_pct * max_flow / 100.0, 2) if max_flow else None,
            "connection_status": "connected",
            "last_communication": datetime.now().isoformat(),
        }

    def set_setpoint(self, address: int, sccm: float) -> dict:
        info = self.devices.get(address)
        if not info:
            raise MfcError(f"Device {address} not scanned (unknown max flow)", ErrorCategory.DEVICE)

        sccm = validate_mfc_setpoint(sccm, info.max_flow_sccm)
        pct = (sccm / info.max_flow_sccm) * 100.0 if sccm else 0.0
        val = self._pct_to_ufrac(pct)
        data = bytes([val & 0xFF, (val >> 8) & 0xFF])
        cmd = bytes([address, 0x02, 0x81, 0x05, 0x69, 0x01, 0xA4]) + data + bytes([0x00])
        cmd += bytes([self._checksum(cmd)])
        try:
            self._exchange(cmd, 2)
        except MfcError as error:
            if not error.retryable:
                raise
            raise MfcError(f"写入结果未知：{error}", error.category, retryable=False) from error
        try:
            confirmed = self._read(address, 0x69, 0xA4)
        except MfcError as error:
            raise MfcError(f"写入结果未知，设定值回读失败：{error}", error.category, retryable=False) from error
        if confirmed != data:
            raise MfcError("设定值回读与请求不一致", ErrorCategory.PROTOCOL, retryable=False)
        return {"sccm": sccm, "percent": round(pct, 2)}

    def scan_address(self, address: int) -> DeviceInfo | None:
        try:
            self._read(address, 0x68, 0xB9)
        except MfcError as error:
            if error.category == ErrorCategory.DEVICE:
                raise
            return None
        max_flow = None
        try:
            value = int.from_bytes(self._read(address, 0x66, 0x03), "little")
            if 0 < value <= 30000:
                max_flow = value
        except MfcError as error:
            if error.category == ErrorCategory.DEVICE:
                raise
        gas = "Unknown"
        try:
            raw_name = self._read(address, 0x66, 0x01, 32)
            gas = raw_name.split(b"\x00", 1)[0].decode("ascii", errors="replace").strip() or gas
        except MfcError as error:
            if error.category == ErrorCategory.DEVICE:
                raise
        info = DeviceInfo(device_address=address, gas_type=gas, max_flow_sccm=max_flow)
        self.devices[address] = info
        return info


class MfcDeviceManager:
    def __init__(self):
        self.session: MfcSession | None = None
        self.comm_log = MfcCommLogManager()
        self.conn_id: str | None = None

    def ensure_session(self) -> MfcSession:
        if not self.session:
            raise MfcError("Not connected", ErrorCategory.DEVICE)
        return self.session

    def connect(self, req: ConnectRequest) -> str:
        if self.session:
            self.session.disconnect()
        self.conn_id = str(uuid.uuid4())
        self.session = MfcSession(self.comm_log, self.conn_id)
        self.session.connect(req.port, req.baudrate, req.timeout)
        return self.conn_id

    def disconnect(self) -> None:
        if self.session:
            self.session.disconnect()
            self.session = None
        self.conn_id = None


def list_ports() -> list[str]:
    import serial.tools.list_ports

    return [p.device for p in serial.tools.list_ports.comports()]
