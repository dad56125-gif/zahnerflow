import { selectCanvasEditable, useExecutionStore } from '../../state/executionStateBridge';
import { ReportComparison } from './ReportComparison';
import { ReportPreview } from './ReportPreview';
import { StatusLabel } from './ReportStatus';
import { statusClass } from './reportPresentation';
import type { ExecutionReport } from '@zahnerflow/types';
/**
 * 实验记录 modal — 左侧 workflow 树 + 右侧定义/报告切换
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SplitPaneModal, SplitPaneModalItem } from '../shared/SplitPaneModal';
import { DiagnosticExportButton } from '../diagnostics/DiagnosticExportButton';
import { runtimeClient } from '../../runtimeClient';
import { useCanvasStore } from '../../state/canvasStore';
import { useAppStore } from '../../state/appStore';
import { useWorkflowStore } from '../../state/currentWorkflowStore';
import { buildReportData, formatDateTime, formatDuration } from './reportDataBuilder';
import { WorkflowMapView } from './WorkflowMapView';
import { summarizeNodeParameters } from '../../types/NodeConfiguration';
import {
  NODE_TYPE_LABELS,
  type ReportData,
  type WorkflowSummary,
  type RunSummary,
  type WorkflowDefinition,
  type WorkflowMapPayload,
} from './types';

interface ReportGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type RightPanelMode = 'definition' | 'report' | 'map' | 'compare';

const RECENT_RUNS_DEFAULT_LIMIT = 3;

/* ── helpers ─────────────────────────────────────────── */

function isGeneratedWorkflowName(name: string | null | undefined): boolean {
  const value = (name || '').trim();
  return /^工作流\s+\d{4}[/-]\d{1,2}[/-]\d{1,2}\s+\d{1,2}:\d{2}:\d{2}$/.test(value);
}

function displayWorkflowName(name: string | null | undefined): string | null {
  const value = (name || '').trim();
  if (!value || isGeneratedWorkflowName(value)) return null;
  return value;
}

function WorkflowExpandArrow({ expanded }: { expanded: boolean }) {
  return (
    <svg className={`dropdown__arrow ${expanded ? 'is-rotated' : ''}`} viewBox="-10 -6 20 12" width="12" height="12" aria-hidden="true">
      <path d="M -8 -3 L 0 5 L 8 -3" fill="none" stroke="var(--text-secondary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type WorkflowNodeRecord = Record<string, unknown>;

function workflowNodesForCanvas(nodes: WorkflowNodeRecord[]) {
  return nodes.map((node, index) => {
    const config = {
      ...((node.config ?? node.data ?? node.parameters ?? {}) as Record<string, unknown>),
    };
    delete config.loop_id;

    return {
      id: String(node.id ?? `loaded_${index + 1}`),
      type: String(node.type ?? 'wait_delay'),
      config,
      ...(node.group && typeof node.group === 'object' ? { group: node.group } : {}),
    };
  });
}

/* ── component ───────────────────────────────────────── */

export const ReportGeneratorModal: React.FC<ReportGeneratorModalProps> = ({
  isOpen,
  onClose,
}) => {
  // ── state ──
  const canvasEditable = useExecutionStore(selectCanvasEditable);
  const summaryRequestId = useRef(0);
  const reportRef = useRef<HTMLDivElement>(null);
  const [isExporting, setIsExporting] = useState(false);
  const { setNodes, selectNode } = useCanvasStore();
  const { setDraftWorkflowName } = useWorkflowStore();

  // 左侧 workflow 列表
  const [workflowSummaries, setWorkflowSummaries] = useState<WorkflowSummary[]>([]);
  const [wfLoading, setWfLoading] = useState(false);
  const [wfError, setWfError] = useState<string | null>(null);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);

  // 展开的 workflow IDs
  const [expandedWorkflowIds, setExpandedWorkflowIds] = useState<Set<string>>(new Set());
  // 每个 workflow 的 runs
  const [runsByWorkflowId, setRunsByWorkflowId] = useState<Record<string, RunSummary[]>>({});
  const [runsLoading, setRunsLoading] = useState<Set<string>>(new Set());
  // 每个 workflow 的 total run count（用于"查看全部"）
  const [runTotalByWorkflowId, setRunTotalByWorkflowId] = useState<Record<string, number>>({});

  // 选中状态
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  const [compareIds, setCompareIds] = useState<string[]>([]);

  // 右侧面板
  const [rightMode, setRightMode] = useState<RightPanelMode>('definition');
  const [workflowDefinitionsById, setWorkflowDefinitionsById] = useState<Record<string, WorkflowDefinition>>({});
  const [defLoading, setDefLoading] = useState(false);
  const [defError, setDefError] = useState<string | null>(null);
  const [workflowMap, setWorkflowMap] = useState<WorkflowMapPayload | null>(null);
  const [mapLoading, setMapLoading] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapReloadKey, setMapReloadKey] = useState(0);
  const [favoriteUpdatingIds, setFavoriteUpdatingIds] = useState<Set<string>>(new Set());
  const [loadingWorkflowId, setLoadingWorkflowId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<{ id: string; value: string; saving: boolean } | null>(null);
  const [actionMessages, setActionMessages] = useState<Record<string, string>>({});
  const setWorkflowActionMessage = useCallback((id: string, message: string) => {
    setActionMessages(current => ({ ...current, [id]: message }));
  }, []);

  const [reportRecordsByRunId, setReportRecordsByRunId] = useState<Record<string, ExecutionReport>>({});
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const invalidateRecordCaches = useCallback(() => {
    setExpandedWorkflowIds(new Set());
    setRunsByWorkflowId({});
    setRunTotalByWorkflowId({});
    setWorkflowDefinitionsById({});
    setReportRecordsByRunId({});
    setCompareIds([]);
    setRenameDraft(null);
    setActionMessages({});
    setWorkflowMap(null);
    setSelectedWorkflowId(null);
    setSelectedRunId(null);
    setRightMode('definition');
  }, []);

  const workflowDefinition = selectedWorkflowId ? workflowDefinitionsById[selectedWorkflowId] || null : null;
  const reportRecord = selectedRunId ? reportRecordsByRunId[selectedRunId] || null : null;

  const reportData = useMemo<ReportData | null>(() => {
    if (!reportRecord) return null;
    return buildReportData(reportRecord);
  }, [reportRecord]);

  const visibleWorkflowSummaries = useMemo(() => {
    if (!showFavoritesOnly) return workflowSummaries;
    return workflowSummaries.filter((workflow) => workflow.isFavorite);
  }, [showFavoritesOnly, workflowSummaries]);

  // ── 加载 workflow 列表 ──
  const loadWorkflowSummaries = useCallback(async () => {
    const requestId = ++summaryRequestId.current;
    setWfLoading(true);
    setWfError(null);
    try {
      const resp = await runtimeClient.workflows.summaries<{
        items: WorkflowSummary[];
        total: number;
      }>();
      if (requestId !== summaryRequestId.current) return;
      setWorkflowSummaries(resp.items || []);

    } catch (err) {
      if (requestId === summaryRequestId.current) setWfError(err instanceof Error ? err.message : '加载工作流列表失败');
    } finally {
      if (requestId === summaryRequestId.current) setWfLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    invalidateRecordCaches();
    void loadWorkflowSummaries();
    return () => { summaryRequestId.current += 1; };
  }, [isOpen, loadWorkflowSummaries, invalidateRecordCaches]);

  useEffect(() => {
    if (!isOpen) return;
    const nextId = visibleWorkflowSummaries.some((workflow) => workflow.id === selectedWorkflowId)
      ? selectedWorkflowId : visibleWorkflowSummaries[0]?.id ?? null;
    if (selectedWorkflowId !== nextId) {
      setSelectedWorkflowId(nextId);
      setSelectedRunId(null);
      setRightMode(mode => mode === 'compare' ? mode : 'definition');
    }
  }, [isOpen, selectedWorkflowId, visibleWorkflowSummaries]);

  // ── 加载 workflow definition ──
  useEffect(() => {
    if (!isOpen || !selectedWorkflowId || selectedRunId || rightMode !== 'definition') {
      return;
    }
    if (workflowDefinitionsById[selectedWorkflowId]) return;

    let cancelled = false;
    setDefLoading(true);
    setDefError(null);

    runtimeClient.workflows
      .definition<WorkflowDefinition>(selectedWorkflowId)
      .then((data) => {
        if (!cancelled) {
          setWorkflowDefinitionsById((current) => ({ ...current, [selectedWorkflowId]: data }));
        }
      })
      .catch((err: { message?: string }) => {
        if (!cancelled) setDefError(err?.message || '加载工作流定义失败');
      })
      .finally(() => {
        if (!cancelled) setDefLoading(false);
      });

    return () => { cancelled = true; };
  }, [isOpen, selectedWorkflowId, selectedRunId, rightMode, workflowDefinitionsById]);

  // ── 加载 workflow map ──
  useEffect(() => {
    if (!isOpen || rightMode !== 'map') {
      return;
    }

    let cancelled = false;
    setMapLoading(true);
    setMapError(null);

    runtimeClient.workflows
      .map<WorkflowMapPayload>({ limit: 200, min_score: 0.5, edge_limit_per_node: 8 })
      .then((payload) => {
        if (!cancelled) setWorkflowMap(payload);
      })
      .catch((err: { message?: string }) => {
        if (!cancelled) setMapError(err?.message || '加载实验地图失败');
      })
      .finally(() => {
        if (!cancelled) setMapLoading(false);
      });

    return () => { cancelled = true; };
  }, [isOpen, rightMode, mapReloadKey]);

  // ── 加载 report ──
  useEffect(() => {
    if (!isOpen || !selectedRunId) {
      setReportError(null);
      return;
    }
    if (reportRecordsByRunId[selectedRunId]) return;

    let cancelled = false;
    setReportLoading(true);
    setReportError(null);

    runtimeClient.executions
      .getReport<ExecutionReport>(selectedRunId)
      .then((data) => {
        if (!cancelled) {
          setReportRecordsByRunId((current) => ({ ...current, [selectedRunId]: data }));
        }
      })
      .catch((err: { message?: string }) => {
        if (!cancelled) setReportError(err?.message || '加载报告数据失败');
      })
      .finally(() => {
        if (!cancelled) setReportLoading(false);
      });

    return () => { cancelled = true; };
  }, [isOpen, selectedRunId, reportRecordsByRunId]);

  // ── 展开/收起 workflow ──
  const toggleExpand = useCallback(async (wfId: string) => {
    setExpandedWorkflowIds((prev) => {
      const next = new Set(prev);
      if (next.has(wfId)) {
        next.delete(wfId);
        return next;
      }
      next.add(wfId);

      // 首次展开时加载最近执行
      if (!runsByWorkflowId[wfId]) {
        setRunsLoading((l) => new Set(l).add(wfId));
        runtimeClient.workflows
          .executions<{ items: RunSummary[]; total: number; hasMore: boolean }>(wfId, {
            limit: RECENT_RUNS_DEFAULT_LIMIT,
          })
          .then((resp) => {
            setRunsByWorkflowId((r) => ({ ...r, [wfId]: resp.items || [] }));
            setRunTotalByWorkflowId((t) => ({ ...t, [wfId]: resp.total }));
          })
          .catch(() => {
            setRunsByWorkflowId((r) => ({ ...r, [wfId]: [] }));
          })
          .finally(() => {
            setRunsLoading((l) => {
              const next = new Set(l);
              next.delete(wfId);
              return next;
            });
          });
      }
      return next;
    });
  }, [runsByWorkflowId]);

  // ── 加载更多 runs ──
  const loadMoreRuns = useCallback(async (wfId: string) => {
    const current = runsByWorkflowId[wfId] || [];
    setRunsLoading((l) => new Set(l).add(wfId));
    try {
      const resp = await runtimeClient.workflows.executions<{ items: RunSummary[]; total: number; hasMore: boolean }>(
        wfId,
        { limit: 10, offset: current.length },
      );
      setRunsByWorkflowId((r) => {
        const existing = r[wfId] || [];
        const existingIds = new Set(existing.map((run) => run.id));
        const appended = (resp.items || []).filter((run) => !existingIds.has(run.id));
        return { ...r, [wfId]: [...existing, ...appended] };
      });
      setRunTotalByWorkflowId((t) => ({ ...t, [wfId]: resp.total }));
    } catch {
      // ignore
    } finally {
      setRunsLoading((l) => {
        const next = new Set(l);
        next.delete(wfId);
        return next;
      });
    }
  }, [runsByWorkflowId]);

  // ── 点击 workflow 主项 ──
  const handleSelectWorkflow = useCallback((wfId: string) => {
    setSelectedWorkflowId(wfId);
    setSelectedRunId(null);
    setRightMode('definition');
  }, []);

  const handleOpenMap = useCallback(() => {
    setSelectedRunId(null);
    setRightMode('map');
  }, []);

  const handleReloadMap = useCallback(() => {
    setSelectedRunId(null);
    setRightMode('map');
    setMapReloadKey((value) => value + 1);
  }, []);

  // ── 点击 run ──
  const handleSelectRun = useCallback((wfId: string, runId: string) => {
    setSelectedWorkflowId(wfId);
    setSelectedRunId(runId);
    setRightMode('report');
  }, []);

  const handleBackToDefinition = useCallback(() => {
    setSelectedRunId(null);
    setRightMode('definition');
  }, []);

  const updateWorkflowFavoriteState = useCallback((wfId: string, isFavorite: boolean) => {
    setWorkflowSummaries((items) => items.map((item) => (
      item.id === wfId ? { ...item, isFavorite } : item
    )));
    setWorkflowDefinitionsById((items) => {
      const current = items[wfId];
      return current ? { ...items, [wfId]: { ...current, isFavorite } } : items;
    });
    setWorkflowMap((current) => current ? {
      ...current,
      nodes: current.nodes.map((node) => (
        node.id === wfId ? { ...node, isFavorite } : node
      )),
    } : current);
  }, []);

  const updateWorkflowNameState = useCallback((wfId: string, name: string, updatedAt?: string) => {
    setWorkflowSummaries((items) => items.map((item) => (
      item.id === wfId ? { ...item, name, updatedAt: updatedAt || item.updatedAt } : item
    )));
    setWorkflowDefinitionsById((items) => {
      const current = items[wfId];
      return current ? { ...items, [wfId]: { ...current, name, updatedAt: updatedAt || current.updatedAt } } : items;
    });
    setWorkflowMap((current) => current ? {
      ...current,
      nodes: current.nodes.map((node) => (
        node.id === wfId ? { ...node, name, updatedAt: updatedAt || node.updatedAt } : node
      )),
    } : current);
  }, []);

  const beginRenameWorkflow = useCallback((wf: WorkflowDefinition) => {
    setRenameDraft({ id: wf.id, value: displayWorkflowName(wf.name) || wf.name || '', saving: false });
    setWorkflowActionMessage(wf.id, '');
  }, [setWorkflowActionMessage]);

  const saveWorkflowName = useCallback(async () => {
    if (!renameDraft || renameDraft.saving) return;
    const { id, value } = renameDraft;
    const nextName = value.trim();
    if (!nextName) {
      setWorkflowActionMessage(id, '工作流名称不能为空');
      return;
    }

    const pending = { ...renameDraft, saving: true };
    setRenameDraft(pending);
    setWorkflowActionMessage(id, '');
    try {
      const response = await runtimeClient.workflows.updateName(id, nextName);
      updateWorkflowNameState(response.id, response.name, response.updatedAt);
      setRenameDraft(current => current === pending ? null : current);
      setWorkflowActionMessage(id, '名称已更新');
    } catch (err) {
      console.error('更新工作流名称失败:', err);
      setRenameDraft(current => current === pending ? renameDraft : current);
      setWorkflowActionMessage(id, err instanceof Error ? err.message : '名称更新失败');
    }
  }, [renameDraft, setWorkflowActionMessage, updateWorkflowNameState]);

  const handleToggleFavorite = useCallback(async (wfId: string) => {
    if (favoriteUpdatingIds.has(wfId)) return;
    setFavoriteUpdatingIds((current) => new Set(current).add(wfId));
    setWorkflowActionMessage(wfId, '');
    try {
      const response = await runtimeClient.workflows.toggleFavorite<{ id: string; isFavorite: boolean }>(wfId);
      updateWorkflowFavoriteState(wfId, Boolean(response.isFavorite));
    } catch (err) {
      console.error('切换收藏状态失败:', err);
      setWorkflowActionMessage(wfId, '收藏状态更新失败');
    } finally {
      setFavoriteUpdatingIds((current) => {
        const next = new Set(current);
        next.delete(wfId);
        return next;
      });
    }
  }, [favoriteUpdatingIds, setWorkflowActionMessage, updateWorkflowFavoriteState]);

  const handleLoadWorkflowToCanvas = useCallback(async (wfId: string) => {
    if (!selectCanvasEditable(useExecutionStore.getState())) { setWorkflowActionMessage(wfId, '运行中不能替换画布'); return; }
    setLoadingWorkflowId(wfId);
    setWorkflowActionMessage(wfId, '');
    try {
      const workflowData = await runtimeClient.workflows.get<WorkflowDefinition>(wfId);
      if (!selectCanvasEditable(useExecutionStore.getState())) throw new Error('实验已启动，不能替换画布');
      const sourceNodes = workflowData.nodes || [];
      const canvasNodes = workflowNodesForCanvas(sourceNodes) as import('@zahnerflow/types').WorkflowNode[];
      setNodes(canvasNodes);
      selectNode(null);
      setDraftWorkflowName(displayWorkflowName(workflowData.name));
      setWorkflowActionMessage(wfId, '已加载到画布');
      onClose();
    } catch (err) {
      console.error('加载历史工作流失败:', err);
      setWorkflowActionMessage(wfId, err instanceof Error ? err.message : '加载到画布失败');
    } finally {
      setLoadingWorkflowId(null);
    }
  }, [onClose, selectNode, setDraftWorkflowName, setNodes, setWorkflowActionMessage]);

  // ── 导出 ──
  const handleExportPdf = async () => {
    if (!reportRef.current || !reportData) return;
    setIsExporting(true);
    try {
      const { exportToPdf } = await import('./pdfExporter');
      await exportToPdf(reportData, reportRef.current);
    } catch (err) {
      console.error('PDF 导出失败:', err);
      useAppStore.getState().addNotification({ type: 'error', title: '导出失败', message: 'PDF 导出失败，请重试' });
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportHtml = async () => {
    if (!reportData) return;
    setIsExporting(true);
    try {
      const { exportToHtml } = await import('./pdfExporter');
      exportToHtml(reportData, reportRef.current || undefined);
    } catch (err) {
      console.error('HTML 导出失败:', err);
      useAppStore.getState().addNotification({ type: 'error', title: '导出失败', message: 'HTML 导出失败，请重试' });
    } finally {
      setIsExporting(false);
    }
  };

  const renderMapPanel = () => {
    if (mapLoading) {
      return <div className="report-modal__feedback"><span className="spinner" /><span>加载实验地图中...</span></div>;
    }
    if (mapError) {
      return (
        <div className="report-modal__feedback report-modal__feedback--error">
          <span>{mapError}</span>
          <button type="button" className="btn btn--sm btn--secondary" onClick={handleReloadMap}>重试</button>
        </div>
      );
    }
    return (
      <div className="report__preview report__preview--map">
        <div className="report__cover">
          <div className="report__title-row">
            <h1 className="report__title">实验地图</h1>
            <div className="report__definition-actions">
              <button
                type="button"
                className="btn btn--sm btn--secondary"
                onClick={() => selectedWorkflowId && handleSelectWorkflow(selectedWorkflowId)}
                disabled={!selectedWorkflowId}
              >
                查看选中定义
              </button>
            </div>
          </div>
        </div>
        <section className="report__section report__section--map">
          <div className="report__map-summary">
            <span><strong>{workflowMap?.nodes.length || 0}</strong>工作流</span>
            <span><strong>{workflowMap?.edges.length || 0}</strong>相似关系</span>
            <span>点击节点查看定义</span>
          </div>
          <WorkflowMapView
            data={workflowMap}
            selectedWorkflowId={selectedWorkflowId}
            onSelectWorkflow={handleSelectWorkflow}
          />
        </section>
      </div>
    );
  };

  // ── 右侧：workflow definition 面板 ──
  const renderDefinitionPanel = () => {
    if (selectedWorkflowId && defLoading && !workflowDefinition) {
      return <div className="report-modal__feedback"><span className="spinner" /><span>加载工作流定义中...</span></div>;
    }
    if (selectedWorkflowId && defError && !workflowDefinition) {
      return <div className="report-modal__feedback report-modal__feedback--error">{defError}</div>;
    }
    if (!workflowDefinition) {
      return <div className="report-modal__feedback">选择左侧工作流查看详情</div>;
    }

    const wf = workflowDefinition;
    const visibleName = displayWorkflowName(wf.name);
    const isFavoriteUpdating = favoriteUpdatingIds.has(wf.id);
    const isLoadingWorkflow = loadingWorkflowId === wf.id;
    const isRenaming = renameDraft?.id === wf.id;
    const workflowActionMessage = actionMessages[wf.id];
    const systemSummary = buildWorkflowSystemSummary(wf.nodes || []);

    return (
      <div className="report__preview report__preview--definition">
        <div className="report__cover">
          <div className="report__title-row">
            {isRenaming ? (
              <div className="report__rename">
                <input
                  className="input report__rename-input"
                  value={renameDraft.value}
                  disabled={renameDraft.saving}
                  onChange={(e) => setRenameDraft({ ...renameDraft, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void saveWorkflowName();
                    if (e.key === 'Escape') setRenameDraft(null);
                  }}
                  autoFocus
                  maxLength={80}
                  aria-label="工作流名称"
                />
              </div>
            ) : (
              <h1 className="report__title">{visibleName || '工作流定义'}</h1>
            )}
            <div className="report__definition-actions">
              {isRenaming ? (
                <>
                  <button
                    type="button"
                    className="btn btn--sm btn--primary"
                    onClick={() => void saveWorkflowName()}
                    disabled={renameDraft.saving}
                  >
                    保存
                  </button>
                  <button
                    type="button"
                    className="btn btn--sm btn--secondary"
                    onClick={() => setRenameDraft(null)}
                    disabled={renameDraft.saving}
                  >
                    取消
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn--sm btn--secondary"
                  onClick={() => beginRenameWorkflow(wf)}
                >
                  重命名
                </button>
              )}
              <button
                type="button"
                className={`btn btn--sm btn--secondary report__favorite-btn ${wf.isFavorite ? 'is-favorited' : ''}`}
                onClick={() => void handleToggleFavorite(wf.id)}
                disabled={isFavoriteUpdating}
              >
                {wf.isFavorite ? '已收藏' : '收藏'}
              </button>
              <button
                type="button"
                className="btn btn--sm btn--primary is-prominent"
                data-tutorial-anchor="load-workflow" onClick={() => void handleLoadWorkflowToCanvas(wf.id)}
                disabled={isLoadingWorkflow || !canvasEditable}
              >
                {isLoadingWorkflow ? '加载中...' : '加载到画布'}
              </button>
            </div>
          </div>
          {workflowActionMessage && <div className="report__action-message">{workflowActionMessage}</div>}
        </div>

        <section className="report__section">
          <h2 className="report__section-title">系统摘要</h2>
          <div className="report__system-summary">
            {systemSummary.length > 0 ? systemSummary.map((item) => (
              <span key={item}>{item}</span>
            )) : <span>暂无可提取摘要</span>}
          </div>
        </section>

        <section className="report__section">
          <h2 className="report__section-title">节点流程</h2>
          <div className="report__table-scroll">
            <table className="report__nodes-table report__nodes-table--definition">
              <thead>
                <tr>
                  <th>#</th>
                  <th>节点类型</th>
                  <th>关键参数</th>
                </tr>
              </thead>
              <tbody>
                {(wf.nodes || []).map((node, idx) => {
                  const type = String(node.type ?? 'unknown');
                  const indentLevel = Number(node.indentLevel ?? node.depth ?? 0);
                  return (
                    <tr key={String(node.id ?? idx)} className={`indent-level-${indentLevel}`}>
                      <td>{idx + 1}</td>
                      <td>{NODE_TYPE_LABELS[type] ?? type}</td>
                      <td className="report__node-params">{summarizeNodeParameters(type, node)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="report__section">
          <h2 className="report__section-title">执行统计</h2>
          <div className="report__stats-strip">
            <span><strong>{wf.executionCount}</strong>总执行</span>
            <span><strong>{wf.successCount}</strong>成功</span>
            <span><strong>{wf.failedCount}</strong>失败</span>
            <span><strong>{wf.cancelledCount}</strong>取消</span>
          </div>
        </section>

      </div>
    );
  };

  const toggleComparison = (runId: string) => {
    const ids = compareIds.includes(runId) ? compareIds.filter(id => id !== runId) : [...compareIds, runId];
    setCompareIds(ids);
    setSelectedRunId(null);
    setRightMode(ids.length ? 'compare' : 'definition');
  };

  // ── 右侧：report 面板 ──
  const renderReportPanel = () => {
    if (reportLoading && !reportData) {
      return <div className="report-modal__feedback"><span className="spinner" /><span>加载报告数据中...</span></div>;
    }
    if (reportError && !reportData) {
      return <div className="report-modal__feedback report-modal__feedback--error">{reportError}</div>;
    }
    if (!reportData) {
      return <div className="report-modal__feedback">选择左侧执行记录后预览报告</div>;
    }

    return <ReportPreview ref={reportRef} reportData={reportData} />;
  };

  // ── 左侧 sidebar ──
  const renderSidebar = () => (
    <>
      {wfError && (
        <div className="report-history__error">
          <span>{wfError}</span>
          <button className="btn btn--xs btn--warning btn--rounded" onClick={() => void loadWorkflowSummaries()} disabled={wfLoading}>
            重试
          </button>
        </div>
      )}

      <div className="report-history__list">
        {wfLoading && workflowSummaries.length === 0 ? (
          <div className="report-history__feedback"><span className="spinner" /><span>加载工作流列表中...</span></div>
        ) : visibleWorkflowSummaries.length === 0 ? (
          <div className="report-history__feedback">{showFavoritesOnly ? '暂无收藏工作流' : '暂无工作流'}</div>
        ) : (
          visibleWorkflowSummaries.map((wf) => {
            const isExpanded = expandedWorkflowIds.has(wf.id);
            const isSelected = selectedWorkflowId === wf.id && !selectedRunId;
            const runs = runsByWorkflowId[wf.id] || [];
            const runsLoadingThis = runsLoading.has(wf.id);
            const runTotal = runTotalByWorkflowId[wf.id] || 0;
            const visibleName = displayWorkflowName(wf.name);
            const isFavoriteUpdating = favoriteUpdatingIds.has(wf.id);

            return (
              <div key={wf.id} className="report-history__wf-group">
                {/* workflow 主项 */}
                <SplitPaneModalItem
                  selected={isSelected}
                  className="report-history__item report-history__wf-item"
                  onClick={() => rightMode === 'compare' ? void toggleExpand(wf.id) : handleSelectWorkflow(wf.id)}
                >
                  <span className="report-history__wf-content">
                    <span className="report-history__item-header">
                      {visibleName && <span className="report-history__item-title">{visibleName}</span>}
                      <span className="report__short-id">{wf.shortId}</span>
                    </span>
                    <span className="report-history__item-subtitle">
                      <span>{wf.nodeCount} 节点</span>
                      <span>{wf.loopCount} 循环</span>
                      <span>{wf.executionCount} 次执行</span>
                    </span>
                  </span>
                  <span className="report-history__wf-actions">
                    <span
                      className={`report-history__item-fav ${wf.isFavorite ? 'is-favorited' : ''}`}
                      onClick={(e) => { e.stopPropagation(); void handleToggleFavorite(wf.id); }}
                      aria-disabled={isFavoriteUpdating}
                      title={wf.isFavorite ? '取消收藏' : '收藏'}
                    >
                      ✦
                    </span>
                    <span className="report-history__item-expand" onClick={(e) => { e.stopPropagation(); void toggleExpand(wf.id); }}>
                      <WorkflowExpandArrow expanded={isExpanded} />
                    </span>
                  </span>
                </SplitPaneModalItem>

                {/* 展开后的 runs */}
                {isExpanded && (
                  <div className="report-history__runs">
                    {runsLoadingThis && runs.length === 0 && (
                      <div className="report-history__run-loading">加载中...</div>
                    )}
                    {runs.map((run) => {
                      const isRunSelected = selectedRunId === run.id;
                      return (
                        <div key={run.id} className="report-history__run-row">
                          <label className="report-history__compare-check" title="加入曲线对比">
                            <input type="checkbox" checked={compareIds.includes(run.id)}
                              aria-label={`对比 ${run.individualName || '实验'} ${formatDateTime(run.startedAt)}`}
                              onChange={() => toggleComparison(run.id)} />
                          </label>
                          <SplitPaneModalItem
                            selected={isRunSelected}
                            className="report-history__item report-history__run-item"
                            onClick={() => handleSelectRun(wf.id, run.id)}
                          >
                            <span className="report-history__run-line">
                              {run.individualName && <strong>{run.individualName}</strong>}
                              <span>{formatDateTime(run.startedAt)}</span>
                              {run.durationMs != null && <span>{formatDuration(run.durationMs / 1000)}</span>}
                              <span className={`report__status ${statusClass(run.status)}`}>
                                <StatusLabel status={run.status} />
                              </span>
                            </span>
                          </SplitPaneModalItem>
                        </div>
                      );
                    })}
                    {runTotal > RECENT_RUNS_DEFAULT_LIMIT && runs.length < runTotal && (
                      <button
                        className="btn btn--xs btn--secondary report-history__load-more"
                        onClick={() => void loadMoreRuns(wf.id)}
                        disabled={runsLoadingThis}
                      >
                        {runsLoadingThis ? '加载中...' : `查看全部 (${runTotal})`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </>
  );

  // ── 主渲染 ──
  return (
    <SplitPaneModal open={isOpen} onClose={onClose} id="report-modal-overlay"
      className="report-modal" title="实验记录" sidebarLabel="实验记录列表"
      titleTools={<>
              <button
                type="button"
                className={`btn btn--xs btn--secondary report-modal__filter-btn ${showFavoritesOnly ? 'is-active' : ''}`}
                onClick={() => setShowFavoritesOnly((value) => !value)}
              >
                {showFavoritesOnly ? '全部' : '收藏'}
              </button>
              <button
                type="button"
                className={`btn btn--xs btn--secondary report-modal__filter-btn ${rightMode === 'map' ? 'is-active' : ''}`}
                onClick={rightMode === 'map' ? handleBackToDefinition : handleOpenMap}
              >
                {rightMode === 'map' ? '列表' : '地图'}
              </button>
              <button type="button" className="btn btn--xs btn--secondary report-modal__filter-btn"
                aria-pressed={rightMode === 'compare'} onClick={() => {
                  if (rightMode === 'compare') { handleBackToDefinition(); return; }
                  if (selectedWorkflowId && !expandedWorkflowIds.has(selectedWorkflowId)) void toggleExpand(selectedWorkflowId);
                  setSelectedRunId(null);
                  setRightMode('compare');
                }}>
                {rightMode === 'compare' ? '退出对比' : '曲线对比'}{compareIds.length > 0 && `（${compareIds.length}）`}
              </button>
      </>}
      actions={<>
              {rightMode === 'map' && selectedWorkflowId && (
                <button className="btn btn--sm btn--secondary" onClick={handleBackToDefinition}>
                  返回工作流定义
                </button>
              )}
              {rightMode === 'report' && (
                <>
                  <button className="btn btn--sm btn--secondary" data-tutorial-anchor="report-definition" onClick={handleBackToDefinition}>
                    ← 返回工作流定义
                  </button>
                  <button className="btn btn--sm btn--secondary" data-tutorial-anchor="export-html" onClick={handleExportHtml} disabled={isExporting || !reportData}>
                    导出 HTML
                  </button>
                  <button className="btn btn--sm btn--primary is-prominent" onClick={handleExportPdf} disabled={isExporting || !reportData}>
                    {isExporting ? '导出中...' : '导出 PDF'}
                  </button>
                </>
              )}

              {selectedRunId && <DiagnosticExportButton key={selectedRunId} executionId={selectedRunId} />}
      </>}
      sidebar={renderSidebar()}
    >
      {isOpen && rightMode === 'compare' ? <ReportComparison ids={compareIds} cached={reportRecordsByRunId}
        clear={() => { setCompareIds([]); setRightMode('definition'); }} /> : rightMode === 'definition' ? renderDefinitionPanel() : rightMode === 'map' ? renderMapPanel() : renderReportPanel()}
    </SplitPaneModal>
  );
};

function buildWorkflowSystemSummary(nodes: Array<Record<string, unknown>>): string[] {
  const temperatures: string[] = [];
  const gases: string[] = [];
  const measurements: string[] = [];
  let waitSeconds = 0;
  let loopCount = 0;

  nodes.forEach((node) => {
    const type = String(node.type ?? '');
    const data = (node.data ?? node.parameters ?? node.config ?? {}) as Record<string, unknown>;

    if (type === 'change_temperature') {
      const temp = pickFirstValue(data, ['targetTemperature', 'temperature']);
      if (temp != null) temperatures.push(`${temp}℃`);
    } else if (type === 'change_gas_flow') {
      const gas = pickFirstValue(data, ['gasType', 'gas', 'name']);
      const flow = pickFirstValue(data, ['flowSccm', 'sccm', 'flow']);
      if (gas != null || flow != null) gases.push([flow != null ? `${flow} sccm` : null, gas].filter(Boolean).join(' '));
    } else if (type === 'wait_delay') {
      const duration = Number(pickFirstValue(data, ['duration', 'seconds']));
      if (Number.isFinite(duration)) waitSeconds += duration;
    } else if (type === 'loop_start') {
      loopCount += 1;
    } else if (type === 'ocp_measurement') {
      measurements.push('OCP');
    } else if (type === 'eis_potentiostatic') {
      measurements.push(`EIS ${formatFrequencyRange(data)}`.trim());
    } else if (type === 'eis_galvanostatic') {
      measurements.push(`GEIS ${formatFrequencyRange(data)}`.trim());
    } else if (type === 'chronoamperometry') {
      measurements.push('CA');
    } else if (type === 'chronopotentiometry') {
      measurements.push('CP');
    } else if (type === 'voltage_ramp') {
      measurements.push('LSV');
    } else if (type === 'current_ramp') {
      measurements.push('GSV');
    }
  });

  const summary = [
    unique(temperatures).slice(0, 3).join(' / '),
    unique(gases).slice(0, 4).join(' / '),
    unique(measurements).slice(0, 8).join(' -> '),
    waitSeconds > 0 ? `等待 ${formatCompactDuration(waitSeconds)}` : '',
    loopCount > 0 ? `${loopCount} 个循环` : '',
    `${nodes.length} 个节点`,
  ].filter(Boolean);

  return summary;
}

function pickFirstValue(data: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (data[key] != null && data[key] !== '') return data[key];
  }
  return undefined;
}

function unique(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean)));
}

function formatFrequencyRange(data: Record<string, unknown>): string {
  const high = pickFirstValue(data, ['eisUpperFrequency', 'startFrequency', 'upperFrequency']);
  const low = pickFirstValue(data, ['eisLowerFrequency', 'endFrequency', 'lowerFrequency']);
  if (high == null && low == null) return '';
  if (high != null && low != null) return `${formatFrequency(high)}-${formatFrequency(low)}`;
  return formatFrequency(high ?? low);
}

function formatFrequency(value: unknown): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return String(value);
  if (numeric >= 1000) return `${Number((numeric / 1000).toFixed(3))} kHz`;
  return `${numeric} Hz`;
}

function formatCompactDuration(seconds: number): string {
  if (seconds >= 3600) return `${Number((seconds / 3600).toFixed(2))} h`;
  if (seconds >= 60) return `${Number((seconds / 60).toFixed(1))} min`;
  return `${seconds} s`;
}

export default ReportGeneratorModal;
