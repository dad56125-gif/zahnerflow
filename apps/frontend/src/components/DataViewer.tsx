import React, { useState, useEffect } from 'react';
import { useCanvasStore } from '../state/canvasStore';
import { useExecutionSnapshot } from '../state/executionStateBridge';
import { useMeasurementStream } from '../hooks/useMeasurementStream';
import { useEisData, EisDataPoint } from '../hooks/useEisData';
import type { RawStreamData } from '@zahnerflow/types';
import { DataTable, TableColumn } from './shared/DataTable';
import { getNodeChartKind } from '../types/NodeConfiguration';

interface DataViewerProps {
  isVisible?: boolean;
  selectedNode: DataViewerNode | null;
}

interface DataViewerNode {
  id: string;
  type: string;
  name?: string;
  status?: string;
  config?: Record<string, unknown>;
  data?: {
    results?: unknown;
    updatedAt?: string;
  };
}

export const DataViewer: React.FC<DataViewerProps> = ({ isVisible = true, selectedNode }) => {
  const [tableData, setTableData] = useState<RawStreamData[]>([]);

  const { nodes } = useCanvasStore();
  const systemState = useExecutionSnapshot();

  // 获取节点索引和执行ID
  const nodeIndex = selectedNode ? nodes.findIndex(n => n.id === selectedNode.id) : -1;
  const activeExecutionId = systemState?.executionId || null;

  const chartKind = selectedNode ? getNodeChartKind(selectedNode.type) : undefined;
  const isMeasurementNode = Boolean(chartKind);
  const isEisNode = chartKind === 'eis';
  const isIvtNode = chartKind === 'ivt';

  // IVT 流式数据 Hook（仅 IVT 节点启用）
  const { getFullHistory, consumeBuffer } = useMeasurementStream({
    nodeIndex: nodeIndex >= 0 && isIvtNode ? nodeIndex : -1,
    activeExecutionId
  });

  // EIS 数据 Hook（仅 EIS 节点启用）
  const { eisData } = useEisData({
    nodeIndex: nodeIndex >= 0 && isEisNode ? nodeIndex : -1,
    activeExecutionId,
  });

  // IVT: 初始化历史数据 & 监听新一轮执行
  useEffect(() => {
    if (isIvtNode && nodeIndex >= 0) {
      const history = getFullHistory();
      setTableData(history);
    } else {
      setTableData([]);
    }
  }, [activeExecutionId, getFullHistory, isIvtNode, nodeIndex]);

  // IVT: 实时更新数据
  useEffect(() => {
    if (!isIvtNode) return;

    const interval = setInterval(() => {
      const chunk = consumeBuffer();
      if (chunk.length > 0) {
        setTableData(prev => [...prev, ...chunk]);
      }
    }, 100);

    return () => clearInterval(interval);
  }, [consumeBuffer, isIvtNode]);

  // 格式化数值（科学数据通用）
  const formatSci = (val: number) => {
    if (val === 0) return '0';
    if (Math.abs(val) < 0.001 || Math.abs(val) > 1000) return val.toExponential(4);
    return val.toFixed(4);
  };

  // IVT 列定义
  const ivtColumns: TableColumn<RawStreamData>[] = [
    { key: 't', title: '时间 (s)', format: (v: number) => v.toFixed(4) },
    { key: 'v', title: '电压 (V)', format: formatSci },
    { key: 'i', title: '电流 (A)', format: formatSci },
  ];

  // EIS 列定义
  const eisColumns: TableColumn<EisDataPoint>[] = [
    { key: 'frequency', title: '频率 (Hz)', format: (v: number) => v.toExponential(3) },
    { key: 'zReal', title: "Z' (Ω)", format: formatSci },
    { key: 'zImag', title: "-Z'' (Ω)", format: (v: number) => formatSci(-v) },
  ];

  // 渲染 IVT 表格
  const renderIvtTable = () => (
    <div className="table-viewer-container" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div className="data-viewer__summary">
        <div><strong>数据点数:</strong> {tableData.length}</div>
        <div><strong>最新时间:</strong> {tableData.length > 0 ? tableData[tableData.length - 1].t.toFixed(2) + 's' : '-'}</div>
      </div>
      <div className="table-scroll-area glass-inset" style={{ flex: 1, overflow: 'auto' }}>
        <DataTable
          columns={ivtColumns}
          data={[...tableData].reverse()}
          rowKey={(_row, idx) => String(tableData.length - 1 - idx)}
          size="small"
          emptyText="暂无测量数据"
        />
      </div>
    </div>
  );

  // 渲染 EIS 表格
  const renderEisTable = () => (
    <div className="table-viewer-container" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div className="data-viewer__summary">
        <div><strong>数据点数:</strong> {eisData?.pointCount ?? 0}</div>
        <div><strong>频率范围:</strong> {eisData?.points[eisData.points.length - 1]?.frequency.toExponential(2)} - {eisData?.points[0]?.frequency.toExponential(2)} Hz</div>
      </div>
      <div className="table-scroll-area glass-inset" style={{ flex: 1, overflow: 'auto' }}>
        <DataTable
          columns={eisColumns}
          data={eisData?.points ?? []}
          size="small"
          emptyText="暂无 EIS 数据"
        />
      </div>
    </div>
  );

  if (!isVisible && !selectedNode) return null;

  // 如果不是测量节点，显示占位提示
  if (!isMeasurementNode) {
    return (
      <div className="data-viewer" style={{ padding: 'var(--size-md)' }}>
        <div className="data-viewer__placeholder">
          <div>该节点不支持数据表格</div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="data-viewer"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        padding: 'var(--size-md)',
        gap: 'var(--size-md)',
        overflow: 'hidden'
      }}
    >
      {/* 内容区域 - 根据节点类型显示不同的表格 */}
      <div className="data-content-area" style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {isEisNode ? renderEisTable() : renderIvtTable()}
      </div>
    </div>
  );
};
