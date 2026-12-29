"""
Pydantic Model → TypeScript 类型生成器

运行方式：
    cd apps/shared
    uv run python -m contracts.generate

或者从项目根目录：
    uv run python -m apps.shared.contracts.generate

生成的文件位于 packages/types/src/contracts/ 目录。
"""

import os
import ast
import json
import sys
import types
from typing import Literal, Union, get_args

try:
    from ._base import to_camel
except ImportError:
    from contracts._base import to_camel


# ==================== 类型映射 ====================

PYTHON_TO_TS = {
    "str": "string",
    "float": "number",
    "int": "number",
    "bool": "boolean",
    "None": "null",
    "Any": "any",
    "dict": "Record<string, any>",
}


def measurement_parameter_aliases() -> dict[str, str]:
    """读取驱动已有字面量，不导入驱动或维护第二份别名表。"""
    path = os.path.join(os.path.dirname(__file__), "..", "..", "python_backend", "devices", "zahner", "logic.py")
    with open(path, encoding="utf-8") as source:
        tree = ast.parse(source.read())
    for statement in tree.body:
        if isinstance(statement, ast.Assign) and any(isinstance(target, ast.Name) and target.id == "_PARAMETER_ALIASES" for target in statement.targets):
            return ast.literal_eval(statement.value)
    raise ValueError("未找到测量参数别名定义")


def resolve_type(annotation, local_ns: dict = None) -> str:
    """将 Python 类型注解转换为 TypeScript 类型字符串"""
    if annotation is None:
        return "void"

    # 处理字符串形式的注解（如 Python 3.10+ 的 'int'）
    if isinstance(annotation, str):
        if annotation in PYTHON_TO_TS:
            return PYTHON_TO_TS[annotation]
        return annotation

    name = getattr(annotation, "__name__", None)

    # 基础类型
    if name in PYTHON_TO_TS:
        return PYTHON_TO_TS[name]

    # NoneType
    if annotation is type(None):
        return "null"

    # Optional[X] → X | null
    origin = getattr(annotation, "__origin__", None)
    if origin in (Union, types.UnionType):
        args = get_args(annotation)
        # Optional[X] 就是 Union[X, None]
        non_none = [a for a in args if a is not type(None)]
        if len(non_none) < len(args):
            # 有 None，是 Optional
            inner = " | ".join(resolve_type(a, local_ns) for a in non_none)
            return f"{inner} | null"
        # 纯 Union
        return " | ".join(resolve_type(a, local_ns) for a in args)

    if origin is Literal:
        return " | ".join(repr(value) for value in get_args(annotation))

    # List[X] → X[]
    if origin is list or (name == "list"):
        args = get_args(annotation)
        if args:
            return f"{resolve_type(args[0], local_ns)}[]"
        return "any[]"

    # Dict[K, V] → Record<K, V>
    if origin is dict or (name == "dict"):
        args = get_args(annotation)
        if len(args) == 2:
            key_ts = resolve_type(args[0], local_ns)
            val_ts = resolve_type(args[1], local_ns)
            return f"Record<{key_ts}, {val_ts}>"
        return "Record<string, any>"

    # 自定义类型（类名直接使用）
    if name:
        return name

    return "any"


def model_to_interface(cls) -> str:
    """将 Pydantic Model 转换为 TypeScript interface"""
    fields = cls.model_fields
    lines = []

    for field_name, field_info in fields.items():
        # 获取类型注解
        annotation = field_info.annotation
        ts_type = resolve_type(annotation)

        # 获取描述
        description = field_info.description or ""

        # 显式 alias 优先，否则统一输出 camelCase 字段
        alias = field_info.alias
        json_name = alias if alias else to_camel(field_name)

        # 添加注释
        if description:
            lines.append(f"  /** {description} */")

        # 添加字段
        optional = field_info.is_required() is False and not (cls.model_config.get("json_schema_extra") or {}).get("required_output")
        if optional:
            # 可选字段加 ?
            lines.append(f"  {json_name}?: {ts_type};")
        else:
            lines.append(f"  {json_name}: {ts_type};")

    class_name = cls.__name__
    return f"export interface {class_name} {{\n" + "\n".join(lines) + "\n}"


def generate_events_ts(events_module) -> str:
    """生成 WebSocket 事件名常量的 TypeScript 文件"""
    lines = [
        "/**",
        " * WebSocket 事件名常量",
        " * 自动生成 — 勿手动修改",
        f" * 来源: apps/shared/contracts/events.py",
        " */",
        "",
    ]

    for name in dir(events_module):
        if name.isupper():
            value = getattr(events_module, name)
            lines.append(f"export const {name} = '{value}';")

    return "\n".join(lines)


def generate(output_dir: str | None = None):
    """主生成函数"""
    # 确定路径
    script_dir = os.path.dirname(os.path.abspath(__file__))
    shared_dir = os.path.dirname(script_dir)
    project_root = os.path.dirname(os.path.dirname(shared_dir))
    if output_dir is None:
        output_dir = os.path.join(project_root, "packages", "types", "src", "contracts")

    os.makedirs(output_dir, exist_ok=True)

    # 导入所有 contract 模块
    sys.path.insert(0, shared_dir)
    from contracts.furnace import (
        FURNACE_LIMITS,
        FurnaceStatus, ProgramSegment, FurnacePreset,
        FurnaceConnectRequest, FurnaceConfig, SegmentProgress,
    )
    from contracts.mfc import (
        MfcConnectRequest, MfcDeviceInfo, MfcStatus, MfcSetpointRequest, MfcScanRequest,
    )
    from contracts.workflow import (
        WORKSTATION_TYPE_VALUES, NODE_TYPE_VALUES, NODE_CATEGORY_VALUES,
        EXECUTION_PHASE_VALUES, EXECUTION_PHASE_SPECS,
        WorkstationType, NodeType, NodeCategory, ExecutionPhase, NodeStatus,
        WorkflowNode, WorkflowValidationIssue, WorkflowValidationDetails, Workflow, IterationPathEntry, ExecutionSnapshot, CurrentStep, ExecutionEtaSnapshot,
        ExecutionEtaStep, NodeTiming, LoopProgress, WorkflowEtaEstimate,
        ExecutionStartRequest, ExecutionPreviewRequest, UnrolledWorkflowStep, WorkflowUnrollPreview,
        NodeStatusUpdate, NodesResetEvent, LoopIterationEvent,
        RawStreamData, EnrichedStreamData, EisResultData, EnrichedEisData,
    )
    from contracts.common import (
        DeviceConnectionStatus, SerialPortOption, DeviceError, LogEntry, LogEntryType,
        ChartDataPoint, ExecutionFailure, RuntimeDiagnosticBundle, NotificationMessage, HistoryQueryParams,
    )
    from contracts.runtime_device import (
        RuntimeDeviceState, RuntimeDeviceStatusEnvelope,
    )
    import contracts.events as events_module

    # ==================== 生成 furnace.ts ====================
    furnace_content = [
        "/**",
        " * 加热炉数据契约",
        " * 自动生成 — 勿手动修改",
        f" * 来源: apps/shared/contracts/furnace.py",
        " */",
        "",
    ]
    for model in [FurnaceStatus, ProgramSegment, FurnacePreset,
                  FurnaceConnectRequest, FurnaceConfig, SegmentProgress]:
        furnace_content.append(model_to_interface(model))
        furnace_content.append("")

    # 追加兼容别名与权威限制常量
    furnace_content.append("export type FurnaceSample = FurnaceStatus;")
    furnace_content.append("")
    furnace_content.append(
        "export const FURNACE_LIMITS = "
        + json.dumps(FURNACE_LIMITS, ensure_ascii=False, indent=2)
        + " as const;"
    )
    furnace_content.append("")

    with open(os.path.join(output_dir, "furnace.ts"), "w", encoding="utf-8") as f:
        f.write("\n".join(furnace_content))
    print(f"  Generated: contracts/furnace.ts")

    # ==================== 生成 mfc.ts ====================
    mfc_content = [
        "/**",
        " * MFC 数据契约",
        " * 自动生成 — 勿手动修改",
        f" * 来源: apps/shared/contracts/mfc.py",
        " */",
        "",
    ]
    for model in [MfcConnectRequest, MfcDeviceInfo, MfcStatus, MfcSetpointRequest, MfcScanRequest]:
        mfc_content.append(model_to_interface(model))
        mfc_content.append("")

    # 追加兼容别名
    mfc_content.append("export type MfcSample = MfcStatus;")
    mfc_content.append("")

    with open(os.path.join(output_dir, "mfc.ts"), "w", encoding="utf-8") as f:
        f.write("\n".join(mfc_content))
    print(f"  Generated: contracts/mfc.ts")

    # ==================== 生成 workflow.ts ====================
    workflow_content = [
        "/**",
        " * 工作流数据契约",
        " * 自动生成 — 勿手动修改",
        f" * 来源: apps/shared/contracts/workflow.py",
        " */",
        "import type { ExecutionFailure } from './common.js';",
        "",
    ]
    for model in [WorkflowNode, WorkflowValidationIssue, WorkflowValidationDetails, Workflow, IterationPathEntry, CurrentStep, ExecutionEtaSnapshot, ExecutionEtaStep, NodeTiming, LoopProgress,
                  WorkflowEtaEstimate, ExecutionStartRequest, ExecutionPreviewRequest, UnrolledWorkflowStep, WorkflowUnrollPreview,
                  ExecutionSnapshot,
                  NodeStatusUpdate, NodesResetEvent, LoopIterationEvent,
                  RawStreamData, EnrichedStreamData, EisResultData, EnrichedEisData]:
        workflow_content.append(model_to_interface(model))
        workflow_content.append("")

    # 写入枚举类型与规范（直接源自 contracts/workflow.py）
    node_type_union = " | ".join(repr(item) for item in NODE_TYPE_VALUES)
    node_category_union = " | ".join(repr(item) for item in NODE_CATEGORY_VALUES)
    workstation_union = " | ".join(repr(item) for item in WORKSTATION_TYPE_VALUES)
    workflow_content.extend([
        "/** 工作站类型 */",
        f"export type WorkstationType = {workstation_union};",
        "",
        "/** 节点类型 */",
        f"export type NodeType = {node_type_union};",
        "",
        "/** 节点分类 */",
        f"export type NodeCategory = {node_category_union};",
        "",
        "/** 执行阶段 */",
        f"export type ExecutionPhase = {' | '.join(repr(phase) for phase in EXECUTION_PHASE_VALUES)};",
        "",
        "/** 执行阶段语义规范（唯一权威源：apps/shared/contracts/workflow.py） */",
        "export const EXECUTION_PHASE_SPECS = "
        + json.dumps(EXECUTION_PHASE_SPECS, ensure_ascii=False, indent=2)
        + " as const;",
        "",
        "/** 节点状态 */",
        "export type NodeStatus = ExecutionPhase;",
        "",
    ])

    workflow_content.extend([
        "/** 测量参数别名；源自 devices/zahner/logic.py，规范字段优先。 */",
        "export const MEASUREMENT_PARAMETER_ALIASES: Readonly<Record<string, string>> = "
        + json.dumps(measurement_parameter_aliases(), ensure_ascii=False, indent=2) + ";",
        "",
    ])
    with open(os.path.join(output_dir, "workflow.ts"), "w", encoding="utf-8") as f:
        f.write("\n".join(workflow_content))
    print(f"  Generated: contracts/workflow.ts")

    # ==================== 生成 common.ts ====================
    common_content = [
        "/**",
        " * 通用数据契约",
        " * 自动生成 — 勿手动修改",
        f" * 来源: apps/shared/contracts/common.py",
        " */",
        "",
    ]
    for model in [SerialPortOption, DeviceError, LogEntry, ChartDataPoint, ExecutionFailure, RuntimeDiagnosticBundle, NotificationMessage, HistoryQueryParams]:
        common_content.append(model_to_interface(model))
        common_content.append("")

    # 写入简单类型别名
    common_content.extend([
        "/** 设备连接状态 */",
        "export type DeviceConnectionStatus = 'connected' | 'disconnected' | 'connecting' | 'error';",
        "",
        "/** 日志级别 */",
        "export type LogEntryType = 'success' | 'info' | 'warning' | 'error';",
        "",
    ])

    with open(os.path.join(output_dir, "common.ts"), "w", encoding="utf-8") as f:
        f.write("\n".join(common_content))
    print(f"  Generated: contracts/common.ts")

    # ==================== 生成 runtimeDevice.ts ====================
    runtime_device_content = [
        "/**",
        " * 统一设备 runtime 契约",
        " * 自动生成 — 勿手动修改",
        f" * 来源: apps/shared/contracts/runtime_device.py",
        " */",
        "",
    ]
    for model in [RuntimeDeviceState, RuntimeDeviceStatusEnvelope]:
        runtime_device_content.append(model_to_interface(model))
        runtime_device_content.append("")

    runtime_device_content.extend([
        "/** 设备类型 */",
        "export type RuntimeDeviceKind = 'furnace' | 'mfc' | 'zahner';",
        "",
        "/** 设备运行模式 */",
        "export type RuntimeDeviceMode = 'real' | 'simulator' | 'disconnected';",
        "",
    ])

    with open(os.path.join(output_dir, "runtimeDevice.ts"), "w", encoding="utf-8") as f:
        f.write("\n".join(runtime_device_content))
    print(f"  Generated: contracts/runtimeDevice.ts")

    # ==================== 生成 events.ts ====================
    events_content = generate_events_ts(events_module)

    with open(os.path.join(output_dir, "events.ts"), "w", encoding="utf-8") as f:
        f.write(events_content)
    print(f"  Generated: contracts/events.ts")

    # 完整设置响应和报告文档共用与运行时相同的模型。
    from contracts.settings import (FilePathConfig, RunMetadataValidationRequest, RunMetadataFieldErrors, RunMetadataValidationResult, NotificationSettings, CloudSettings, UserSettings, UserProfile, UserListResponse, UserSettingsResponse, CreateUserResponse)
    settings_models = [FilePathConfig, RunMetadataValidationRequest, RunMetadataFieldErrors, RunMetadataValidationResult, NotificationSettings, CloudSettings, UserSettings, UserProfile, UserListResponse, UserSettingsResponse, CreateUserResponse]
    content = ["/** 自动生成，来源 apps/shared/contracts/settings.py；勿手动修改。 */"]
    content.extend(model_to_interface(model) for model in settings_models)
    content.append("export const DEFAULT_FILE_PATH_CONFIG: FilePathConfig = " + json.dumps(FilePathConfig().model_dump(by_alias=True), ensure_ascii=False) + ";")
    with open(os.path.join(output_dir, "settings.ts"), "w", encoding="utf-8") as handle:
        handle.write("\n\n".join(content) + "\n")

    from contracts.report import (ReportStep, ReportArtifact, ReportWarning, ReportExecutionMetadata, FurnaceReportSample, MfcReportSample, ReportEnvironment, ReportCurveSeries, ReportMeasurementCurve, ExecutionReport)
    report_models = [ReportStep, ReportArtifact, ReportWarning, ReportExecutionMetadata, FurnaceReportSample, MfcReportSample, ReportEnvironment, ReportCurveSeries, ReportMeasurementCurve, ExecutionReport]
    content = ["/** 自动生成，来源 apps/shared/contracts/report.py；勿手动修改。 */", "import type { FilePathConfig } from './settings.js';"]
    content.extend(model_to_interface(model) for model in report_models)
    with open(os.path.join(output_dir, "report.ts"), "w", encoding="utf-8") as handle:
        handle.write("\n\n".join(content) + "\n")

    # ==================== 生成 index.ts ====================
    index_content = [
        "/**",
        " * 数据契约统一导出",
        " * 自动生成 — 勿手动修改",
        " *",
        " * 所有前后端共享的类型均从此文件导出。",
        " * 修改类型时请编辑 apps/shared/contracts/*.py，然后运行:",
        " *   uv run python -m apps.shared.contracts.generate",
        " */",
        "",
        "export * from './furnace.js';",
        "export * from './mfc.js';",
        "export * from './workflow.js';",
        "export * from './common.js';",
        "export * from './runtimeDevice.js';",
        "export * from './events.js';",
        "export * from './settings.js';",
        "export * from './report.js';",
        "",
    ]

    with open(os.path.join(output_dir, "index.ts"), "w", encoding="utf-8") as f:
        f.write("\n".join(index_content))
    print(f"  Generated: contracts/index.ts")

    print(f"\nAll types generated to: {output_dir}")



if __name__ == "__main__":
    if "--check" in sys.argv[1:]:
        import tempfile, shutil
        project_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
        target_dir = os.path.join(project_root, "packages", "types", "src", "contracts")
        with tempfile.TemporaryDirectory() as tmp_dir:
            generate(output_dir=tmp_dir)
            drifted = []
            for name in os.listdir(tmp_dir):
                expected = open(os.path.join(tmp_dir, name), encoding="utf-8").read()
                actual_path = os.path.join(target_dir, name)
                actual = open(actual_path, encoding="utf-8").read() if os.path.exists(actual_path) else None
                if expected != actual:
                    drifted.append(name)
            if drifted:
                print(f"契约派生文件已漂移，请重新运行 generate.py: {', '.join(drifted)}")
                sys.exit(1)
            print("契约派生文件一致性检查通过")
    else:
        print("Generating TypeScript types from Pydantic models...\n")
        generate()
