/**
 * 工作流数据契约
 * 自动生成 — 勿手动修改
 * 来源: apps/shared/contracts/workflow.py
 */
import type { ExecutionFailure } from './common.js';

export interface WorkflowNode {
  /** 唯一标识 (如 node-1) */
  id: string;
  /** 节点类型 (如 eis_potentiostatic) */
  type: 'startup' | 'shutdown' | 'change_temperature' | 'change_gas_flow' | 'eis_potentiostatic' | 'eis_galvanostatic' | 'ocp_measurement' | 'chronoamperometry' | 'chronopotentiometry' | 'voltage_ramp' | 'current_ramp' | 'galvanostatic_switching' | 'potentiostatic_switching' | 'galvanostatic_step_ramp' | 'potentiostatic_step_ramp' | 'loop_start' | 'loop_end' | 'wait_delay' | 'scheduled_start' | 'workflow_block';
  /** 节点参数 (扁平化) */
  config?: Record<string, any>;
  /** 可选分组元数据，不参与节点参数 */
  group?: Record<string, any> | null;
}

export interface WorkflowValidationIssue {
  nodeId: string;
  /** 画布节点索引，从零开始 */
  nodeIndex: number;
  /** 实际问题节点或高级节点类型 */
  nodeType: string;
  /** 问题参数；设备条件使用 device */
  parameter: string;
  /** 用户可读的问题说明 */
  message: string;
  /** 工作流块内部问题节点 */
  sourceNodeId?: string | null;
}

export interface WorkflowValidationDetails {
  code?: 'WORKFLOW_VALIDATION_FAILED';
  message?: string;
  issues: WorkflowValidationIssue[];
}

export interface Workflow {
  /** 唯一标识 (如 wf-000008) */
  id: string;
  /** 工作流名称 */
  name: string;
  /** 节点列表 (顺序即拓扑) */
  nodes: WorkflowNode[];
  /** 创建者 */
  ownerName?: string | null;
  /** 项目名称 */
  projectName?: string | null;
  /** 样品名称 (用于报告) */
  individualName?: string | null;
}

export interface IterationPathEntry {
  /** 循环开始节点 ID */
  loopNodeId: string;
  /** 循环开始节点在原工作流中的索引 */
  loopStartIndex: number;
  /** 当前迭代序号，从 1 开始 */
  iteration: number;
  /** 该层循环总迭代次数 */
  totalIterations: number;
}

export interface CurrentStep {
  /** 当前节点 ID */
  nodeId?: string | null;
  /** 当前节点类型 */
  nodeType?: string | null;
  /** 第几个节点 (共 total 个) */
  index: number;
  /** 节点总数 */
  total: number;
  /** 循环展开后的步骤索引 */
  unrolledIndex?: number | null;
  /** 展开后的总步骤数 */
  unrolledTotal?: number | null;
  /** 迭代路径，包含循环节点和迭代次数 */
  iterationPath?: IterationPathEntry[] | null;
  /** 工作流块实例来源；条目中的 outerLoopDepth 是进入该块时已激活的外层循环数，旧记录可缺省 */
  blockPath?: Record<string, any>[] | null;
  /** 当前节点预计时长 (秒) */
  estimatedSeconds?: number | null;
  /** 当前节点 ETA 来源: rule / history / fallback / actual */
  etaSource?: string | null;
  /** 当前节点 ETA 置信度 (0-1) */
  etaConfidence?: number | null;
}

export interface ExecutionEtaSnapshot {
  /** 预计总时长 (秒) */
  estimatedTotalSeconds?: number;
  /** 预计剩余时长 (秒) */
  estimatedRemainingSeconds?: number;
  /** 已运行时长 (秒) */
  elapsedSeconds?: number;
  /** 当前步骤预计时长 (秒) */
  currentStepEstimatedSeconds?: number | null;
  /** 当前步骤已运行时长 (秒) */
  currentStepElapsedSeconds?: number | null;
  /** ETA 综合来源 */
  source?: string;
  /** ETA 置信度 (0-1) */
  confidence?: number;
  /** ETA 生成时间 (ISO) */
  updatedAt: string;
  /** 同一次计划的步骤，运行中包含完成和跳过事实 */
  steps?: ExecutionEtaStep[];
}

export interface ExecutionEtaStep {
  /** 节点 ID */
  nodeId?: string | null;
  /** 节点类型 */
  nodeType?: string | null;
  /** 所属画布节点 ID，包含高级节点和工作流块 */
  sourceNodeId?: string | null;
  /** 自动测量边界，不计入画布节点自身耗时 */
  autoBoundary?: boolean;
  /** 相对计划起点的开始偏移 (秒) */
  startOffsetSeconds?: number;
  /** 从中途开始时跳过的步骤 */
  skipped?: boolean;
  /** 步骤已执行完成 */
  completed?: boolean;
  /** 完成后的实际耗时 (秒) */
  actualSeconds?: number | null;
  /** 计划解析后的绝对定时时刻，显示不得重新解析配置 */
  scheduledAt?: string | null;
  /** 原始节点索引 */
  index: number;
  /** 原始节点总数 */
  total: number;
  /** 循环展开后的步骤索引 */
  unrolledIndex: number;
  /** 展开后的总步骤数 */
  unrolledTotal: number;
  /** 迭代路径，包含循环节点和迭代次数 */
  iterationPath?: IterationPathEntry[];
  /** 工作流块实例来源；条目中的 outerLoopDepth 是进入该块时已激活的外层循环数，旧记录可缺省 */
  blockPath?: Record<string, any>[];
  /** 预计时长 (秒) */
  estimatedSeconds?: number;
  /** ETA 来源 */
  etaSource?: string;
  /** ETA 置信度 (0-1) */
  etaConfidence?: number;
  /** 历史样本数 */
  etaSampleCount?: number;
  /** 持续时间相关参数指纹 */
  paramsHash: string;
}

export interface NodeTiming {
  /** 节点 ID */
  nodeId?: string | null;
  /** 节点类型 */
  nodeType?: string | null;
  /** 原工作流节点索引 */
  index: number;
  /** 循环展开后的步骤索引 */
  unrolledIndex?: number | null;
  /** 循环迭代路径 */
  iterationPath?: IterationPathEntry[];
  /** 节点执行状态 */
  status: 'idle' | 'running' | 'paused' | 'cancelling' | 'completed' | 'failed' | 'cancelled';
  /** 节点预计时长 (秒) */
  estimatedSeconds?: number | null;
  /** 节点开始时间 (ISO) */
  startedAt?: string | null;
  /** 节点结束时间 (ISO) */
  endedAt?: string | null;
  /** 节点实际耗时 (秒) */
  actualSeconds?: number | null;
}

export interface LoopProgress {
  /** 循环起始节点索引 */
  loopStartIndex: number;
  /** 当前迭代序号，从 1 开始 */
  current: number;
  /** 循环总迭代次数 */
  total: number;
  /** 循环体节点索引 */
  nodeIndices?: number[];
}

export interface WorkflowEtaEstimate {
  /** 工作流 ID */
  workflowId?: string | null;
  /** 原始节点数量 */
  nodeCount: number;
  /** 循环展开后的步骤数量 */
  unrolledStepCount: number;
  /** 整体 ETA 快照 */
  eta: ExecutionEtaSnapshot;
  /** 展开后步骤 ETA 明细 */
  steps?: ExecutionEtaStep[];
}

export interface ExecutionStartRequest {
  /** 命令来源，用于执行归属展示 */
  commandSource?: 'app' | 'cli' | 'agent';
  /** 本次执行的画布节点 */
  nodes?: WorkflowNode[];
  /** 可选工作流 ID，仅在不传节点时读取归档定义 */
  workflowId?: string | null;
  /** 执行用户 */
  ownerName?: string | null;
  /** 工作流名称建议 */
  workflowName?: string | null;
  /** 工作站类型 */
  workstationType?: 'zahner-zennium' | null;
  /** 自动启动程序配置 */
  autoStartupConfig?: Record<string, any>;
  /** 本次执行的文件路径配置 */
  pathConfig?: Record<string, any>;
  /** 缺少用户/项目/样品名时是否强制启动 */
  forceStartWithMissingRunMetadata?: boolean;
  /** 从第几个展开步骤开始执行，0 为从头开始 */
  startFromUnrolledIndex?: number;
}

export interface ExecutionPreviewRequest {
  /** 待预览节点；缺省时读取 workflowId */
  nodes?: WorkflowNode[] | null;
  /** 已归档工作流 */
  workflowId?: string | null;
  /** 自动启动配置 */
  autoStartupConfig?: Record<string, any>;
}

export interface UnrolledWorkflowStep {
  /** 展开后节点 ID */
  nodeId: string;
  /** 展开后节点类型 */
  nodeType: 'startup' | 'shutdown' | 'change_temperature' | 'change_gas_flow' | 'eis_potentiostatic' | 'eis_galvanostatic' | 'ocp_measurement' | 'chronoamperometry' | 'chronopotentiometry' | 'voltage_ramp' | 'current_ramp' | 'galvanostatic_switching' | 'potentiostatic_switching' | 'galvanostatic_step_ramp' | 'potentiostatic_step_ramp' | 'loop_start' | 'loop_end' | 'wait_delay' | 'scheduled_start' | 'workflow_block';
  /** 父工作流原始节点索引 */
  originalIndex: number;
  /** 节点在来源工作流中的索引 */
  sourceIndex?: number | null;
  /** 展开后步骤索引 */
  unrolledIndex: number;
  /** 展开后总步骤数 */
  unrolledTotal: number;
  /** 循环迭代路径 */
  iterationPath?: IterationPathEntry[];
  /** 循环上下文栈 */
  loopContextStack?: number[];
  /** 循环嵌套深度 */
  loopDepth?: number;
  /** 工作流块实例来源；条目中的 outerLoopDepth 是进入该块时已激活的外层循环数，旧记录可缺省 */
  blockPath?: Record<string, any>[];
  /** 实际执行节点快照 */
  node?: Record<string, any>;
  /** 高级节点父节点 ID */
  parentNodeId?: string | null;
  /** 高级节点父类型 */
  parentNodeType?: 'startup' | 'shutdown' | 'change_temperature' | 'change_gas_flow' | 'eis_potentiostatic' | 'eis_galvanostatic' | 'ocp_measurement' | 'chronoamperometry' | 'chronopotentiometry' | 'voltage_ramp' | 'current_ramp' | 'galvanostatic_switching' | 'potentiostatic_switching' | 'galvanostatic_step_ramp' | 'potentiostatic_step_ramp' | 'loop_start' | 'loop_end' | 'wait_delay' | 'scheduled_start' | 'workflow_block' | null;
  /** 高级节点内部步骤索引 */
  stepIndex?: number | null;
  /** 高级节点内部总步骤数 */
  totalSteps?: number | null;
  /** 高级节点当前步设定值 */
  stepValue?: number | null;
  /** 切换类高级节点周期索引 */
  cycleIndex?: number | null;
  /** 是否为自动启动/停止边界 */
  autoBoundary?: boolean | null;
}

export interface WorkflowUnrollPreview {
  /** 原始节点数量 */
  nodeCount: number;
  /** 展开后步骤 */
  steps?: UnrolledWorkflowStep[];
  /** 展开摘要 */
  summary?: Record<string, any>;
}

export interface ExecutionSnapshot {
  /** 本次执行冻结的有效电极面积 cm² */
  electrodeAreaCm2?: number | null;
  /** 当前后端进程身份 */
  runtimeId: string;
  /** 进程内快照交付序号，严格递增 */
  snapshotSequence: number;
  /** 执行发起入口 */
  commandSource?: 'app' | 'cli' | 'agent';
  /** 整体状态 */
  status: 'idle' | 'running' | 'paused' | 'cancelling' | 'completed' | 'failed' | 'cancelled';
  /** 工作流 ID */
  workflowId?: string | null;
  /** 执行 ID */
  executionId?: string | null;
  /** 工作流名称 */
  workflowName?: string | null;
  /** 执行用户 */
  ownerName?: string | null;
  /** 工作站类型 */
  workstationType?: 'zahner-zennium' | null;
  /** 正在执行的工作流节点 */
  nodes?: WorkflowNode[];
  /** 当前步骤 */
  currentStep?: CurrentStep | null;
  /** 开始时间 (ISO) */
  startTime?: string | null;
  /** 结束时间 (ISO) */
  endTime?: string | null;
  /** 已运行时长 (秒) */
  duration?: number;
  /** 运行时间估算 */
  eta?: ExecutionEtaSnapshot | null;
  /** 本次执行的节点级计时记录 */
  nodeTimings?: NodeTiming[];
  /** 本次执行的循环进度 */
  loopProgress?: LoopProgress[];
  /** 错误信息 */
  error?: string | null;
  /** 当前执行结构化失败事实 */
  failure?: ExecutionFailure | null;
  /** 快照时间 */
  timestamp: string;
  /** 节点执行结果 */
  results?: any[] | null;
}

export interface NodeStatusUpdate {
  /** 执行 ID */
  executionId: string;
  /** 节点 ID */
  nodeId?: string | null;
  /** 原工作流节点索引 */
  originalIndex: number;
  /** 展开后的步骤索引 */
  unrolledIndex?: number | null;
  /** 循环迭代路径 */
  iterationPath?: IterationPathEntry[];
  /** 新状态 */
  status: 'idle' | 'running' | 'paused' | 'cancelling' | 'completed' | 'failed' | 'cancelled';
  /** 节点结果 */
  result?: any | null;
}

export interface NodesResetEvent {
  /** 重置成什么状态 */
  targetStatus: string;
  /** 时间 */
  timestamp: string;
  /** 可选提示信息 */
  message?: string | null;
}

export interface LoopIterationEvent {
  /** 执行 ID */
  executionId: string;
  /** 循环起始节点索引 */
  loopStartIndex: number;
  /** 当前迭代序号，从 1 开始 */
  iteration: number;
  /** 总共要迭代几次 */
  totalIterations: number;
  /** 循环体包含的节点索引 */
  nodeIndices: number[];
}

export interface RawStreamData {
  /** 时间 (秒) */
  t: number;
  /** 电压 (V) */
  v: number;
  /** 电流 (A) */
  i: number;
}

export interface EnrichedStreamData {
  /** 执行 ID */
  executionId: string;
  /** 步骤索引 */
  stepIndex: number;
  /** 节点 ID */
  nodeId: string;
  /** 数据所属的循环迭代路径 */
  iterationPath?: IterationPathEntry[];
  /** 原始数据 */
  data: RawStreamData;
}

export interface EisResultData {
  /** 频率数组 (Hz) */
  frequency: number[];
  /** 阻抗实部数组 */
  z_real: number[];
  /** 阻抗虚部数组 */
  z_imag: number[];
  /** 数据点数量 */
  point_count: number;
  /** CSV 文件路径 */
  csv_path?: string | null;
}

export interface EnrichedEisData {
  /** 执行 ID */
  executionId: string;
  /** 原工作流节点索引 */
  nodeIndex: number;
  /** 节点 ID */
  nodeId: string;
  /** 数据所属的循环迭代路径 */
  iterationPath?: IterationPathEntry[];
  /** EIS 阻抗数据 */
  data: EisResultData;
}

/** 工作站类型 */
export type WorkstationType = 'zahner-zennium';

/** 节点类型 */
export type NodeType = 'startup' | 'shutdown' | 'change_temperature' | 'change_gas_flow' | 'eis_potentiostatic' | 'eis_galvanostatic' | 'ocp_measurement' | 'chronoamperometry' | 'chronopotentiometry' | 'voltage_ramp' | 'current_ramp' | 'galvanostatic_switching' | 'potentiostatic_switching' | 'galvanostatic_step_ramp' | 'potentiostatic_step_ramp' | 'loop_start' | 'loop_end' | 'wait_delay' | 'scheduled_start' | 'workflow_block';

/** 节点分类 */
export type NodeCategory = 'device' | 'basic_measurement' | 'advanced_measurement' | 'flow_control';

/** 执行阶段 */
export type ExecutionPhase = 'idle' | 'running' | 'paused' | 'cancelling' | 'completed' | 'failed' | 'cancelled';

/** 执行阶段语义规范（唯一权威源：apps/shared/contracts/workflow.py） */
export const EXECUTION_PHASE_SPECS = {
  "idle": {
    "group": "idle",
    "allowedCommands": [
      "start"
    ]
  },
  "running": {
    "group": "active",
    "allowedCommands": [
      "pause",
      "cancel"
    ]
  },
  "paused": {
    "group": "active",
    "allowedCommands": [
      "resume",
      "cancel"
    ]
  },
  "cancelling": {
    "group": "active",
    "allowedCommands": []
  },
  "completed": {
    "group": "terminal",
    "allowedCommands": [
      "reset"
    ]
  },
  "failed": {
    "group": "terminal",
    "allowedCommands": [
      "reset"
    ]
  },
  "cancelled": {
    "group": "terminal",
    "allowedCommands": [
      "reset"
    ]
  }
} as const;

/** 节点状态 */
export type NodeStatus = ExecutionPhase;

/** 测量参数别名；源自 devices/zahner/logic.py，规范字段优先。 */
export const MEASUREMENT_PARAMETER_ALIASES: Readonly<Record<string, string>> = {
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
  "holdTime2": "hold_time_2"
};
