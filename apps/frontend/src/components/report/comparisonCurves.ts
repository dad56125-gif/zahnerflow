import type { ExecutionReport, ReportMeasurementCurve } from '@zahnerflow/types';
import type { ReportChartImage } from './reportCharts';

type Point = [number, number];

interface Curve {
  key: string;
  kind: '阻抗谱' | '极化曲线';
  run: ExecutionReport['executionMetadata'];
  sample: string;
  label: string;
  step: number;
  nodeType: string;
  condition: string;
  area: number | null;
  xUnit: string;
  yUnit: string;
  points: Point[];
  runIndex: number;
}

// 恒流斜坡的报告以两条时间序列存储；只连接同时采集的电位、电流对。
function polarizationPoints(curve: ReportMeasurementCurve): number[][] {
  if (curve.nodeType === 'voltage_ramp') return curve.series.find(s => s.name === 'LSV')?.points ?? [];
  const voltage = curve.series.find(s => s.yLabel === '电压 (V)')?.points ?? [];
  const current = curve.series.find(s => s.yLabel === '电流 (A)')?.points ?? [];
  if (voltage.length !== current.length || voltage.some(([t], i) => t !== current[i][0])) return [];
  return voltage.map(([, v], i) => [v, current[i][1]]);
}

export function comparisonCurves(reports: ExecutionReport[], ids: string[]) {
  const curves: Curve[] = [];
  const notices: string[] = [];
  reports.forEach(report => {
    const run = report.executionMetadata;
    const runIndex = ids.indexOf(run.executionId);
    const value = report.pathConfig.electrodeAreaCm2;
    const area = typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
    const sample = run.individualName || report.pathConfig.individualName || '未命名样品';
    const label = `${runIndex + 1}. ${sample}`;
    const nodes: Array<{ id?: string; group?: { label?: string } }> = report.workflowSnapshot.nodes ?? [];
    const conditions = new Map(nodes.map(node => [node.id, node.group?.label || '']));
    const measurements = (report.measurementCurves || []).filter(c =>
      c.nodeType.startsWith('eis_') || c.nodeType === 'voltage_ramp' || c.nodeType === 'current_ramp');
    if (!measurements.length) notices.push(`${label}：没有 EIS 或极化曲线`);
    for (const curve of measurements) {
      const eis = curve.nodeType.startsWith('eis_');
      const step = curve.unrolledIndex + 1;
      const raw = eis ? curve.series.find(s => s.equalScale)?.points ?? [] : polarizationPoints(curve);
      if (curve.error || !raw.length) {
        notices.push(`${label} · 工步 ${step}：${curve.error || '没有可对齐的测量点'}`);
        continue;
      }
      const kind = eis ? '阻抗谱' : '极化曲线';
      const xUnit = eis ? (area ? 'Ω·cm²' : 'Ω') : (area ? 'A/cm²' : 'A');
      const points: Point[] = raw.map(([a, b]) => eis ? [a * (area ?? 1), b * (area ?? 1)] : [b / (area ?? 1), a]);
      const condition = conditions.get(curve.nodeId) || '';
      curves.push({ kind, key: kind + xUnit, run, sample, runIndex, condition,
        label: [label, condition, `#${step}`].filter(Boolean).join(' · '), step,
        nodeType: curve.nodeType, area, xUnit, yUnit: eis ? xUnit : 'V', points });
    }
  });
  return { curves, notices };
}

export function comparisonCharts(curves: Curve[]): ReportChartImage[] {
  const groups = new Map<string, Curve[]>();
  for (const c of curves) {
    const group = groups.get(c.key);
    if (group) group.push(c);
    else groups.set(c.key, [c]);
  }
  const colors = ['#2563eb', '#dc2626', '#059669', '#9333ea', '#d97706', '#0891b2'];
  return Array.from(groups, ([key, group]) => {
    const c = group[0];
    const eis = c.kind === '阻抗谱';
    let xmin = 0, xmax = 0, ymin = 0, ymax = 0;
    if (eis) for (const series of group) for (const [x, y] of series.points) {
      xmin = Math.min(xmin, x); xmax = Math.max(xmax, x);
      ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
    }
    const span = Math.max(xmax - xmin, ymax - ymin, 1e-9) * 1.05;
    const axisLabel = { formatter: (value: number) => String(Number(value.toPrecision(4))) };
    return { key, group: c.kind, title: c.kind + (c.area ? ' · 面积归一化' : ' · 原始单位'),
      pointCount: group.reduce((sum, s) => sum + s.points.length, 0),
      option: { animation: false,
        legend: { type: 'scroll', top: 4, left: 12, right: 12 },
        grid: eis ? { left: '25%', right: '25%', top: '10%', bottom: '15%' } : { left: '15%', right: '6%', top: '14%', bottom: '15%' },
        xAxis: { type: 'value', name: (eis ? 'Re' : c.area ? '实测电流密度' : '实测电流') + ' (' + c.xUnit + ')', nameLocation: 'middle', nameGap: 32,
          scale: true, axisLabel, ...(eis && { min: xmin, max: xmin + span }) },
        yAxis: { type: 'value', name: (eis ? '−Im' : '电压') + ' (' + c.yUnit + ')', nameLocation: 'middle', nameGap: 48,
          scale: true, axisLabel, ...(eis && { min: ymin, max: ymin + span }) },
        series: group.map(series => ({ type: eis ? 'scatter' : 'line', name: series.label, data: series.points,
          itemStyle: { color: colors[series.runIndex % colors.length] }, showSymbol: series.points.length === 1, symbolSize: 5 }))
      }
    };
  });
}

export function comparisonCsv(curves: Curve[]): Blob {
  const parts = ['\uFEFF项目,样品,执行ID,开始时间,工步,节点类型,工况标签,有效面积(cm²),X名称,X单位,X,Y名称,Y单位,Y\r\n'];
  const field = (v: string) => '"' + (/^[=+@\-\t\r]/.test(v) ? "'" : '') + v.replace(/"/g, '""') + '"';
  for (const c of curves) {
    const eis = c.kind === '阻抗谱';
    const meta = [c.run.projectName, c.sample, c.run.executionId, c.run.startedAt].map(field).join(',');
    const prefix = [meta, c.step, c.nodeType, field(c.condition), c.area ?? '', eis ? 'Re' : c.area ? '实测电流密度' : '实测电流', c.xUnit].join(',');
    const suffix = [eis ? '−Im' : '电压', c.yUnit].join(',');
    parts.push(c.points.map(([x, y]) => `${prefix},${x},${suffix},${y}\r\n`).join(''));
  }
  return new Blob(parts, { type: 'text/csv;charset=utf-8' });
}
