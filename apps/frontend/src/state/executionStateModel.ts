import { EXECUTION_PHASE_SPECS, type ExecutionPhase, type ExecutionSnapshot, type NodeStatus } from '@zahnerflow/types';

export type ExecutionCommand = 'start' | 'pause' | 'resume' | 'cancel' | 'reset';

export interface ExecutionCommandState {
  pending: ExecutionCommand | null;
  error: string | null;
}

export interface ExecutionPhaseDefinition {
  is: {
    active: boolean;
    terminal: boolean;
    running: boolean;
    paused: boolean;
    cancelling: boolean;
    completed: boolean;
    failed: boolean;
    cancelled: boolean;
  };
  can: {
    start: boolean;
    pause: boolean;
    resume: boolean;
    cancel: boolean;
    reset: boolean;
  };
  keeps: {
    identity: boolean;
    currentStep: boolean;
    nodeTimings: boolean;
    measurements: boolean;
    error: boolean;
  };
  view: {
    label: string;
    message: string;
    color: string;
  };
}

const phaseDefinition = (
  phase: ExecutionPhase,
  group: 'idle' | 'active' | 'terminal',
  allowedCommands: readonly ExecutionCommand[],
  label: string,
  message: string,
  color: string,
): ExecutionPhaseDefinition => ({
  is: {
    active: group === 'active',
    terminal: group === 'terminal',
    running: phase === 'running',
    paused: phase === 'paused',
    cancelling: phase === 'cancelling',
    completed: phase === 'completed',
    failed: phase === 'failed',
    cancelled: phase === 'cancelled',
  },
  can: {
    start: allowedCommands.includes('start'),
    pause: allowedCommands.includes('pause'),
    resume: allowedCommands.includes('resume'),
    cancel: allowedCommands.includes('cancel'),
    reset: allowedCommands.includes('reset'),
  },
  keeps: {
    identity: group !== 'idle',
    currentStep: group !== 'idle',
    nodeTimings: group !== 'idle',
    measurements: group !== 'idle',
    error: phase === 'failed',
  },
  view: { label, message, color },
});

const PHASE_UI_META: Record<ExecutionPhase, { label: string; message: string; color: string }> = {
  idle: { label: '就绪', message: '等待执行', color: 'var(--color-neutral)' },
  running: { label: '运行中', message: '流程运行中...', color: 'var(--color-primary)' },
  paused: { label: '已暂停', message: '流程已暂停', color: 'var(--color-primary)' },
  cancelling: { label: '停止中', message: '等待当前节点结束...', color: 'var(--color-warning)' },
  completed: { label: '已完成', message: '流程已完成', color: 'var(--color-success)' },
  failed: { label: '执行失败', message: '流程执行失败', color: 'var(--color-danger)' },
  cancelled: { label: '已取消', message: '流程已取消', color: 'var(--color-warning)' },
};

export const executionPhases = Object.fromEntries(
  (Object.keys(EXECUTION_PHASE_SPECS) as ExecutionPhase[]).map((phase) => {
    const spec = EXECUTION_PHASE_SPECS[phase];
    const ui = PHASE_UI_META[phase];
    return [
      phase,
      phaseDefinition(phase, spec.group, spec.allowedCommands, ui.label, ui.message, ui.color),
    ];
  }),
) as Record<ExecutionPhase, ExecutionPhaseDefinition>;

export interface ExecutionStateDescription extends ExecutionPhaseDefinition {
  phase: ExecutionPhase;
  identity: {
    executionId: string | null;
    workflowId: string | null;
  };
  progress: {
    currentStep: ExecutionSnapshot['currentStep'];
    nodeTimings: NonNullable<ExecutionSnapshot['nodeTimings']>;
    percentage: number;
  };
  result: {
    error: string | null;
  };
  command: ExecutionCommandState;
}

export type NodeExecutionPhase = 'pending' | NodeStatus;

export const readExecutionPhase = (status: string | null | undefined): ExecutionPhase =>
  status && status in executionPhases ? status as ExecutionPhase : 'idle';

export const describeExecution = (
  snapshot: ExecutionSnapshot | null | undefined,
  command: ExecutionCommandState = { pending: null, error: null },
): ExecutionStateDescription => {
  const phase = readExecutionPhase(snapshot?.status);
  const definition = executionPhases[phase];
  const elapsedSeconds = snapshot?.eta?.elapsedSeconds ?? 0;
  const remainingSeconds = snapshot?.eta?.estimatedRemainingSeconds ?? 0;
  const totalSeconds = elapsedSeconds + remainingSeconds;

  return {
    phase,
    ...definition,
    identity: {
      executionId: snapshot?.executionId ?? null,
      workflowId: snapshot?.workflowId ?? null,
    },
    progress: {
      currentStep: snapshot?.currentStep ?? null,
      nodeTimings: snapshot?.nodeTimings ?? [],
      percentage: totalSeconds > 0 ? Math.round((elapsedSeconds / totalSeconds) * 100) : 0,
    },
    result: {
      error: phase === 'failed' ? snapshot?.error || '执行失败' : command.error,
    },
    command,
  };
};

export const nodeStatusesFromSnapshot = (
  snapshot: ExecutionSnapshot,
  nodeCount: number,
): NodeStatus[] => {
  const statuses = new Array<NodeStatus>(nodeCount).fill('idle');
  const loops = snapshot.loopProgress ?? [];

  for (const timing of snapshot.nodeTimings ?? []) {
    if (timing.index < 0 || timing.index >= nodeCount) continue;
    const containingLoops = loops.filter(loop => (loop.nodeIndices ?? []).includes(timing.index));
    const belongsToCurrentIterations = containingLoops.every(loop =>
      (timing.iterationPath ?? []).some(entry =>
        entry.loopStartIndex === loop.loopStartIndex && entry.iteration === loop.current,
      ),
    );
    if (belongsToCurrentIterations) statuses[timing.index] = readExecutionPhase(timing.status);
  }

  const currentIndex = snapshot.currentStep?.index;
  const phase = readExecutionPhase(snapshot.status);
  if (currentIndex !== undefined && currentIndex !== null && currentIndex >= 0 && currentIndex < nodeCount) {
    if (phase === 'running' || phase === 'paused' || phase === 'cancelling') {
      statuses[currentIndex] = phase;
    }
  }

  return statuses;
};

export const nodePhaseForDisplay = (
  nodeStatus: string | null | undefined,
  nodeIndex: number,
  snapshot: ExecutionSnapshot | null | undefined,
): NodeExecutionPhase => {
  const execution = describeExecution(snapshot);
  const currentIndex = snapshot?.currentStep?.index;

  if (nodeStatus === 'running') {
    if (currentIndex === nodeIndex && execution.is.paused) return 'paused';
    if (currentIndex === nodeIndex && execution.is.cancelling) return 'cancelling';
    return 'running';
  }
  if (nodeStatus === 'completed') return 'completed';
  if (nodeStatus === 'failed') return 'failed';
  if (nodeStatus === 'cancelled') return 'cancelled';
  if (nodeStatus === 'paused') return 'paused';
  if (nodeStatus === 'cancelling') return 'cancelling';

  if (currentIndex !== undefined && currentIndex !== null) {
    if (nodeIndex < currentIndex) return 'completed';
    if (nodeIndex > currentIndex) return 'pending';
    if (execution.is.active || execution.is.terminal) return execution.phase;
  }

  if (execution.is.completed) return 'completed';
  return 'pending';
};
