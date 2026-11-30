/**
 * 节点参数显示组件
 * 使用数据驱动配置替代硬编码的条件渲染
 */

import React from 'react';
import { MEASUREMENT_PARAMETER_ALIASES } from '@zahnerflow/types';

const getParam = (params: Record<string, unknown> | undefined, key: string): unknown => {
    if (!params) return undefined;
    const canonical = MEASUREMENT_PARAMETER_ALIASES[key] || key;
    if (canonical in params) return params[canonical];
    if (key in params) return params[key];
    const alternate = Object.entries(MEASUREMENT_PARAMETER_ALIASES).find(([, target]) => target === canonical)?.[0];
    return alternate ? params[alternate] : undefined;
};

const hasNumericParam = (value: unknown): boolean => (
    value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value))
);

// 参数显示配置类型
interface ParamDisplayConfig {
    label: string;
    key: string;
    unit?: string;
    format?: (value: unknown, params?: Record<string, unknown>) => string;
    secondary?: {
        label: string;
        key: string;
        unit?: string;
        format?: (value: unknown) => string;
    };
}

// 智能电流格式化函数：根据数值大小自动选择单位（A、mA、μA）
const formatCurrent = (v: unknown): string => {
    const parsed = Number(v);
    const value = Number.isFinite(parsed) ? parsed : 0; // 原始值为安培
    const absValue = Math.abs(value);

    if (absValue >= 1) {
        // ≥1A: 显示 A
        return `${value}A`;
    } else if (absValue >= 0.001) {
        // 1mA - 999mA: 显示整数 mA
        const mA = Math.round(value * 1000);
        return `${mA}mA`;
    } else if (absValue > 0) {
        // <1mA: 显示 μA
        const uA = Math.round(value * 1000000);
        return `${uA}μA`;
    } else {
        return '0mA';
    }
};

// 节点类型到参数显示配置的映射
const NODE_PARAM_CONFIG: Record<string, ParamDisplayConfig> = {
    change_temperature: {
        label: '温度',
        key: 'targetTemperature',
        unit: '°C',
        format: (v) => {
            if (!hasNumericParam(v)) return '未设置';
            return Math.round(Number(v)).toString();
        }
    },
    change_gas_flow: {
        label: '流量',
        key: 'targetFlowRate',
        unit: 'sccm',
        format: (v) => {
            if (!hasNumericParam(v)) return '未设置';
            return Number(v).toFixed(1);
        },
        secondary: {
            label: '',
            key: 'gasType',
        }
    },
    eis_galvanostatic: {
        label: '直流',
        key: 'eisCurrent',
        unit: '', // 单位由 format 函数动态决定
        format: (v, params) => {
            const enableDcBias = getParam(params, 'enableDcBias');
            if (enableDcBias === false) return '0mA';
            if (!hasNumericParam(v)) return '未设置';
            return formatCurrent(v);
        },
        secondary: {
            label: '扰动',
            key: 'eis_amplitude',
            unit: '', // 单位由 format 函数动态决定
            format: (v) => (hasNumericParam(v) ? formatCurrent(v) : '未设置')
        }
    },
    eis_potentiostatic: {
        label: '直流',
        key: 'eisPotential',
        unit: '',
        format: (v, params) => {
            if (!getParam(params, 'enableDcBias')) {
                return 'OCV';
            }
            if (!hasNumericParam(v)) return '未设置';
            return `${Number(v)}V`;
        },
        secondary: {
            label: '扰动',
            key: 'eis_amplitude',
            unit: 'V'
        }
    },
    wait_delay: {
        label: '时间',
        key: 'duration',
        unit: 's'
    },
    loop_start: {
        label: '循环',
        key: 'loopCount',
        unit: '次'
    },
    scheduled_start: {
        label: '时间',
        key: 'hour',
        unit: '',
        format: (_v, params) => {
            if (!params) return '';
            const hour = String(params.hour ?? 0).padStart(2, '0');
            const minute = String(params.minute ?? 0).padStart(2, '0');
            return `${params.nextDay ? '次日 ' : ''}${hour}:${minute}`;
        }
    },
    workflow_block: {
        label: '工作流',
        key: 'workflowName',
        unit: '',
        format: (v, params) => {
            const name = v || params?.workflowShortId || '未选择';
            const count = Number(params?.nodeCount || 0);
            return count > 0 ? `${name} / ${count}节点` : String(name);
        }
    },
    ocp_measurement: {
        label: '时长',
        key: 'measurementDuration',
        unit: 's'
    },
    chronoamperometry: {
        label: '电压',
        key: 'polarizationVoltage',
        unit: 'V',
        secondary: {
            label: '时长',
            key: 'measurementDuration',
            unit: 's'
        }
    },
    chronopotentiometry: {
        label: '电流',
        key: 'polarizationCurrent',
        unit: '', // 单位由 format 函数动态决定
        format: formatCurrent,
        secondary: {
            label: '时长',
            key: 'measurementDuration',
            unit: 's'
        }
    },
    voltage_ramp: {
        label: '电压',
        key: 'start_voltage', // 主 key 仅用于存在性检查
        unit: '',
        // 特殊格式化：显示 起点电压 → 终点电压
        format: (_v, params) => {
            if (!params) return '';

            const rawStart = getParam(params, 'start_voltage');
            const rawEnd = getParam(params, 'end_voltage');
            const startRef = String(getParam(params, 'startVoltageReference') || 'absolute');
            const endRef = String(getParam(params, 'endVoltageReference') || 'absolute');

            // 格式化单个电压值
            const formatVoltage = (raw: unknown, reference: string): string => {
                if (!hasNumericParam(raw)) return '未设置';
                const voltage = Number(raw);
                if (reference === 'ocv') {
                    if (voltage === 0) {
                        return 'OCV';
                    } else if (voltage > 0) {
                        return `OCV+${voltage}V`;
                    } else {
                        return `OCV${voltage}V`;
                    }
                } else {
                    return `${voltage}V`;
                }
            };

            return `${formatVoltage(rawStart, startRef)} → ${formatVoltage(rawEnd, endRef)}`;
        },
        secondary: {
            label: '时间',
            key: 'measurementDuration',
            unit: 's'
        }
    },
    current_ramp: {
        label: '电流',
        key: 'startCurrent', // 主 key 仅用于存在性检查
        unit: '',
        // 特殊格式化：显示 起始电流 → 结束电流
        format: (_v, params) => {
            if (!params) return '';

            const startI = getParam(params, 'startCurrent');
            const endI = getParam(params, 'endCurrent');

            return `${hasNumericParam(startI) ? formatCurrent(startI) : '未设置'} → ${hasNumericParam(endI) ? formatCurrent(endI) : '未设置'}`;
        },
        secondary: {
            label: '时间',
            key: 'measurementDuration',
            unit: 's'
        }
    }
};

interface NodeParameterDisplayProps {
    nodeType: string;
    params: Record<string, unknown>;
}

export const NodeParameterDisplay: React.FC<NodeParameterDisplayProps> = ({
    nodeType,
    params
}) => {
    const config = NODE_PARAM_CONFIG[nodeType];

    if (!config) return null;

    const formatValue = (value: unknown, cfg: ParamDisplayConfig | ParamDisplayConfig['secondary']) => {
        if (!cfg) return '';
        const formatted = cfg.format
            ? cfg.format(value, params)
            : (value === undefined || value === null || value === '' ? '未设置' : String(value));
        if (formatted === '未设置') return formatted;
        return cfg.unit ? `${formatted}${cfg.unit}` : formatted;
    };

    const primaryValue = getParam(params, config.key);

    return (
        <div className="eis-parameters">
            <div className="eis-current">
                {formatValue(primaryValue, config)}
            </div>
            {config.secondary && (
                <div className="eis-frequency">
                    {config.secondary.label ? '' : '('}
                    {formatValue(getParam(params, config.secondary.key), config.secondary)}
                    {!config.secondary.label && ')'}
                </div>
            )}
        </div>
    );
};
