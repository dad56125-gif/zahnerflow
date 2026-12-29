"""串口枚举只读操作系统元数据。转接线和仪器的对应关系来自真机回读。"""

from collections import Counter

from serial.tools import list_ports

from database import db
from shared.contracts.common import SerialPortOption


def serial_adapters() -> dict[str, str | None]:
    ports = {}
    for info in sorted(list_ports.comports()):
        if info.device == "COM_SIMULATOR":
            continue
        serial = (info.serial_number or "").strip()
        # 保留驱动返回的完整序号（包括多通道转接器的通道后缀）。
        identity = None
        # Windows 可能把含 & 的即插即用位置标识作为序号返回，换线后同一插槽可复用该值。
        if info.vid is not None and info.pid is not None and serial and "&" not in serial:
            identity = f"{info.vid:04X}:{info.pid:04X}:{serial}"
        ports[info.device] = identity

    counts = Counter(ports.values())
    return {port: key if counts[key] == 1 else None for port, key in ports.items()}


def serial_port_options(owners: dict[str, str]) -> list[SerialPortOption]:
    bindings = dict(db.conn.execute("SELECT adapter_id, device FROM serial_port_bindings"))
    return [
        SerialPortOption(
            port=port,
            adapter_id=key,
            remembered_device=bindings.get(key),
            in_use_by=owners.get(port),
        )
        for port, key in serial_adapters().items()
    ]


def check_adapter(port: str, config: dict) -> str | None:
    """选择与连接之间可能发生热插拔，不能把旧选择套在新的转接线上。"""
    adapters = serial_adapters()
    if "adapterId" in config and (port not in adapters or adapters[port] != config["adapterId"]):
        raise ValueError("串口对应的转接线已变化，请刷新端口后重新选择")
    return adapters.get(port)


def remember_adapter(device: str, adapter_id: str) -> None:
    # 两个唯一键同时约束一机一线。调换接线并重新验证后，旧归属一并失效。
    with db.write_transaction() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO serial_port_bindings (device, adapter_id) VALUES (?, ?)",
            (device, adapter_id),
        )
