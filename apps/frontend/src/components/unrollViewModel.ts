import type {
  IterationPathEntry,
  UnrolledWorkflowStep,
  WorkflowUnrollPreview,
} from '@zahnerflow/types';
import {
  formatIterationPath,
  toIterationPath,
} from '../utils/iterationPath';
import {
  formatPresentationNumber,
  getNodePresentation,
  getNodeDisplayName,
  summarizeNodeParameters,
} from '../types/NodeConfiguration';

export type UnrollExplorerGroupKind = 'loop' | 'advanced';

export interface UnrollBlockPathEntry {
  blockNodeId: string;
  blockWorkflowId: string;
  blockWorkflowName?: string;
  blockOriginalIndex?: number;
  outerLoopDepth?: number;
}

export interface UnrollAdvancedMeta {
  parentNodeId: string | null;
  parentNodeType: string;
  parentDisplayName: string;
  stepIndex: number | null;
  totalSteps: number | null;
  cycleIndex: number | null;
  stepValue: number | null;
  stepLabel: string;
  cycleLabel: string;
  valueLabel: string;
}

export interface UnrollExplorerRow {
  /** Stable UI key. The backend unrolled index is always part of the key. */
  key: string;
  /** Original backend step object, kept intact for selection and execution. */
  step: UnrolledWorkflowStep;
  unrolledIndex: number;
  /** One-based display ordinal derived from the backend index, not the array position. */
  ordinal: number;
  displayName: string;
  parameterSummary: string;
  iterationPath: IterationPathEntry[];
  iterationLabel: string;
  blockPath: UnrollBlockPathEntry[];
  blockKey: string;
  blockLabel: string;
  advancedLabel: string;
  advancedMeta: UnrollAdvancedMeta | null;
  isAutomaticBoundary: boolean;
  isSelectable: boolean;
}

export interface UnrollExplorerModel {
  rows: UnrollExplorerRow[];
  rowByUnrolledIndex: ReadonlyMap<number, UnrollExplorerRow>;
  totalSteps: number;
}

export interface UnrollColumnGroupNode {
  kind: 'group';
  key: string;
  title: string;
  meta: string;
  groupKind: UnrollExplorerGroupKind;
  firstUnrolledIndex: number;
  lastUnrolledIndex: number;
  stepCount: number;
  children: UnrollColumnNode[];
}

export interface UnrollColumnStepNode {
  kind: 'step';
  key: string;
  title: string;
  meta: string;
  row: UnrollExplorerRow;
}

export type UnrollColumnNode = UnrollColumnGroupNode | UnrollColumnStepNode;

export interface UnrollColumnTree {
  items: UnrollColumnNode[];
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function optionalInteger(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : undefined;
}

function optionalFiniteNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Parse the actual blockPath fields emitted by loop_unroller.py. */
export function toUnrollBlockPath(value: unknown): UnrollBlockPathEntry[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const entry = item as Record<string, unknown>;
    const blockNodeId = optionalString(entry.blockNodeId) ?? '';
    const blockWorkflowId = optionalString(entry.blockWorkflowId) ?? '';
    if (!blockNodeId && !blockWorkflowId) return [];

    const blockWorkflowName = optionalString(entry.blockWorkflowName);
    const blockOriginalIndex = optionalInteger(entry.blockOriginalIndex);
    const outerLoopDepth = optionalInteger(entry.outerLoopDepth);
    return [{
      blockNodeId,
      blockWorkflowId,
      ...(outerLoopDepth !== undefined && outerLoopDepth >= 0 ? { outerLoopDepth } : {}),
      ...(blockWorkflowName ? { blockWorkflowName } : {}),
      ...(blockOriginalIndex !== undefined ? { blockOriginalIndex } : {}),
    }];
  });
}

function blockPathKey(blockPath: readonly UnrollBlockPathEntry[]): string {
  if (blockPath.length === 0) return '';
  return JSON.stringify(blockPath.map((entry) => ({
    blockNodeId: entry.blockNodeId,
    blockWorkflowId: entry.blockWorkflowId,
    blockOriginalIndex: entry.blockOriginalIndex,
  })));
}

function formatBlockPath(blockPath: readonly UnrollBlockPathEntry[]): string {
  return blockPath
    .map((entry) => entry.blockWorkflowName || entry.blockWorkflowId || entry.blockNodeId || '工作流块')
    .join(' / ');
}

function buildAdvancedMeta(step: UnrolledWorkflowStep): UnrollAdvancedMeta | null {
  const parentNodeType = optionalString(step.parentNodeType);
  const parentNodeId = optionalString(step.parentNodeId) ?? null;
  if (!parentNodeType && !parentNodeId) return null;

  const resolvedParentType = parentNodeType ?? '高级节点';
  const valueUnit = getNodePresentation(resolvedParentType)?.summaryFields.find(field => field.unit === 'A' || field.unit === 'V')?.unit;
  const stepIndex = optionalInteger(step.stepIndex) ?? null;
  const totalSteps = optionalInteger(step.totalSteps) ?? null;
  const cycleIndex = optionalInteger(step.cycleIndex) ?? null;
  const stepValue = optionalFiniteNumber(step.stepValue) ?? null;

  return {
    parentNodeId,
    parentNodeType: resolvedParentType,
    parentDisplayName: getNodeDisplayName(resolvedParentType),
    stepIndex,
    totalSteps,
    cycleIndex,
    stepValue,
    stepLabel: stepIndex === null
      ? ''
      : `步骤 ${stepIndex + 1}${totalSteps === null ? '' : `/${totalSteps}`}`,
    cycleLabel: cycleIndex === null ? '' : `周期 ${cycleIndex + 1}`,
    valueLabel: stepValue === null ? '' : `设定值 ${formatPresentationNumber(stepValue)}${valueUnit ? ` ${valueUnit}` : ''}`,
  };
}

function buildRow(step: UnrolledWorkflowStep): UnrollExplorerRow {
  const iterationPath = toIterationPath(step.iterationPath);
  const normalizedBlockPath = toUnrollBlockPath(step.blockPath);
  const advancedMeta = buildAdvancedMeta(step);
  const displayName = getNodeDisplayName(step.nodeType);
  const parameterSummary = summarizeNodeParameters(step.nodeType, step.node ?? {});
  const iterationLabel = formatIterationPath(iterationPath, '');
  const blockLabel = formatBlockPath(normalizedBlockPath);
  const advancedLabel = advancedMeta
    ? [
      advancedMeta.parentDisplayName,
      advancedMeta.stepLabel,
      advancedMeta.cycleLabel,
      advancedMeta.valueLabel,
    ].filter(Boolean).join(' · ')
    : '';
  const isAutomaticBoundary = step.autoBoundary === true;
  const ordinal = step.unrolledIndex + 1;
  const key = `step:${step.unrolledIndex}:${step.nodeId}`;

  return {
    key,
    step,
    unrolledIndex: step.unrolledIndex,
    ordinal,
    displayName,
    parameterSummary,
    iterationPath,
    iterationLabel,
    blockPath: normalizedBlockPath,
    blockKey: blockPathKey(normalizedBlockPath),
    blockLabel,
    advancedLabel,
    advancedMeta,
    isAutomaticBoundary,
    isSelectable: !isAutomaticBoundary && step.nodeType !== 'startup' && step.nodeType !== 'shutdown',
  };
}

function previewSummaryNumber(preview: WorkflowUnrollPreview, key: string): number | undefined {
  const value = preview.summary?.[key];
  if (value === null || value === undefined || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

/**
 * Convert the backend preview into presentation metadata without expanding,
 * sorting, filtering, or renumbering any step.
 */
export function buildUnrollExplorerModel(preview: WorkflowUnrollPreview): UnrollExplorerModel {
  const steps = preview.steps ?? [];
  const rows = steps.map(buildRow);
  const rowByUnrolledIndex = new Map<number, UnrollExplorerRow>();
  rows.forEach((row) => rowByUnrolledIndex.set(row.unrolledIndex, row));

  const declaredTotal = previewSummaryNumber(preview, 'totalSteps')
    ?? optionalInteger(rows[0]?.step.unrolledTotal);

  return {
    rows,
    rowByUnrolledIndex,
    totalSteps: declaredTotal ?? rows.length,
  };
}

interface GroupDescriptor {
  identity: string;
  kind: UnrollExplorerGroupKind;
  title: string;
  meta: string;
}

function groupsForRow(row: UnrollExplorerRow): GroupDescriptor[] {
  const groups: GroupDescriptor[] = row.iterationPath.map((entry, depth) => {
    // Loops that were active on entry span the block. With older plans the
    // owning block is unknown, so retain their original unscoped loop identity.
    const owningBlocks = row.blockPath.filter(block =>
      block.outerLoopDepth !== undefined && block.outerLoopDepth <= depth);
    return {
      identity: JSON.stringify(['loop', entry.loopNodeId, entry.loopStartIndex,
        entry.iteration, entry.totalIterations, blockPathKey(owningBlocks)]),
      kind: 'loop',
      title: `第${depth + 1}层循环 · 第${entry.iteration}轮`,
      meta: `第 ${entry.iteration}/${entry.totalIterations} 轮`,
    };
  });
  if (row.advancedMeta) {
    const { parentNodeId, parentNodeType, parentDisplayName } = row.advancedMeta;
    groups.push({
      identity: JSON.stringify(['advanced', row.blockKey, parentNodeId, parentNodeType, row.step.originalIndex]),
      kind: 'advanced',
      title: parentDisplayName,
      meta: `展开为 ${row.displayName}`,
    });
  }
  return groups;
}

/** Backend rows arrive in execution order, so only the preceding open groups can continue. */
export function buildUnrollColumnTree(model: UnrollExplorerModel): UnrollColumnTree {
  const items: UnrollColumnNode[] = [];
  const open: { identity: string; node: UnrollColumnGroupNode }[] = [];

  for (const row of model.rows) {
    if (row.isAutomaticBoundary) continue;
    const groups = groupsForRow(row);
    let shared = 0;
    while (shared < groups.length && open[shared]?.identity === groups[shared].identity) shared++;
    open.length = shared;
    if (!row.isSelectable) continue;

    for (let depth = shared; depth < groups.length; depth++) {
      const group = groups[depth];
      const node: UnrollColumnGroupNode = {
        kind: 'group',
        key: `group:${row.unrolledIndex}:${depth}`,
        groupKind: group.kind,
        title: group.title,
        meta: group.meta,
        firstUnrolledIndex: row.unrolledIndex,
        lastUnrolledIndex: row.unrolledIndex,
        stepCount: 0,
        children: [],
      };
      const siblings = open.at(-1)?.node.children ?? items;
      siblings.push(node);
      open.push({ identity: group.identity, node });
    }
    for (const { node } of open) {
      node.lastUnrolledIndex = row.unrolledIndex;
      node.stepCount++;
    }
    const children = open.at(-1)?.node.children ?? items;
    children.push({
      kind: 'step',
      key: row.key,
      title: row.advancedLabel || row.displayName,
      meta: row.parameterSummary === '-' ? '无额外参数' : row.parameterSummary,
      row,
    });
  }
  return { items };
}
