# -*- coding: utf-8 -*-
import time
import datetime
import os
import ntpath
import csv
import math
from typing import Optional, Callable, Any

# ISM 文件解析器
from .ism_parser import parse_ism_file

# 引入 Zahner 官方库。模拟器只需要本文件的命名/工具函数，不能被真机 SDK 依赖卡住。
try:
    from thales_remote.script_wrapper import (
        PotentiostatMode,
        FileNaming,
        ScanDirection,
        ScanStrategy,
        ThalesRemoteScriptWrapper,
    )
except ImportError:
    PotentiostatMode = None
    FileNaming = None
    ScanDirection = None
    ScanStrategy = None
    ThalesRemoteScriptWrapper = Any

# ==========================================
# 1. 辅助工具函数
# ==========================================

_PARAMETER_ALIASES = {
    # 通用测量参数
    "outputPath": "output_path",
    "measurementDuration": "measurement_duration",
    "samplingInterval": "sampling_interval",
    "polarizationVoltage": "polarization_voltage",
    "polarizationCurrent": "polarization_current",
    "startVoltage": "start_voltage",
    "endVoltage": "end_voltage",
    "startVoltageReference": "start_voltage_reference",
    "endVoltageReference": "end_voltage_reference",
    "startCurrent": "start_current",
    "endCurrent": "end_current",
    "scanRate": "scan_rate",
    "minCurrent": "min_current",
    "maxCurrent": "max_current",
    "minVoltage": "min_voltage",
    "maxVoltage": "max_voltage",
    # EIS
    "enableDcBias": "enable_dc_bias",
    "eisLowerFrequency": "eis_lower_frequency",
    "eisStartFrequency": "eis_start_frequency",
    "eisUpperFrequency": "eis_upper_frequency",
    "eisAmplitude": "eis_amplitude",
    "eisPotential": "eis_potential",
    "eisCurrent": "eis_current",
    "eisLowerPeriods": "eis_lower_periods",
    "eisUpperPeriods": "eis_upper_periods",
    "eisLowerSteps": "eis_lower_steps",
    "eisUpperSteps": "eis_upper_steps",
    "eisScanDirection": "eis_scan_direction",
    "eisScanStrategy": "eis_scan_strategy",
    # 高级节点原始配置，供展开步骤和输出目录共用
    "startPotential": "start_potential",
    "endPotential": "end_potential",
    "stepCurrent": "step_current",
    "stepPotential": "step_potential",
    "holdTime": "hold_time",
    "current1": "current_1",
    "current2": "current_2",
    "potential1": "potential_1",
    "potential2": "potential_2",
    "holdTime1": "hold_time_1",
    "holdTime2": "hold_time_2",
}

_COMMON_PARAMETER_DEFAULTS = {
    "output_path": "c:/zahner_data",
    "measurement_duration": 60.0,
    "sampling_interval": 1.0,
}

DEFAULT_SAFETY_LIMITS = {
    "min_current": -1.0,
    "max_current": 1.0,
    "min_voltage": -4.0,
    "max_voltage": 4.0,
}

_MEASUREMENT_PARAMETER_DEFAULTS = {
    "chronoamperometry": {
        "polarization_voltage": 1.0,
        "min_current": -1.0,
        "max_current": 1.0,
    },
    "chronopotentiometry": {
        "polarization_current": 0.01,
        "min_voltage": -4.0,
        "max_voltage": 4.0,
    },
    "voltage_ramp": {
        "start_voltage": 0.0,
        "end_voltage": 1.0,
        "scan_rate": 0.01,
    },
    "current_ramp": {
        "start_current": 0.0,
        "end_current": 0.01,
        "scan_rate": 0.0001,
    },
    "eis_potentiostatic": {
        "eis_lower_frequency": 10.0,
        "eis_upper_frequency": 100000.0,
        "eis_amplitude": 0.01,
        "eis_potential": 0.0,
        "eis_lower_periods": 4,
        "eis_upper_periods": 20,
        "eis_lower_steps": 5,
        "eis_upper_steps": 10,
        "eis_scan_direction": "START_TO_MIN",
        "eis_scan_strategy": "SINGLE_SINE",
        "enable_dc_bias": False,
    },
    "eis_galvanostatic": {
        "eis_lower_frequency": 10.0,
        "eis_upper_frequency": 100000.0,
        "eis_amplitude": 0.01,
        "eis_current": 0.01,
        "eis_lower_periods": 4,
        "eis_upper_periods": 20,
        "eis_lower_steps": 5,
        "eis_upper_steps": 10,
        "eis_scan_direction": "START_TO_MIN",
        "eis_scan_strategy": "SINGLE_SINE",
        "enable_dc_bias": True,
    },
    "galvanostatic_step_ramp": {
        "sampling_interval": 0.5,
        "start_current": 0.1,
        "end_current": 1.0,
        "step_current": 0.1,
        "hold_time": 30.0,
    },
    "potentiostatic_step_ramp": {
        "sampling_interval": 0.5,
        "start_potential": 0.0,
        "end_potential": 1.0,
        "step_potential": 0.1,
        "hold_time": 30.0,
    },
    "galvanostatic_switching": {
        "sampling_interval": 0.5,
        "current_1": 0.0,
        "current_2": 0.01,
        "hold_time_1": 30.0,
        "hold_time_2": 30.0,
        "cycles": 5,
    },
    "potentiostatic_switching": {
        "sampling_interval": 0.5,
        "potential_1": 0.0,
        "potential_2": 0.5,
        "hold_time_1": 30.0,
        "hold_time_2": 30.0,
        "cycles": 5,
    },
}

_FLOAT_PARAMETER_KEYS = {
    "polarization_voltage",
    "polarization_current",
    "measurement_duration",
    "sampling_interval",
    "min_current",
    "max_current",
    "min_voltage",
    "max_voltage",
    "start_voltage",
    "end_voltage",
    "scan_rate",
    "start_current",
    "end_current",
    "potential",
    "current",
    "eis_lower_frequency",
    "eis_start_frequency",
    "eis_upper_frequency",
    "eis_amplitude",
    "eis_potential",
    "eis_current",
    "start_frequency",
    "end_frequency",
    "start_potential",
    "end_potential",
    "step_current",
    "step_potential",
    "current_1",
    "current_2",
    "potential_1",
    "potential_2",
    "hold_time",
    "hold_time_1",
    "hold_time_2",
}

_INTEGER_PARAMETER_KEYS = {
    "points_per_decade",
    "eis_lower_periods",
    "eis_upper_periods",
    "eis_lower_steps",
    "eis_upper_steps",
    "cycles",
}


class MeasurementParameterError(ValueError):
    def __init__(self, issues: list[tuple[str, str]]):
        self.issues = issues
        super().__init__("；".join(f"{key}: {message}" for key, message in issues))


def normalize_measurement_parameters(measurement_type: str, raw_params: dict | None) -> dict:
    """Return the canonical snake_case parameter model consumed by Zahner logic.

    Canonical keys win if a caller supplies both forms. Unknown runtime metadata
    remains untouched, while recognized frontend aliases are removed so every
    downstream consumer observes one value for each business parameter.
    """
    raw = dict(raw_params or {})
    normalized = dict(_COMMON_PARAMETER_DEFAULTS)
    normalized.update(_MEASUREMENT_PARAMETER_DEFAULTS.get(measurement_type, {}))

    # Apply aliases first and canonical keys second, independent of input order.
    normalized.update(
        {
            target: raw[source]
            for source, target in _PARAMETER_ALIASES.items()
            if source in raw
        }
    )
    normalized.update(
        {
            key: value
            for key, value in raw.items()
            if key not in _PARAMETER_ALIASES
        }
    )

    issues: list[tuple[str, str]] = []
    for key in sorted(_FLOAT_PARAMETER_KEYS | _INTEGER_PARAMETER_KEYS):
        if key not in normalized:
            continue
        value = normalized[key]
        try:
            if isinstance(value, bool) or value is None or (isinstance(value, str) and not value.strip()):
                raise ValueError
            number = float(value)
            if not math.isfinite(number):
                raise ValueError
            if key in _INTEGER_PARAMETER_KEYS and not number.is_integer():
                issues.append((key, "必须是整数"))
                continue
            normalized[key] = int(number) if key in _INTEGER_PARAMETER_KEYS else number
        except (TypeError, ValueError, OverflowError):
            issues.append((key, "请填写有效的有限数值"))

    invalid_keys = {key for key, _ in issues}
    positive_keys = {
        "measurement_duration", "sampling_interval", "eis_lower_frequency", "eis_upper_frequency",
        "eis_start_frequency", "eis_amplitude", "eis_lower_periods", "eis_upper_periods",
        "eis_lower_steps", "eis_upper_steps", "points_per_decade", "hold_time", "hold_time_1", "hold_time_2",
        "scan_rate",
    }
    for key in sorted(positive_keys & normalized.keys() - invalid_keys):
        if normalized[key] <= 0:
            issues.append((key, "必须大于 0"))
    if "cycles" in normalized and "cycles" not in invalid_keys and normalized["cycles"] < 0:
        issues.append(("cycles", "必须是非负整数"))
    for key in ("step_current", "step_potential"):
        if key in normalized and key not in invalid_keys and normalized[key] == 0:
            issues.append((key, "步长不能为 0"))
    for lower_key, upper_key in (("min_current", "max_current"), ("min_voltage", "max_voltage"), ("eis_lower_frequency", "eis_upper_frequency")):
        if lower_key in normalized and upper_key in normalized and not {lower_key, upper_key} & invalid_keys:
            if normalized[lower_key] > normalized[upper_key]:
                issues.append((lower_key, "下限不能大于上限"))

    for key in ("start_voltage_reference", "end_voltage_reference"):
        if key in normalized:
            reference = str(normalized[key]).lower()
            if reference not in ("absolute", "ocv"):
                issues.append((key, "请选择有效的电位参考模式"))
            normalized[key] = reference

    if "enable_dc_bias" in normalized and not isinstance(normalized["enable_dc_bias"], bool):
        issues.append(("enable_dc_bias", "请选择启用或禁用直流偏置"))

    if measurement_type in ("eis_potentiostatic", "eis_galvanostatic"):
        direction = str(normalized.get("eis_scan_direction", "START_TO_MIN")).upper()
        if direction not in ("START_TO_MAX", "START_TO_MIN"):
            issues.append(("eis_scan_direction", "请选择有效的扫描方向"))
        normalized["eis_scan_direction"] = direction
        strategy = str(
            normalized.get("eis_scan_strategy", "SINGLE_SINE")
        ).upper()
        if strategy not in ("SINGLE_SINE", "MULTI_SINE"):
            issues.append(("eis_scan_strategy", "请选择有效的扫描策略"))
        normalized["eis_scan_strategy"] = strategy

        lower = normalized.get("eis_lower_frequency")
        upper = normalized.get("eis_upper_frequency")
        if lower is not None and upper is not None and not {"eis_lower_frequency", "eis_upper_frequency"} & invalid_keys:
            # The scan direction is authoritative; a stale UI start value cannot
            # contradict the selected direction.
            normalized["eis_start_frequency"] = lower if direction == "START_TO_MAX" else upper

    if issues:
        raise MeasurementParameterError(issues)
    return normalized


def _single_pass_thales_scan_direction(direction: str):
    """Map the requested overall sweep direction to Thales' first-leg enum.

    Thales always scans ``Fstart -> first boundary -> opposite boundary``.  The
    normalized start frequency is already the requested sweep's starting
    endpoint, so the first leg must target that same endpoint.  This makes the
    first leg zero-length and leaves one effective full-range sweep.
    """
    if direction == "START_TO_MAX":
        return ScanDirection.START_TO_MIN
    if direction == "START_TO_MIN":
        return ScanDirection.START_TO_MAX
    raise ValueError(f"Unsupported EIS scan direction: {direction}")


def _native_output_directory(params: dict, default: str) -> str:
    """Create and return the host-native logical output directory."""
    output_path = os.path.normpath(
        os.path.expanduser(os.fspath(params.get("output_path") or default))
    )
    os.makedirs(output_path, exist_ok=True)
    return output_path


def _to_thales_windows_path(output_path: str) -> str:
    """Adapt a logical host path for the Windows-only Thales EIS API boundary."""
    raw_path = os.fspath(output_path)
    windows_path = raw_path.replace("/", "\\")
    drive, _ = ntpath.splitdrive(windows_path)
    if not drive:
        absolute_path = os.path.abspath(raw_path)
        windows_path = absolute_path.replace("/", "\\")
        drive, _ = ntpath.splitdrive(windows_path)
        if not drive and windows_path.startswith("\\"):
            windows_path = f"c:{windows_path}"
    return ntpath.normpath(windows_path).lower()

def accurate_timer(duration: float, interval: float):
    """
    高精度生成器定时器，用于消除长时间测量的累积误差。
    """
    start_time = time.monotonic()
    next_tick = start_time
    # 稍微增加一点缓冲，确保最后一个点能覆盖
    end_time = start_time + duration + (interval * 0.1)

    while True:
        now = time.monotonic()
        if now > end_time:
            break
        
        yield
        
        next_tick += interval
        sleep_duration = next_tick - time.monotonic()
        if sleep_duration > 0:
            time.sleep(sleep_duration)


class MeasurementCancelled(RuntimeError):
    """The measurement acknowledged a workflow stop after device cleanup."""


class MeasurementCleanupError(RuntimeError):
    """测量失败且设备安全关闭也失败；按执行失败处理，不得记为取消。"""


def check_measurement_cancelled(params: dict):
    cancel_requested = params.get("_cancel_requested")
    if callable(cancel_requested) and cancel_requested():
        raise MeasurementCancelled("Measurement cancelled by workflow stop")

def _flush_csv_chunk(filename: str, data: list) -> None:
    if not data:
        return
    try:
        with open(filename, "a", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=data[0].keys())
            if f.tell() == 0:
                writer.writeheader()
            writer.writerows(data)
    except OSError as error:
        raise OSError(f"测量 CSV 写入失败（{filename}）：{error}") from error
    finally:
        # 写入可能只完成一部分。收尾阶段不能再次追加同一批数据。
        data.clear()

def format_voltage_for_filename(value: float) -> str:
    """
    智能电压格式化 (用于文件名，无小数点)
    """
    if value == 0:
        return "0mV"
    
    abs_val = abs(value)
    
    # 检查是否为整数伏特
    if abs_val >= 1 and value == int(value):
        return f"{int(value)}V"
    
    # 毫伏范围 (>= 1mV)
    if abs_val >= 0.001:
        mv = round(value * 1000)
        return f"{mv}mV"
    
    # 微伏范围
    uv = round(value * 1e6)
    return f"{uv}uV"

def format_current_for_filename(value: float) -> str:
    """
    智能电流格式化 (用于文件名，无小数点)
    """
    if value == 0:
        return "0mA"
    
    abs_val = abs(value)
    
    # 检查是否为整数安培
    if abs_val >= 1 and value == int(value):
        return f"{int(value)}A"
    
    # 毫安范围 (>= 1mA)
    if abs_val >= 0.001:
        ma = round(value * 1000)
        return f"{ma}mA"
    
    # 微安范围 (>= 1uA)
    if abs_val >= 1e-6:
        ua = round(value * 1e6)
        return f"{ua}uA"
    
    # 纳安范围
    na = round(value * 1e9)
    return f"{na}nA"

def build_filename(measurement_type: str, params: dict) -> str:
    """
    根据测量类型和参数构建文件名 (无小数点)
    支持环境上下文：furnace_temp, mfc_flows
    """
    timestamp = datetime.datetime.now().strftime("%y%m%d_%H%M%S")
    
    # 构建基础文件名（根据测量类型）
    if measurement_type == "eis_potentiostatic":
        if not params.get("enable_dc_bias", False):
            param_str = "OCV"
        else:
            param_str = format_voltage_for_filename(params.get('eis_potential', 0))
        base_name = f"EIS_{param_str}"
    
    elif measurement_type == "eis_galvanostatic":
        param_str = format_current_for_filename(params.get("eis_current", 0))
        base_name = f"EIS_{param_str}"
    
    elif measurement_type in ["ocp", "ocp_measurement"]:
        duration = int(params.get("measurement_duration", 60))
        base_name = f"OCP_{duration}s"
    
    elif measurement_type == "chronoamperometry":
        param_str = format_voltage_for_filename(params.get("polarization_voltage", 0))
        base_name = f"CA_{param_str}"
    
    elif measurement_type == "chronopotentiometry":
        param_str = format_current_for_filename(params.get("polarization_current", 0))
        base_name = f"CP_{param_str}"
    
    elif measurement_type == "voltage_ramp":
        start_v = params.get("start_voltage", 0)
        end_v = params.get("end_voltage", 0)
        start_ref = params.get("start_voltage_reference", "absolute")
        end_ref = params.get("end_voltage_reference", "absolute")
        
        def fmt_v(v, ref):
            if ref == "ocv":
                if v == 0: 
                    return "OCV"
                elif v > 0: 
                    return f"OCV+{format_voltage_for_filename(v)}"
                else: 
                    return f"OCV{format_voltage_for_filename(v)}"
            else:
                return format_voltage_for_filename(v)
        
        base_name = f"LSV_{fmt_v(start_v, start_ref)}to{fmt_v(end_v, end_ref)}"
    
    elif measurement_type == "current_ramp":
        start_i = format_current_for_filename(params.get("start_current", 0))
        end_i = format_current_for_filename(params.get("end_current", 0))
        base_name = f"GSV_{start_i}to{end_i}"
    
    else:
        base_name = measurement_type
    
    # ✅ 新增：环境上下文（Furnace 温度 + MFC 流量）
    env_parts = []
    env_ctx = params.get("environment_context", {})
    
    # Furnace 温度
    if env_ctx.get("furnace_temp") is not None:
        temp = int(env_ctx["furnace_temp"])
        env_parts.append(f"{temp}C")
    
    # MFC 流量
    mfc_flows = env_ctx.get("mfc_flows", {})
    if mfc_flows:
        # 按气体名称排序，确保文件名一致性
        for gas_name in sorted(mfc_flows.keys()):
            flow = int(mfc_flows[gas_name])
            env_parts.append(f"{flow}sccm{gas_name}")
    
    # 组合最终文件名
    if env_parts:
        env_str = "_".join(env_parts)
        return f"{base_name}_{env_str}_{timestamp}"
    else:
        return f"{base_name}_{timestamp}"

def calculate_stats(file_path: str) -> dict:
    """统计普通测量 CSV 的均值、最小/最大值与点数。"""
    import statistics

    vals = []
    try:
        with open(file_path, "r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                val = row.get("current") or row.get("potential")
                if val:
                    vals.append(float(val))
        if not vals:
            return {}
        return {"avg": statistics.mean(vals), "min": min(vals), "max": max(vals), "count": len(vals)}
    except Exception:
        return {}


def prepare_output_path(params: dict, measurement_type: str) -> str:
    """
    准备输出文件路径 (含智能文件名)
    """
    output_path = _native_output_directory(params, "c:/zahner_data/default")
    filename = build_filename(measurement_type, params)
    return os.path.join(output_path, f"{filename}.csv")

# ==========================================
# 2. 核心测量逻辑 (DC 类 - 支持流式推送)
# ==========================================

def measure_ocp(device: ThalesRemoteScriptWrapper, params: dict, callback: Optional[Callable] = None) -> dict:
    """
    开路电位 (OCP) 测量逻辑
    """
    duration = float(params.get("measurement_duration", 60.0))
    interval = float(params.get("sampling_interval", 1.0))
    
    output_file = prepare_output_path(params, "ocp_measurement")
    
    print(f"[Logic] Starting OCP: {duration}s, interval: {interval}s")
    
    # OCP 测量需关闭恒电位仪
    device.disablePotentiostat()
    
    start_time = time.monotonic()
    data_buffer = []
    points_count = 0
    v = 0.0  # 初始化 v，防止未定义错误

    try:
        for _ in accurate_timer(duration, interval):
            check_measurement_cancelled(params)
            now = time.monotonic()
            t = now - start_time

            # 测量
            v = device.getPotential()
            i = 0.0 # OCP 模式下电流视为 0 或无效
            
            # 1. 实时推送 (WebSocket)
            if callback:
                # 格式必需为 {t, v, i}
                callback({"t": round(t, 3), "v": round(v, 6), "i": 0})

            # 2. 数据缓冲
            record = {"time": t, "potential": v}
            data_buffer.append(record)
            points_count += 1

            # 3. 分块保存 (每 10 个点写一次)
            if len(data_buffer) >= 10:
                _flush_csv_chunk(output_file, data_buffer)
    finally:
        # 保存剩余数据
        _flush_csv_chunk(output_file, data_buffer)
    
    print(f"[Logic] OCP Finished. Points: {points_count}")
    
    return {
        "output_file": output_file,
        "duration": duration,
        "data_points": points_count,
        "final_potential": v
    }

def measure_chrono(device: ThalesRemoteScriptWrapper, params: dict, mode: str, callback: Optional[Callable] = None) -> dict:
    """
    通用计时方法逻辑 (计时电流 CA / 计时电位 CP)
    
    :param mode: 'potentiostatic' (CA) or 'galvanostatic' (CP)
    """
    duration = float(params.get("measurement_duration", 60.0))
    interval = float(params.get("sampling_interval", 1.0))
    
    is_potentiostatic = (mode == 'potentiostatic')
    measurement_type = "chronoamperometry" if is_potentiostatic else "chronopotentiometry"
    sink = params.pop("_advanced_sink", None)
    output_file = sink.path if sink is not None else prepare_output_path(params, measurement_type)
    advanced_step_index = int(params.get("stepIndex") or 0)
    advanced_cycle_index = params.get("cycleIndex")
    if sink is not None:
        # 开始本工步即清零本步统计与计数；即使本步零点失败也不继承上一步。
        sink.reset_step(advanced_step_index, advanced_cycle_index)
    
    # 安全限制
    min_safe_i = float(params.get("min_current", DEFAULT_SAFETY_LIMITS["min_current"]))
    max_safe_i = float(params.get("max_current", DEFAULT_SAFETY_LIMITS["max_current"]))
    min_safe_v = float(params.get("min_voltage", DEFAULT_SAFETY_LIMITS["min_voltage"]))
    max_safe_v = float(params.get("max_voltage", DEFAULT_SAFETY_LIMITS["max_voltage"]))
    
    # 设置设备模式
    if is_potentiostatic:
        device.setPotentiostatMode(PotentiostatMode.POTMODE_POTENTIOSTATIC)
        setpoint = float(params.get("polarization_voltage", 0.0))
        device.setPotential(setpoint)
        print(f"[Logic] CA Mode: {setpoint}V")
    else:
        device.setPotentiostatMode(PotentiostatMode.POTMODE_GALVANOSTATIC)
        setpoint = float(params.get("polarization_current", 0.0))
        device.setCurrent(setpoint)
        print(f"[Logic] CP Mode: {setpoint}A")
        
    # 开启设备
    device.enablePotentiostat()
    
    start_time = time.monotonic()
    data_buffer = []
    points_count = 0
    error_reason = None
    sink_error = None

    try:
        for _ in accurate_timer(duration, interval):
            check_measurement_cancelled(params)
            now = time.monotonic()
            t = now - start_time

            # 读取读数
            curr_v = device.getPotential()
            curr_i = device.getCurrent()

            if sink is not None:
                # 高级节点：先立即追加原始读数并 flush，再通知图表；保存值保持原始精度。
                sink.append(
                    {
                        "elapsed": t,
                        "setpoint": setpoint,
                        "potential": curr_v,
                        "current": curr_i,
                    },
                    advanced_step_index,
                    advanced_cycle_index,
                )
                points_count += 1
                if callback:
                    callback({"t": round(t, 3), "v": round(curr_v, 6), "i": round(curr_i, 9)})
                if not (min_safe_i <= curr_i <= max_safe_i):
                    error_reason = f"Current limit exceeded: {curr_i:.4e} A"
                    break
                if not (min_safe_v <= curr_v <= max_safe_v):
                    error_reason = f"Voltage limit exceeded: {curr_v:.4f} V"
                    break
                continue

            # 1. 实时推送
            if callback:
                callback({"t": round(t, 3), "v": round(curr_v, 6), "i": round(curr_i, 9)})

            # 2. 数据缓冲
            record = {"time": t, "potential": curr_v, "current": curr_i}
            data_buffer.append(record)
            points_count += 1

            # 3. 安全检查
            if not (min_safe_i <= curr_i <= max_safe_i):
                error_reason = f"Current limit exceeded: {curr_i:.4e} A"
                break
            if not (min_safe_v <= curr_v <= max_safe_v):
                error_reason = f"Voltage limit exceeded: {curr_v:.4f} V"
                break

            # 4. 分块保存
            if len(data_buffer) >= 10:
                _flush_csv_chunk(output_file, data_buffer)

    except Exception as exc:
        if sink is not None:
            sink_error = exc
        raise
    finally:
        # 确保最后保存并关闭设备；高级节点由调用方统一收尾文件句柄。
        if sink is None:
            try:
                device.disablePotentiostat()
            finally:
                _flush_csv_chunk(output_file, data_buffer)
        else:
            try:
                device.disablePotentiostat()
            except Exception as disable_error:
                if sink_error is not None:
                    # 同时保留测量/写入失败与安全关闭失败，最终按执行失败处理。
                    raise MeasurementCleanupError(
                        f"{sink_error}；关闭恒电位仪失败：{disable_error}"
                    ) from sink_error
                raise
        
    print(f"[Logic] Chrono Finished. Reason: {error_reason or 'Time limit'}")
    
    if sink is not None:
        sink_result = {
            "output_file": output_file,
            "csv_path": output_file,
            "status": "stopped_safety" if error_reason else "success",
            "setpoint": setpoint,
            "data_points": points_count,
            "csv_written_by_sink": True,
        }
        if error_reason:
            sink_result["reason"] = error_reason
        return sink_result

    if error_reason:
        # 即使是安全中断，我们也视为一次成功的“部分”测量，但返回警告
        return {
            "output_file": output_file,
            "status": "stopped_safety",
            "reason": error_reason,
            "data_points": points_count
        }
    
    return {
        "output_file": output_file,
        "status": "success",
        "setpoint": setpoint,
        "data_points": points_count
    }

def _ramp_times(start: float, duration: float, interval: float, params: dict):
    elapsed = 0.0
    tick = 0
    while True:
        check_measurement_cancelled(params)
        yield elapsed
        if elapsed >= duration:
            return
        # 慢采样跨过多个时刻时跳过已错过的点，终点仍只发送一次。
        now = time.monotonic()
        tick = max(tick + 1, math.floor((now - start) / interval) + 1)
        deadline = start + min(tick * interval, duration)
        while now < deadline:
            check_measurement_cancelled(params)
            time.sleep(min(deadline - now, 0.05))
            now = time.monotonic()
        elapsed = duration if now >= start + duration else now - start


def measure_ramp(device: ThalesRemoteScriptWrapper, params: dict, mode: str, callback: Optional[Callable] = None) -> dict:
    """
    通用斜坡/线性扫描逻辑 (LSV / Current Ramp)
    
    :param mode: 'potentiostatic' (Voltage Ramp) or 'galvanostatic' (Current Ramp)
    """
    duration = float(params.get("measurement_duration", 60.0))
    interval = float(params.get("sampling_interval", 1.0))
    
    is_potentiostatic = (mode == 'potentiostatic')
    measurement_type = "voltage_ramp" if is_potentiostatic else "current_ramp"
    output_file = prepare_output_path(params, measurement_type)
    
    # 提取起始和结束值
    if is_potentiostatic:
        # 参数入口已统一为规范字段。
        start_val = float(params.get("start_voltage", 0.0))
        end_val = float(params.get("end_voltage", 1.0))
        
        # 处理 OCV 参考 (仅适用于电位模式)
        ref_mode_start = params.get("start_voltage_reference", "absolute").lower()
        ref_mode_end = params.get("end_voltage_reference", "absolute").lower()
        
        ocv = 0.0
        if "ocv" in ref_mode_start or "ocv" in ref_mode_end:
            device.disablePotentiostat()
            time.sleep(1) # 稳定一下
            ocv = device.getPotential()
            print(f"[Logic] Measured OCV: {ocv} V")
            
        if ref_mode_start == "ocv": start_val += ocv
        if ref_mode_end == "ocv": end_val += ocv
            
        device.setPotentiostatMode(PotentiostatMode.POTMODE_POTENTIOSTATIC)
        print(f"[Logic] Voltage Ramp: {start_val}V -> {end_val}V over {duration}s")
    else:
        start_val = float(params.get("start_current", 0.0))
        end_val = float(params.get("end_current", 0.0))
        device.setPotentiostatMode(PotentiostatMode.POTMODE_GALVANOSTATIC)
        print(f"[Logic] Current Ramp: {start_val}A -> {end_val}A over {duration}s")

    # 安全限制
    min_safe_i = float(params.get("min_current", DEFAULT_SAFETY_LIMITS["min_current"]))
    max_safe_i = float(params.get("max_current", DEFAULT_SAFETY_LIMITS["max_current"]))
    min_safe_v = float(params.get("min_voltage", DEFAULT_SAFETY_LIMITS["min_voltage"]))
    max_safe_v = float(params.get("max_voltage", DEFAULT_SAFETY_LIMITS["max_voltage"]))

    # 开启设备
    device.enablePotentiostat()
    
    start_time = time.monotonic()
    slope = (end_val - start_val) / duration
    data_buffer = []
    points_count = 0
    error_reason = None
    
    try:
        for elapsed in _ramp_times(start_time, duration, interval, params):
            current_setpoint = end_val if elapsed == duration else start_val + slope * elapsed
            
            # 执行设定与测量
            if is_potentiostatic:
                device.setPotential(current_setpoint)
            else:
                device.setCurrent(current_setpoint)
            curr_v = device.getPotential()
            curr_i = device.getCurrent()
            t = time.monotonic() - start_time
            
            # 1. 实时推送
            if callback:
                callback({"t": round(t, 3), "v": round(curr_v, 6), "i": round(curr_i, 9)})
                
            # 2. 数据缓冲
            record = {"time": t, "voltage": curr_v, "current": curr_i, "setpoint": current_setpoint}
            data_buffer.append(record)
            points_count += 1
            
            # 3. 安全检查
            if not (min_safe_i <= curr_i <= max_safe_i):
                error_reason = f"Current limit exceeded: {curr_i:.4e} A"
                break
            if not (min_safe_v <= curr_v <= max_safe_v):
                error_reason = f"Voltage limit exceeded: {curr_v:.4f} V"
                break
                
            # 4. 分块保存
            if len(data_buffer) >= 10:
                _flush_csv_chunk(output_file, data_buffer)
                
    finally:
        try:
            device.disablePotentiostat()
        finally:
            _flush_csv_chunk(output_file, data_buffer)
        
    print(f"[Logic] Ramp Finished. Reason: {error_reason or 'Complete'}")
    
    if error_reason:
        return {
            "output_file": output_file,
            "status": "stopped_safety",
            "reason": error_reason,
            "data_points": points_count
        }

    return {
        "output_file": output_file,
        "status": "success",
        "scan_rate": slope,
        "data_points": points_count
    }

# ==========================================
# 3. EIS 测量逻辑 (无实时流，走内部文件)
# ==========================================

def measure_eis(device: ThalesRemoteScriptWrapper, params: dict, mode: str) -> dict:
    """
    统一 EIS 测量逻辑
    
    :param mode: 'potentiostatic' or 'galvanostatic'
    """
    is_potentiostatic = (mode == 'potentiostatic')
    
    # 执行与报告使用本机逻辑路径；仅 Thales API 调用使用 Windows 适配值。
    output_path = _native_output_directory(params, "c:/zahner_data/eis")
    thales_output_path = _to_thales_windows_path(output_path)
    
    # 使用智能文件名构建
    measurement_type = "eis_potentiostatic" if is_potentiostatic else "eis_galvanostatic"
    full_filename = build_filename(measurement_type, params)  # 注意：Thales 不需要扩展名
    final_path = os.path.join(output_path, full_filename + ".ism")
    if os.path.exists(final_path):
        raise FileExistsError(f"EIS 输出文件已存在：{final_path}")
    
    print(f"[Logic] EIS ({mode}) -> Path: {thales_output_path}, File: {full_filename}")

    # 配置 Thales 文件系统
    try:
        device.setEISOutputPath(thales_output_path)
        device.setEISNaming(FileNaming.INDIVIDUAL)
        device.setEISOutputFileName(full_filename)
    except Exception as e:
        print(f"[Logic] EIS Setup Error: {e}")
        raise RuntimeError(f"Thales 设置 EIS 输出失败（{thales_output_path}，{full_filename}）：{e}") from e

    # 参数映射
    # 频率
    device.setLowerFrequencyLimit(float(params.get("eis_lower_frequency", 10)))
    device.setStartFrequency(float(params.get("eis_start_frequency", 1000)))
    device.setUpperFrequencyLimit(float(params.get("eis_upper_frequency", 100000)))
    
    # 精度/点数
    device.setLowerNumberOfPeriods(int(params.get("eis_lower_periods", 4)))
    device.setUpperNumberOfPeriods(int(params.get("eis_upper_periods", 20)))
    device.setLowerStepsPerDecade(int(params.get("eis_lower_steps", 5)))
    device.setUpperStepsPerDecade(int(params.get("eis_upper_steps", 10)))
    
    # 扫描控制
    direction_str = params.get("eis_scan_direction", "START_TO_MIN")
    strategy_str = params.get("eis_scan_strategy", "SINGLE_SINE")
    
    # Thales 的方向枚举描述第一段，而产品参数描述完整单程方向。起点已经绑定
    # 在所需端点，因此让第一段指向同一端点，再由第二段完成唯一一次全频段扫描。
    device.setScanDirection(_single_pass_thales_scan_direction(direction_str))
        
    if strategy_str == "MULTI_SINE":
        device.setScanStrategy(ScanStrategy.MULTI_SINE)
    else:
        device.setScanStrategy(ScanStrategy.SINGLE_SINE)

    # 幅值与偏置
    amplitude = float(params.get("eis_amplitude", 10e-3))
    device.setAmplitude(amplitude)

    if is_potentiostatic:
        device.setPotentiostatMode(PotentiostatMode.POTMODE_POTENTIOSTATIC)
        dc_bias = float(params.get("eis_potential", 0.0))
        enable_bias = params.get("enable_dc_bias", False)
        
        if enable_bias:
            device.setPotential(dc_bias)
            device.enablePotentiostat()
            print(f"[Logic] EIS Potentiostatic with Bias: {dc_bias}V")
        else:
            print(f"[Logic] EIS Potentiostatic at OCP")
    else:
        device.setPotentiostatMode(PotentiostatMode.POTMODE_GALVANOSTATIC)
        dc_bias = float(params.get("eis_current", 0.0))
        enable_bias = params.get("enable_dc_bias", True) # 恒流通常需要偏置
        
        if enable_bias:
            device.setCurrent(dc_bias)
            device.enablePotentiostat()
            print(f"[Logic] EIS Galvanostatic with Bias: {dc_bias}A")
        else:
            print(f"[Logic] EIS Galvanostatic at 0A")

    # 执行测量 (阻塞调用)
    print("[Logic] Running EIS...")
    try:
        device.measureEIS()
    finally:
        device.disablePotentiostat()
    print("[Logic] EIS Completed")

    if not os.path.isfile(final_path):
        raise FileNotFoundError(f"Thales 测量已返回，后端未找到 EIS 文件：{final_path}（Term 输出目录：{thales_output_path}）")
    try:
        eis_data = parse_ism_file(final_path)
    except Exception as error:
        raise RuntimeError(f"EIS 文件解析或 CSV 导出失败（{final_path}）：{error}") from error
    
    return {
        "output_path": output_path,
        "filename": full_filename,
        "full_path": final_path,
        "csv_path": eis_data["csv_path"],
        "status": "success",
        "parameters": {
            "amplitude": amplitude,
            "bias": dc_bias if enable_bias else "OCP/Off"
        },
        "eis_data": eis_data  # { frequency, z_real, z_imag, csv_path, point_count }
    }
