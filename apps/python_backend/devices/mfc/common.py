"""MFC 真机驱动与模拟器共用的基础类型、日志管理器和参数校验。"""

from __future__ import annotations

import math
import threading
from datetime import datetime
from enum import Enum


class ErrorCategory(Enum):
    DEVICE = "DEVICE"
    TIMEOUT = "TIMEOUT"
    PROTOCOL = "PROTOCOL"
    SYSTEM = "SYSTEM"


class MfcError(Exception):
    def __init__(self, message: str, category: ErrorCategory, retryable: bool = True, context: dict | None = None):
        super().__init__(message)
        self.category = category
        self.retryable = retryable
        self.context = context or {}


class MfcCommLogManager:
    def __init__(self, max_size: int = 500):
        self._logs: list[dict] = []
        self._max_size = max_size
        self._lock = threading.Lock()

    def add_log(self, direction: str, data: str, connection_id: str | None = None, error: Exception | None = None):
        entry = {
            "timestamp": datetime.now().strftime("%H:%M:%S.%f")[:-3],
            "direction": direction,
            "data": data,
            "connection_id": connection_id,
            "error": str(error) if error else None,
        }
        with self._lock:
            self._logs.append(entry)
            if len(self._logs) > self._max_size:
                self._logs.pop(0)

    def get_logs(self) -> list[dict]:
        with self._lock:
            return list(reversed(self._logs))

    def clear(self) -> None:
        with self._lock:
            self._logs.clear()


def validate_mfc_setpoint(sccm: float, maximum: float | None) -> float:
    if isinstance(sccm, bool) or isinstance(maximum, bool):
        raise ValueError("流量和最大流量必须是有效数值")
    value = float(sccm)
    if value == 0:
        return 0.0
    limit = float(maximum) if maximum is not None else 0.0
    if not math.isfinite(limit) or limit <= 0:
        raise ValueError("设备没有有效的最大流量，请重新扫描")
    if not math.isfinite(value) or not 0 <= value <= limit:
        raise ValueError(f"目标流量必须在 0–{limit:g} sccm 之间")
    return value
