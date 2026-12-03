import { useEffect, useMemo, useRef, useState } from 'react';
import { groupReportCharts } from './reportCharts';
import { environmentChart, environmentKey, type EnvironmentStep } from './reportEnvironment';
import { ReportMeasurementChart } from './ReportMeasurementChart';
import { runtimeClient } from '../../runtimeClient';
import type { ReportEnvironment } from '@zahnerflow/types';
import type { ReportData } from './types';

export function ReportFigures({ report }: { report: ReportData }) {
  const [focus, setFocus] = useState<{ step: EnvironmentStep; time?: number }>();
  const section = useRef<HTMLElement>(null);
  const environment = report.charts.find(chart => chart.key === environmentKey);
  const step = focus?.step;
  const [detail, setDetail] = useState<{ step: EnvironmentStep; data?: ReportEnvironment; error?: string }>();
  useEffect(() => {
    if (!step) return;
    let current = true;
    runtimeClient.executions.stepEnvironment(report.executionId, step.index).then(
      data => { if (current) setDetail({ step, data }); },
      () => { if (current) setDetail({ step, error: '工步环境记录读取失败' }); },
    );
    return () => { current = false; };
  }, [report.executionId, step]);
  const chart = useMemo(() => {
    if (!step) return environment;
    if (!detail?.data || detail.step !== step) return;
    return environmentChart(detail.data, [step], step.start, step.end, step.label, focus?.time);
  }, [environment, detail, step, focus?.time]);
  const message = detail?.step === step ? detail?.error || '此工步时段没有记录到环境采样。' : '正在读取工步环境记录…';
  const groups = groupReportCharts(report.charts.filter(chart => chart !== environment));
  const steps = report.environmentSteps ?? [];

  const locate = (index: number, seconds?: number) => {
    const step = steps.find(s => s.index === index);
    if (!step) return;
    const time = seconds == null ? NaN : step.start + seconds * 1000;
    setFocus({ step, time: time >= step.start && (step.end == null || time <= step.end) ? time : undefined });
    section.current?.scrollIntoView({ block: 'nearest' });
  };
  return <>
    {environment && <section className="report__section report__section--charts" ref={section}>
      <h2 className="report__section-title">实验环境</h2>
      <figure className="report__chart-card">
        <figcaption>{environment.title}</figcaption>
        {steps.length > 0 && <label>查看时段{' '}
          <select className="input" aria-label="环境曲线时段" value={focus?.step.index ?? ''}
            onChange={e => e.target.value === '' ? setFocus(undefined) : locate(Number(e.target.value))}>
            <option value="">整次实验</option>
            {steps.map(step => <option key={step.index} value={step.index}>{step.label}</option>)}
          </select>
        </label>}
        {chart ? <ReportMeasurementChart chart={chart} /> : <p data-report-chart-message={environmentKey}
          data-report-title={step?.label} aria-busy={detail?.step !== step} role="status">{message}</p>}
        {focus?.time != null && <p>按工步开始时间对齐 · {new Date(focus.time).toLocaleTimeString()}</p>}
      </figure>
    </section>}
    {groups.length > 0 && <section className="report__section report__section--charts">
      <h2 className="report__section-title">测量曲线</h2>
      {environment && steps.length > 0 && <p>点击曲线可查看对应工步的炉温和流量。</p>}
      {groups.map(group => <div className="report__chart-group" key={group.title}>
        <h3>{group.title}</h3>
        {group.charts.map(measurement => <figure className="report__chart-card" key={measurement.key}>
          <figcaption>{measurement.title}</figcaption>
          {measurement.option && <ReportMeasurementChart chart={measurement} onStepClick={environment ? locate : undefined} />}
          <p>{measurement.error || `${measurement.pointCount} 个数据点`}</p>
        </figure>)}
      </div>)}
    </section>}
  </>;
}
