import { useEffect, useMemo, useRef, useState } from 'react';
import type { ExecutionReport } from '@zahnerflow/types';
import { runtimeClient } from '../../runtimeClient';
import { ReportMeasurementChart } from './ReportMeasurementChart';
import { comparisonCharts, comparisonCsv, comparisonCurves } from './comparisonCurves';
import { formatDateTime } from './reportDataBuilder';

interface Props {
  ids: string[];
  cached: Record<string, ExecutionReport>;
  clear: () => void;
}

export function ReportComparison({ ids, cached, clear }: Props) {
  const requests = useRef(new Map<string, Promise<ExecutionReport>>());
  const [loaded, setLoaded] = useState<Record<string, ExecutionReport>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    for (const id of ids) {
      if (cached[id]) continue;
      let pending = requests.current.get(id);
      if (!pending) {
        pending = runtimeClient.executions.getReport<ExecutionReport>(id, { includeEnvironment: false });
        requests.current.set(id, pending);
      }
      pending.then(report => {
        if (active) setLoaded(current => current[id] === report ? current : { ...current, [id]: report });
      }, (error: Error) => {
        requests.current.delete(id);
        if (active) setErrors(current => ({ ...current, [id]: error.message || '读取执行记录失败' }));
      });
    }
    return () => { active = false; };
  }, [ids, cached]);

  const reports = useMemo(() => ids.flatMap(id => cached[id] || loaded[id] || []), [ids, cached, loaded]);
  const { curves, notices } = useMemo(() => comparisonCurves(reports, ids), [reports, ids]);
  const charts = useMemo(() => comparisonCharts(curves), [curves]);
  const download = () => {
    const url = URL.createObjectURL(comparisonCsv(curves));
    const link = document.createElement('a');
    link.href = url;
    link.download = '实验曲线对比.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <section className="report__preview report-compare">
    <header className="report-compare__header">
      <h2>曲线对比</h2>
      {ids.length > 0 && <button className="btn btn--sm btn--secondary" onClick={clear}>清空选择</button>}
      <button className="btn btn--sm btn--primary" onClick={download}
        disabled={!curves.length || reports.length !== ids.length}>导出 CSV</button>
    </header>
    {ids.length === 0 && <p>勾选左侧实验，对比阻抗谱和极化曲线。</p>}
    {ids.length === 1 && <p>再勾选一条实验记录，即可叠加同类曲线。</p>}
    <ol className="report-compare__records">
      {ids.map(id => {
        const r = cached[id] || loaded[id];
        return <li key={id}>{r
          ? `${r.executionMetadata.individualName || r.pathConfig.individualName || '未命名样品'} · ${formatDateTime(r.executionMetadata.startedAt)}`
          : errors[id] ? `${id}：${errors[id]}` : '正在读取实验记录…'}</li>;
      })}
    </ol>
    {notices.map((text, i) => <p key={i}>{text}</p>)}
    {charts.map(chart => <figure className="report__chart-card" key={chart.key}>
      <figcaption>{chart.title}</figcaption>
      <ReportMeasurementChart chart={chart} />
    </figure>)}
  </section>;
}
