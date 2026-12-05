"""
工作流数据契约

统一定义工作流相关的所有数据结构。
由 Python 契约与 generate.py 生成前端 TypeScript 类型；修改定义后须重新生成。
"""

from pydantic import Field, ConfigDict, StrictInt
from typing import Optional, List, Any, Literal
from ._base import ContractModel
from .common import ExecutionFailure


# ==================== 基础枚举 ====================

WORKSTATION_TYPE_VALUES = ("zahner-zennium",)

NODE_TYPE_VALUES = (
    "startup",
    "shutdown",
    "change_temperature",
    "change_gas_flow",
    "eis_potentiostatic",
    "eis_galvanostatic",
    "ocp_measurement",
    "chronoamperometry",
    "chronopotentiometry",
    "voltage_ramp",
    "current_ramp",
    "galvanostatic_switching",
    "potentiostatic_switching",
    "galvanostatic_step_ramp",
    "potentiostatic_step_ramp",
    "loop_start",
    "loop_end",
    "wait_delay",
    "scheduled_start",
    "workflow_block",
)

NODE_CATEGORY_VALUES = (
    "device",
    "basic_measurement",
    "advanced_measurement",
    "flow_control",
)

WorkstationType = Literal[*WORKSTATION_TYPE_VALUES]

NodeType = Literal[*NODE_TYPE_VALUES]

NodeCategory = Literal[*NODE_CATEGORY_VALUES]

EXECUTION_PHASE_VALUES = (
    "idle",
    "running",
    "paused",
    "cancelling",
    "completed",
    "failed",
    "cancelled",
)

EXECUTION_PHASE_SPECS = {
    "idle": {"group": "idle", "allowedCommands": ["start"]},
    "running": {"group": "active", "allowedCommands": ["pause", "cancel"]},
    "paused": {"group": "active", "allowedCommands": ["resume", "cancel"]},
    "cancelling": {"group": "active", "allowedCommands": []},
    "completed": {"group": "terminal", "allowedCommands": ["reset"]},
    "failed": {"group": "terminal", "allowedCommands": ["reset"]},
    "cancelled": {"group": "terminal", "allowedCommands": ["reset"]},
}

ExecutionPhase = Literal[*EXECUTION_PHASE_VALUES]

NodeStatus = ExecutionPhase


# ==================== 核心业务实体 ====================

class WorkflowNode(ContractModel):
    """
    工作流节点 — 画布上的一个方块

    代表实验流程中的一个操作步骤。
    """
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1, description="唯一标识 (如 node-1)")
    type: NodeType = Field(description="节点类型 (如 eis_potentiostatic)")
    config: dict = Field(default_factory=dict, description="节点参数 (扁平化)")
    group: Optional[dict] = Field(default=None, description="可选分组元数据，不参与节点参数")


class WorkflowValidationIssue(ContractModel):
    """启动前校验问题；nodeId 始终指向画布上可选择的源节点。"""
    nodeId: str
    nodeIndex: int = Field(ge=0, description="画布节点索引，从零开始")
    nodeType: str = Field(description="实际问题节点或高级节点类型")
    parameter: str = Field(description="问题参数；设备条件使用 device")
    message: str = Field(description="用户可读的问题说明")
    sourceNodeId: Optional[str] = Field(default=None, description="工作流块内部问题节点")


class WorkflowValidationDetails(ContractModel):
    code: Literal["WORKFLOW_VALIDATION_FAILED"] = "WORKFLOW_VALIDATION_FAILED"
    message: str = "工作流配置不完整，请修正后再运行。"
    issues: List[WorkflowValidationIssue]


class Workflow(ContractModel):
    """
    完整工作流 — 画布上所有节点的有序列表

    代表一个完整的实验流程。
    """
    id: str = Field(description="唯一标识 (如 wf-000008)")
    name: str = Field(description="工作流名称")
    nodes: List[WorkflowNode] = Field(description="节点列表 (顺序即拓扑)")
    ownerName: Optional[str] = Field(default=None, description="创建者")
    project_name: Optional[str] = Field(default=None, description="项目名称")
    individualName: Optional[str] = Field(default=None, description="样品名称 (用于报告)")


# ==================== 执行状态 ====================

class IterationPathEntry(ContractModel):
    """展开步骤所属的一层循环迭代。"""
    loopNodeId: str = Field(description="循环开始节点 ID")
    loopStartIndex: int = Field(description="循环开始节点在原工作流中的索引")
    iteration: int = Field(description="当前迭代序号，从 1 开始")
    totalIterations: int = Field(description="该层循环总迭代次数")

class CurrentStep(ContractModel):
    """当前执行步骤"""
    nodeId: Optional[str] = Field(default=None, description="当前节点 ID")
    nodeType: Optional[str] = Field(default=None, description="当前节点类型")
    index: int = Field(description="第几个节点 (共 total 个)")
    total: int = Field(description="节点总数")
    unrolledIndex: Optional[int] = Field(default=None, description="循环展开后的步骤索引")
    unrolledTotal: Optional[int] = Field(default=None, description="展开后的总步骤数")
    iterationPath: Optional[List[IterationPathEntry]] = Field(default=None, description="迭代路径，包含循环节点和迭代次数")
    blockPath: Optional[List[dict]] = Field(default=None, description="工作流块实例来源；条目中的 outerLoopDepth 是进入该块时已激活的外层循环数，旧记录可缺省")
    estimatedSeconds: Optional[float] = Field(default=None, description="当前节点预计时长 (秒)")
    etaSource: Optional[str] = Field(default=None, description="当前节点 ETA 来源: rule / history / fallback / actual")
    etaConfidence: Optional[float] = Field(default=None, description="当前节点 ETA 置信度 (0-1)")


class ExecutionEtaStep(ContractModel):
    """展开后步骤的 ETA 明细"""
    nodeId: Optional[str] = Field(default=None, description="节点 ID")
    nodeType: Optional[str] = Field(default=None, description="节点类型")
    sourceNodeId: Optional[str] = Field(default=None, description="所属画布节点 ID，包含高级节点和工作流块")
    autoBoundary: bool = Field(default=False, description="自动测量边界，不计入画布节点自身耗时")
    startOffsetSeconds: float = Field(default=0, description="相对计划起点的开始偏移 (秒)")
    skipped: bool = Field(default=False, description="从中途开始时跳过的步骤")
    completed: bool = Field(default=False, description="步骤已执行完成")
    actualSeconds: Optional[float] = Field(default=None, description="完成后的实际耗时 (秒)")
    scheduledAt: Optional[str] = Field(default=None, description="计划解析后的绝对定时时刻，显示不得重新解析配置")
    index: int = Field(description="原始节点索引")
    total: int = Field(description="原始节点总数")
    unrolledIndex: int = Field(description="循环展开后的步骤索引")
    unrolledTotal: int = Field(description="展开后的总步骤数")
    iterationPath: List[IterationPathEntry] = Field(default_factory=list, description="迭代路径，包含循环节点和迭代次数")
    blockPath: List[dict] = Field(default_factory=list, description="工作流块实例来源；条目中的 outerLoopDepth 是进入该块时已激活的外层循环数，旧记录可缺省")
    estimatedSeconds: float = Field(default=0, description="预计时长 (秒)")
    etaSource: str = Field(default="fallback", description="ETA 来源")
    etaConfidence: float = Field(default=0, description="ETA 置信度 (0-1)")
    etaSampleCount: int = Field(default=0, description="历史样本数")
    paramsHash: str = Field(description="持续时间相关参数指纹")


class ExecutionEtaSnapshot(ContractModel):
    """执行 ETA 快照，预览与运行共用同一份步骤时间线。"""
    estimatedTotalSeconds: float = Field(default=0, description="预计总时长 (秒)")
    estimatedRemainingSeconds: float = Field(default=0, description="预计剩余时长 (秒)")
    elapsedSeconds: float = Field(default=0, description="已运行时长 (秒)")
    currentStepEstimatedSeconds: Optional[float] = Field(default=None, description="当前步骤预计时长 (秒)")
    currentStepElapsedSeconds: Optional[float] = Field(default=None, description="当前步骤已运行时长 (秒)")
    source: str = Field(default="fallback", description="ETA 综合来源")
    confidence: float = Field(default=0, description="ETA 置信度 (0-1)")
    updatedAt: str = Field(description="ETA 生成时间 (ISO)")
    steps: List[ExecutionEtaStep] = Field(default_factory=list, description="同一次计划的步骤，运行中包含完成和跳过事实")


class NodeTiming(ContractModel):
    """一个节点在本次执行中的实际计时记录。"""
    nodeId: Optional[str] = Field(default=None, description="节点 ID")
    nodeType: Optional[str] = Field(default=None, description="节点类型")
    index: int = Field(description="原工作流节点索引")
    unrolledIndex: Optional[int] = Field(default=None, description="循环展开后的步骤索引")
    iterationPath: List[IterationPathEntry] = Field(default_factory=list, description="循环迭代路径")
    status: NodeStatus = Field(description="节点执行状态")
    estimatedSeconds: Optional[float] = Field(default=None, description="节点预计时长 (秒)")
    startedAt: Optional[str] = Field(default=None, description="节点开始时间 (ISO)")
    endedAt: Optional[str] = Field(default=None, description="节点结束时间 (ISO)")
    actualSeconds: Optional[float] = Field(default=None, description="节点实际耗时 (秒)")


class LoopProgress(ContractModel):
    loopStartIndex: int = Field(description="循环起始节点索引")
    current: int = Field(description="当前迭代序号，从 1 开始")
    total: int = Field(description="循环总迭代次数")
    nodeIndices: List[int] = Field(default_factory=list, description="循环体节点索引")


class WorkflowEtaEstimate(ContractModel):
    """执行前工作流 ETA 预估"""
    workflowId: Optional[str] = Field(default=None, description="工作流 ID")
    nodeCount: int = Field(description="原始节点数量")
    unrolledStepCount: int = Field(description="循环展开后的步骤数量")
    eta: ExecutionEtaSnapshot = Field(description="整体 ETA 快照")
    steps: List[ExecutionEtaStep] = Field(default_factory=list, description="展开后步骤 ETA 明细")


class ExecutionStartRequest(ContractModel):
    """创建执行请求"""
    model_config = ConfigDict(extra="forbid")
    commandSource: Literal["app", "cli", "agent"] = Field(default="app", description="命令来源，用于执行归属展示")
    nodes: List[WorkflowNode] = Field(default_factory=list, description="本次执行的画布节点")
    workflowId: Optional[str] = Field(default=None, description="可选工作流 ID，仅在不传节点时读取归档定义")
    ownerName: Optional[str] = Field(default=None, description="执行用户")
    workflowName: Optional[str] = Field(default=None, description="工作流名称建议")
    workstationType: Optional[WorkstationType] = Field(default=None, description="工作站类型")
    autoStartupConfig: dict = Field(default_factory=dict, description="自动启动程序配置")
    pathConfig: dict = Field(default_factory=dict, description="本次执行的文件路径配置")
    forceStartWithMissingRunMetadata: bool = Field(default=False, description="缺少用户/项目/样品名时是否强制启动")
    startFromUnrolledIndex: StrictInt = Field(default=0, ge=0, description="从第几个展开步骤开始执行，0 为从头开始")


class ExecutionPreviewRequest(ContractModel):
    model_config = ConfigDict(extra="forbid")
    nodes: Optional[List[WorkflowNode]] = Field(default=None, description="待预览节点；缺省时读取 workflowId")
    workflowId: Optional[str] = Field(default=None, description="已归档工作流")
    autoStartupConfig: dict = Field(default_factory=dict, description="自动启动配置")


class UnrolledWorkflowStep(ContractModel):
    """后端展开后的执行预览步骤"""
    nodeId: str = Field(description="展开后节点 ID")
    nodeType: NodeType = Field(description="展开后节点类型")
    originalIndex: int = Field(description="父工作流原始节点索引")
    sourceIndex: Optional[int] = Field(default=None, description="节点在来源工作流中的索引")
    unrolledIndex: int = Field(description="展开后步骤索引")
    unrolledTotal: int = Field(description="展开后总步骤数")
    iterationPath: List[IterationPathEntry] = Field(default_factory=list, description="循环迭代路径")
    loopContextStack: List[int] = Field(default_factory=list, description="循环上下文栈")
    loopDepth: int = Field(default=0, description="循环嵌套深度")
    blockPath: List[dict] = Field(default_factory=list, description="工作流块实例来源；条目中的 outerLoopDepth 是进入该块时已激活的外层循环数，旧记录可缺省")
    node: dict = Field(default_factory=dict, description="实际执行节点快照")
    parentNodeId: Optional[str] = Field(default=None, description="高级节点父节点 ID")
    parentNodeType: Optional[NodeType] = Field(default=None, description="高级节点父类型")
    stepIndex: Optional[int] = Field(default=None, description="高级节点内部步骤索引")
    totalSteps: Optional[int] = Field(default=None, description="高级节点内部总步骤数")
    stepValue: Optional[float] = Field(default=None, description="高级节点当前步设定值")
    cycleIndex: Optional[int] = Field(default=None, description="切换类高级节点周期索引")
    autoBoundary: Optional[bool] = Field(default=None, description="是否为自动启动/停止边界")


class WorkflowUnrollPreview(ContractModel):
    """后端展开预览响应"""
    nodeCount: int = Field(description="原始节点数量")
    steps: List[UnrolledWorkflowStep] = Field(default_factory=list, description="展开后步骤")
    summary: dict = Field(default_factory=dict, description="展开摘要")


class ExecutionSnapshot(ContractModel):
    electrodeAreaCm2: Optional[float] = Field(default=None, gt=0, allow_inf_nan=False, description="本次执行冻结的有效电极面积 cm²")
    runtimeId: str = Field(description="当前后端进程身份")
    snapshotSequence: int = Field(description="进程内快照交付序号，严格递增")
    commandSource: Literal["app", "cli", "agent"] = Field(default="app", description="执行发起入口")
    """
    执行快照 — 工作流正在跑时的进度状态

    后端每隔一段时间推送一次，告诉你跑到哪了。
    """
    status: ExecutionPhase = Field(description="整体状态")
    workflowId: Optional[str] = Field(default=None, description="工作流 ID")
    executionId: Optional[str] = Field(default=None, description="执行 ID")
    workflowName: Optional[str] = Field(default=None, description="工作流名称")
    ownerName: Optional[str] = Field(default=None, description="执行用户")
    workstationType: Optional[WorkstationType] = Field(default=None, description="工作站类型")
    nodes: List[WorkflowNode] = Field(default_factory=list, description="正在执行的工作流节点")
    currentStep: Optional[CurrentStep] = Field(default=None, description="当前步骤")
    startTime: Optional[str] = Field(default=None, description="开始时间 (ISO)")
    endTime: Optional[str] = Field(default=None, description="结束时间 (ISO)")
    duration: float = Field(default=0, description="已运行时长 (秒)")
    eta: Optional[ExecutionEtaSnapshot] = Field(default=None, description="运行时间估算")
    nodeTimings: List[NodeTiming] = Field(default_factory=list, description="本次执行的节点级计时记录")
    loopProgress: List[LoopProgress] = Field(default_factory=list, description="本次执行的循环进度")
    error: Optional[str] = Field(default=None, description="错误信息")
    failure: Optional[ExecutionFailure] = Field(default=None, description="当前执行结构化失败事实")
    timestamp: str = Field(description="快照时间")
    results: Optional[List[Any]] = Field(default=None, description="节点执行结果")


# ==================== WebSocket 事件载体 ====================

class NodeStatusUpdate(ContractModel):
    """
    节点状态更新事件

    某个节点的状态变化时推送。
    """
    executionId: str = Field(description="执行 ID")
    nodeId: Optional[str] = Field(default=None, description="节点 ID")
    originalIndex: int = Field(description="原工作流节点索引")
    unrolledIndex: Optional[int] = Field(default=None, description="展开后的步骤索引")
    iterationPath: List[IterationPathEntry] = Field(default_factory=list, description="循环迭代路径")
    status: NodeStatus = Field(description="新状态")
    result: Optional[Any] = Field(default=None, description="节点结果")


class NodesResetEvent(ContractModel):
    """
    节点重置事件

    用户点了"停止"或"重置"时推送。
    """
    targetStatus: str = Field(description="重置成什么状态")
    timestamp: str = Field(description="时间")
    message: Optional[str] = Field(default=None, description="可选提示信息")


class LoopIterationEvent(ContractModel):
    """
    循环迭代事件

    工作流里有循环时，每次迭代推送一次。
    """
    executionId: str = Field(description="执行 ID")
    loopStartIndex: int = Field(description="循环起始节点索引")
    iteration: int = Field(description="当前迭代序号，从 1 开始")
    totalIterations: int = Field(description="总共要迭代几次")
    nodeIndices: List[int] = Field(description="循环体包含的节点索引")


# ==================== 流数据 ====================

class RawStreamData(ContractModel):
    """
    原始测量流数据

    后端实时推送的电压/电流/时间数据点。
    """
    t: float = Field(description="时间 (秒)")
    v: float = Field(description="电压 (V)")
    i: float = Field(description="电流 (A)")


class EnrichedStreamData(ContractModel):
    """
    带上下文的流数据

    在 RawStreamData 基础上附加了执行上下文。
    """
    executionId: str = Field(description="执行 ID")
    stepIndex: int = Field(description="步骤索引")
    nodeId: str = Field(description="节点 ID")
    iterationPath: List[IterationPathEntry] = Field(default_factory=list, description="数据所属的循环迭代路径")
    data: RawStreamData = Field(description="原始数据")


class EisResultData(ContractModel):
    """EIS 完整结果事件中的阻抗数据。"""
    frequency: List[float] = Field(description="频率数组 (Hz)")
    z_real: List[float] = Field(alias="z_real", description="阻抗实部数组")
    z_imag: List[float] = Field(alias="z_imag", description="阻抗虚部数组")
    point_count: int = Field(alias="point_count", description="数据点数量")
    csv_path: Optional[str] = Field(default=None, alias="csv_path", description="CSV 文件路径")


class EnrichedEisData(ContractModel):
    """带执行和循环上下文的 EIS 完整结果事件。"""
    executionId: str = Field(description="执行 ID")
    nodeIndex: int = Field(description="原工作流节点索引")
    nodeId: str = Field(description="节点 ID")
    iterationPath: List[IterationPathEntry] = Field(default_factory=list, description="数据所属的循环迭代路径")
    data: EisResultData = Field(description="EIS 阻抗数据")
