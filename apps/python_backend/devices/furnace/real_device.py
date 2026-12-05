"""AI-518P furnace serial driver used directly by the local runtime."""

from __future__ import annotations

import struct
import threading
import time
from dataclasses import dataclass
from typing import Any


@dataclass
class ConnectRequest:
    port: str
    baudrate: int = 9600
    address: int = 1
    stopbits: int = 2
    timeout: float = 1.0


class AI518PController:
    def __init__(self) -> None:
        self.serial: Any = None
        self.lock = threading.Lock()
        self.address = 1

    def connect(self, req: ConnectRequest) -> bool:
        import serial

        with self.lock:
            if self.serial and self.serial.is_open:
                self.serial.close()

            self.address = req.address
            self.serial = serial.Serial(
                port=req.port,
                baudrate=req.baudrate,
                bytesize=serial.EIGHTBITS,
                parity=serial.PARITY_NONE,
                stopbits=serial.STOPBITS_TWO if req.stopbits == 2 else serial.STOPBITS_ONE,
                timeout=req.timeout,
            )
            return True

    def disconnect(self) -> bool:
        with self.lock:
            if self.serial and self.serial.is_open:
                self.serial.close()
            self.serial = None
            return True

    def _send(self, cmd: bytes) -> bytes:
        with self.lock:
            if not self.serial or not self.serial.is_open:
                raise RuntimeError("Furnace not connected")

            self.serial.reset_input_buffer()
            self.serial.write(cmd)
            self.serial.flush()

            target_len = 10
            response = bytearray()
            deadline = time.monotonic() + 1.5

            while len(response) < target_len:
                if time.monotonic() >= deadline:
                    raise TimeoutError("Furnace serial read timeout")

                waiting = self.serial.in_waiting
                if waiting:
                    response.extend(self.serial.read(waiting))
                else:
                    time.sleep(0.01)

            return bytes(response)

    def _checksum(self, code: int, value: int | None = None) -> bytes:
        if value is None:
            checksum = code * 256 + 82 + self.address
        else:
            checksum = code * 256 + 67 + value + self.address
        return bytes([checksum & 0xFF, (checksum >> 8) & 0xFF])

    def _decode_response(self, response: bytes) -> dict:
        if len(response) != 10:
            raise ValueError(f"炉温应答长度错误：应为 10 字节，收到 {len(response)} 字节")
        # AIBUS 将前八字节作为四个小端字求和，再加仪表地址。
        words = struct.unpack("<5H", response)
        if (sum(words[:4]) + self.address) & 0xFFFF != words[4]:
            raise ValueError("炉温应答校验失败")
        pv, sv, mv, status_a, param_val = struct.unpack_from("<hhbBh", response)
        return {
            "pv": pv / 10.0,
            "sv": sv / 10.0,
            "mv": mv,
            "status_code": status_a,
            "value": param_val,
        }

    def read_param(self, code: int) -> dict:
        addr = self.address + 0x80
        cs = self._checksum(code)
        cmd = bytes([addr, addr, 0x52, code, 0x00, 0x00, cs[0], cs[1]])
        return self._decode_response(self._send(cmd))

    def write_param(self, code: int, value: int) -> dict:
        addr = self.address + 0x80
        cs = self._checksum(code, value)
        cmd = bytes([addr, addr, 0x43, code, value & 0xFF, (value >> 8) & 0xFF, cs[0], cs[1]])
        write_error = None
        try:
            self._decode_response(self._send(cmd))
        except (ValueError, OSError) as error:
            write_error = error

        try:
            result = self.read_param(code)
        except (ValueError, OSError, RuntimeError) as error:
            raise RuntimeError(f"炉温寄存器 0x{code:02X} 写后回读失败，写入结果未知：{error}") from error

        # 程序段寄存器可用回读确认。跳段和启停等瞬态命令可能已执行，
        # 单次回读不能代替已丢失的写应答，也不能据此重发命令。
        if 0x1A <= code <= 0x55:
            if result["value"] != value:
                raise RuntimeError(f"炉温寄存器 0x{code:02X} 写后校验失败：期望 {value}，回读 {result['value']}")
        elif write_error is not None:
            raise RuntimeError(f"炉温寄存器 0x{code:02X} 写入结果未知，回读 {result['value']}：{write_error}") from write_error
        return result


def list_ports() -> list[str]:
    import serial.tools.list_ports

    return [p.device for p in serial.tools.list_ports.comports()]
