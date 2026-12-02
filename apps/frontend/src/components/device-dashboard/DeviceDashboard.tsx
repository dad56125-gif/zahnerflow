import React from 'react';
import { CjkText } from '../common/SpacedCjkText';

type DashboardTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'muted';

const clampPercent = (value: number) => Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));

export interface DeviceLinearGaugeProps {
  label: string;
  value: React.ReactNode;
  percent: number;
  tone?: DashboardTone;
}

export const DeviceLinearGauge: React.FC<DeviceLinearGaugeProps> = ({
  label,
  value,
  percent,
  tone = 'primary',
}) => {
  const clampedPercent = clampPercent(percent);
  return (
    <div
      className={`device-dashboard__gauge device-dashboard__gauge--${tone}`}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clampedPercent)}
    >
      <div className="device-dashboard__gauge-header">
        <span className="device-dashboard__gauge-label"><CjkText value={label} /></span>
        <span className="device-dashboard__gauge-value"><CjkText value={value} /></span>
      </div>
      <progress className="device-dashboard__gauge-progress" value={clampedPercent} max={100} />
    </div>
  );
};
