import * as echarts from 'echarts/core';
import { MarkLineComponent, TooltipComponent } from 'echarts/components';
import type { ExecutionReport } from '@zahnerflow/types';
import { getNodeDisplayName } from '../../types/NodeConfiguration';
import type { ReportChartImage } from './reportCharts';

echarts.use([MarkLineComponent, TooltipComponent]);

export interface EnvironmentStep {
  index: number;
  label: string;
  start: number;
  end: number | null;
}

export const environmentKey = 'environment-history';
type Point = [number, number];

export function buildEnvironmentView(report: ExecutionReport) {
  const executionEnd = report.executionMetadata.endedAt ? Date.parse(report.executionMetadata.endedAt) : null;
  const steps: EnvironmentStep[] = report.unrolledSteps.flatMap(step => {
    if (!step.startedAt || step.nodeType === 'startup' || step.nodeType === 'shutdown') return [];
    const start = Date.parse(step.startedAt);
    const end = step.endedAt ? Date.parse(step.endedAt) : executionEnd;
    if (!Number.isFinite(start) || (end != null && (!Number.isFinite(end) || end < start))) return [];
    return [{ index: step.unrolledIndex, label: `#${step.unrolledIndex + 1} ${getNodeDisplayName(step.nodeType ?? '')}`, start, end }];
  });
  const chart = environmentChart(report.environmentSnapshot, steps, Date.parse(report.executionMetadata.startedAt),
    executionEnd);
  return chart && { steps, chart };
}

export function environmentChart(history: ExecutionReport['environmentSnapshot'], steps: EnvironmentStep[],
  start: number, end: number | null, title = '炉温与气体流量', marker?: number): ReportChartImage | undefined {
  if (!history?.furnaceSamples.length && !history?.mfcSamples.length) return;

  const temperature: Point[] = [];
  const flows = new Map<string, {address: number; name: string; data: Point[]}>();
  for (const sample of history.furnaceSamples) {
    const time = Date.parse(sample.timestamp ?? '');
    if (Number.isFinite(time) && Number.isFinite(sample.pv)) temperature.push([time, sample.pv]);
  }
  for (const sample of history.mfcSamples) {
    const time = Date.parse(sample.timestamp ?? '');
    if (!Number.isFinite(time) || !Number.isFinite(sample.flowSccm)) continue;
    const name = sample.gasType ? `${sample.gasType} · ${sample.address}` : `流量计 ${sample.address}`;
    let flow = flows.get(name);
    if (!flow) {
      flow = { address: sample.address, name, data: [] };
      flows.set(name, flow);
    }
    flow.data.push([time, sample.flowSccm]);
  }
  if (!temperature.length && !flows.size) return;

  const traces = [
    ...(temperature.length ? [{ name: '炉温', unit: '°C', data: temperature, axis: 0 }] : []),
    ...Array.from(flows.values()).sort((a, b) => a.address - b.address).map(({name, data}) => ({
      name, unit: 'sccm', data, axis: temperature.length ? 1 : 0,
    })),
  ];
  const chart: ReportChartImage = {
    key: environmentKey, title, group: '实验环境',
    pointCount: traces.reduce((count, trace) => count + trace.data.length, 0),
    option: {
      animation: false, grid: { containLabel: true, left: 16, right: 16, top: 72, bottom: 48 },
      legend: { type: 'scroll', top: 6, left: 12, right: 12 },
      xAxis: { type: 'time', name: steps.length === 1 && title === steps[0].label ? title : '采样时间', nameLocation: 'middle', nameGap: 30,
        splitNumber: 4, axisLabel: { hideOverlap: true },
        ...(Number.isFinite(start) ? { min: start, max: end == null ? 'dataMax' : Math.max(start + 1, end) } : {}) },
      yAxis: [...(temperature.length ? ['炉温 (°C)'] : []), ...(flows.size ? ['流量 (sccm)'] : [])]
        .map(name => ({ type: 'value', name, scale: true })),
      tooltip: { trigger: 'item', renderMode: 'richText', confine: true,
        formatter: (item: {seriesIndex: number; value: Point}) => {
          const trace = traces[item.seriesIndex];
          const [time, value] = item.value;
          const step = steps.find(s => s.start <= time && (s.end == null || time <= s.end));
          return [new Date(time).toLocaleString(), step?.label, `${trace.name}  ${value} ${trace.unit}`].filter(Boolean).join('\n');
        } },
      series: traces.map((trace, index) => ({ type: 'scatter', name: trace.name, data: trace.data,
        symbolSize: 5, yAxisIndex: trace.axis, clip: true,
        ...(index === 0 && marker != null ? {markLine: { silent: true, symbol: 'none', label: { show: false }, data: [{ xAxis: marker }] }} : {}) })),
    },
  };
  return chart;
}
