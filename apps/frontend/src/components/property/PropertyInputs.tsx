import React, { useState, useEffect, useRef } from 'react';
import { Dropdown } from '../shared/Dropdown';
import type { DropdownPosition } from '../shared/dropdownPosition';
import { getParameterEnumLabel, getParameterPlaceholder, enumValues } from './propertyConfig';
import { MfcDeviceInfo } from '../../modules/mfc/mfcTypes';
import type { NodeParameterValue } from '../../types/NodeConfiguration';
import {
  FURNACE_RATE_MAX_C_PER_MIN,
  FURNACE_RATE_MIN_C_PER_MIN,
  FURNACE_TEMPERATURE_MAX_C,
  FURNACE_TEMPERATURE_MIN_C,
  FURNACE_TEMPERATURE_RANGE_LABEL
} from '../../modules/furnace/temperatureLimits';

const NUMBER_INPUT_PATTERN = /^[-+]?(?:\d+\.?\d*|\.\d*)?(?:[eE][-+]?\d*)?[kKmMuUμnN]?$/;
const NUMERIC_SUFFIX_MULTIPLIERS: Record<string, number> = {
  k: 1e3,
  K: 1e3,
  m: 1e-3,
  M: 1e6,
  u: 1e-6,
  U: 1e-6,
  μ: 1e-6,
  n: 1e-9,
  N: 1e-9,
};

const parseNumericInput = (input: string, fallback: number): number => {
  const fallbackValue = Number.isFinite(fallback) ? fallback : 0;
  const trimmed = input.trim();
  if (!trimmed) return fallbackValue;

  const suffix = trimmed.slice(-1);
  const multiplier = NUMERIC_SUFFIX_MULTIPLIERS[suffix];
  const numericPart = multiplier ? trimmed.slice(0, -1) : trimmed;
  const value = numericPart.trim() ? Number(numericPart) * (multiplier || 1) : NaN;

  return Number.isFinite(value) ? value : fallbackValue;
};

const toInputValue = (value: NodeParameterValue | undefined): string | number => {
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'boolean') return String(value);
  return '';
};

// --- 基础 Props ---
interface BaseInputProps {
  paramKey: string;
  value: NodeParameterValue | undefined;
  defaultValue: NodeParameterValue | undefined;
  onChange: (key: string, val: NodeParameterValue | undefined) => void;
  // Dropdown 相关 props，由父组件传递
  dropdownState: {
    isOpen: (id: string) => boolean;
    isHiding: (id: string) => boolean;
    getPosition: (id: string) => DropdownPosition | null;
    getTriggerElement: (id: string) => HTMLElement | null;
    open: (id: string, e: React.MouseEvent) => void;
    close: (id: string) => void;
  };
  disabled?: boolean;
}

const useBufferedInput = (externalValue: string | number) => {
  const [localValue, setLocalValue] = useState(externalValue);
  const [isFocused, setIsFocused] = useState(false);
  const cancelOnBlurRef = useRef(false);

  // 外部值变化时同步（仅在未聚焦时）
  useEffect(() => {
    if (!isFocused) {
      setLocalValue(externalValue);
    }
  }, [externalValue, isFocused]);

  const handleFocus = () => {
    cancelOnBlurRef.current = false;
    setIsFocused(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelOnBlurRef.current = true;
      setLocalValue(externalValue);
      e.currentTarget.blur();
    }
  };

  const consumeBlurCancel = () => {
    setIsFocused(false);
    if (!cancelOnBlurRef.current) return false;
    cancelOnBlurRef.current = false;
    return true;
  };

  return { localValue, setLocalValue, handleFocus, handleKeyDown, consumeBlurCancel };
};

// --- 标准输入组件 ---
// ✅ 使用本地 state 暂存输入，失焦或按 Enter 时更新 store
export const StandardInput: React.FC<BaseInputProps & { type?: 'text' | 'number' }> = ({
  paramKey, value, defaultValue, onChange, type = 'text', disabled
}) => {
  const externalValue = toInputValue(value);
  const { localValue, setLocalValue, handleFocus, handleKeyDown, consumeBlurCancel } = useBufferedInput(externalValue);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (type === 'number') {
      if (NUMBER_INPUT_PATTERN.test(e.target.value)) {
        setLocalValue(e.target.value);
      }
    } else {
      setLocalValue(e.target.value);
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if (consumeBlurCancel()) return;
    if (type === 'number') {
      if (!e.target.value.trim()) {
        onChange(paramKey, '');
        setLocalValue('');
        return;
      }
      const fallback = Number(defaultValue ?? 0);
      const parsed = parseNumericInput(e.target.value, Number.isFinite(fallback) ? fallback : 0);
      onChange(paramKey, parsed);
    } else {
      onChange(paramKey, localValue);
    }
  };

  return (
    <input
      type="text"
      data-tutorial-parameter={paramKey}
      value={localValue}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className="input"
      placeholder={getParameterPlaceholder(paramKey)}
      disabled={disabled}
    />
  );
};

// --- 枚举/布尔 下拉组件 ---
export const EnumInput: React.FC<BaseInputProps & { options?: string[] }> = ({
  paramKey, value, defaultValue, onChange, dropdownState, options, disabled
}) => {
  const dropdownId = `enum-${paramKey}`;
  const val = value === undefined ? defaultValue : value;
  const labelValue = typeof val === 'boolean' ? val : String(val ?? '');
  const isOpen = dropdownState.isOpen(dropdownId);
  const isHiding = dropdownState.isHiding(dropdownId);
  const position = dropdownState.getPosition(dropdownId);

  // 处理 boolean 转换
  const isBool = typeof defaultValue === 'boolean';
  const effectiveOptions = isBool ? ['true', 'false'] : (options || enumValues[paramKey] || []);

  const getLabel = (v: string | boolean) => {
    // 优先尝试获取翻译标签 (即使是 boolean 也可以有翻译)
    const translated = getParameterEnumLabel(paramKey, String(v));
    if (translated !== String(v)) return translated;

    if (isBool) return v ? '启用' : '禁用';
    return translated;
  };

  return (
    <div className="dropdown-wrapper">
      <button
        type="button"
        data-tutorial-parameter={paramKey}
        className="btn btn--md btn--secondary btn--block dropdown-trigger"
        onClick={(e) => !disabled && dropdownState.open(dropdownId, e)}
        disabled={disabled}
      >
        <span>{getLabel(labelValue)}</span>
        <svg className={`dropdown__arrow ${isOpen && !isHiding ? 'is-rotated' : ''}`} viewBox="-10 -6 20 12" width="12" height="12">
          <path d="M -8 -3 L 0 5 L 8 -3" fill="none" stroke="var(--text-secondary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {position && (
        <Dropdown
          isOpen={isOpen}
          isHiding={isHiding}
          onClose={() => dropdownState.close(dropdownId)}
          position={position}
          triggerElement={dropdownState.getTriggerElement(dropdownId)}
          lockWheelOutside
        >
          {effectiveOptions.map((opt) => (
            <div
              key={opt}
              data-tutorial-option={`${paramKey}:${opt}`}
              className={`dropdown__option ${String(val) === opt ? 'is-selected' : ''}`}
              onClick={() => {
                const finalVal = isBool ? (opt === 'true') : opt;
                onChange(paramKey, finalVal);
                dropdownState.close(dropdownId);
              }}
            >
              {getLabel(isBool ? (opt === 'true') : opt)}
            </div>
          ))}
        </Dropdown>
      )}
    </div>
  );
};

// --- Temperature 专用组件 (简化版) ---
// ✅ 统一使用本地 state，失焦或按 Enter 时更新 store
export const TemperatureInput: React.FC<BaseInputProps> = (props) => {
  const { paramKey, value, defaultValue, onChange, disabled } = props;
  const externalValue = toInputValue(paramKey === 'targetTemperature' ? value : value === undefined ? defaultValue : value);
  const { localValue, setLocalValue, handleFocus, handleKeyDown, consumeBlurCancel } = useBufferedInput(externalValue);

  // 只读属性
  if (['currentTemperature', 'calculatedDuration', 'tolerance', 'stabilizationTime'].includes(paramKey)) {
    return (
      <input
        type="text"
        data-tutorial-parameter={paramKey}
        value={externalValue}
        disabled
        className="input glass disabled"
        placeholder={getParameterPlaceholder(paramKey)}
        title="运行时自动计算"
      />
    );
  }

  if (paramKey === 'targetTemperature') {
    return (
      <input
        type="text"
        data-tutorial-parameter={paramKey}
        value={localValue}
        disabled={disabled}
        onChange={(e) => {
          if (disabled) return;
          const val = e.target.value;
          if (/^\d*$/.test(val)) {
            setLocalValue(val);
          }
        }}
        onFocus={handleFocus}
        onKeyDown={handleKeyDown}
        onBlur={(e) => {
          if (consumeBlurCancel()) return;
          if (disabled) return;
          if (!e.target.value.trim()) { onChange(paramKey, ''); setLocalValue(''); return; }
          const numValue = parseNumericInput(e.target.value, Number(defaultValue));
          const correctedValue = Math.max(
            FURNACE_TEMPERATURE_MIN_C,
            Math.min(FURNACE_TEMPERATURE_MAX_C, numValue)
          );
          onChange(paramKey, correctedValue);
          setLocalValue(correctedValue);
        }}
        className="input glass"
        min={FURNACE_TEMPERATURE_MIN_C}
        max={FURNACE_TEMPERATURE_MAX_C}
        step={1}
        placeholder={getParameterPlaceholder(paramKey)}
        title={`目标温度 (${FURNACE_TEMPERATURE_RANGE_LABEL})`}
      />
    );
  }

  if (paramKey === 'rate') {
    return (
      <input
        type="text"
        data-tutorial-parameter={paramKey}
        value={localValue}
        disabled={disabled}
        onChange={(e) => {
          if (disabled) return;
          const val = e.target.value;
          if (/^\d*\.?\d?$/.test(val)) {
            setLocalValue(val);
          }
        }}
        onFocus={handleFocus}
        onKeyDown={handleKeyDown}
        onBlur={(e) => {
          if (consumeBlurCancel()) return;
          if (disabled) return;
          if (!e.target.value.trim()) { onChange(paramKey, ''); setLocalValue(''); return; }
          const numValue = parseNumericInput(e.target.value, Number(defaultValue));
          const correctedValue = Math.max(FURNACE_RATE_MIN_C_PER_MIN, Math.min(FURNACE_RATE_MAX_C_PER_MIN, numValue));
          onChange(paramKey, correctedValue);
          setLocalValue(correctedValue);
        }}
        className="input glass"
        min={FURNACE_RATE_MIN_C_PER_MIN}
        max={FURNACE_RATE_MAX_C_PER_MIN}
        step={0.1}
        placeholder={getParameterPlaceholder(paramKey)}
        title={`温度变化速率 (${FURNACE_RATE_MIN_C_PER_MIN}-${FURNACE_RATE_MAX_C_PER_MIN} °C/min)`}
      />
    );
  }

  return <StandardInput {...props} type="number" />;
};

// --- MFC 专用组件 (简化版) ---
// ✅ 统一使用本地 state，失焦或按 Enter 时更新 store
export const GasFlowInput: React.FC<BaseInputProps & { availableDevices: MfcDeviceInfo[]; selectedDevice?: MfcDeviceInfo }> = (props) => {
  const { paramKey, availableDevices, selectedDevice: configuredDevice, value, defaultValue, onChange, dropdownState, disabled } = props;
  const scannedValues: Record<string, NodeParameterValue | undefined> = {
    maxFlowSccm: configuredDevice && configuredDevice.maxFlowSccm == null ? '量程未知' : configuredDevice?.maxFlowSccm,
    deviceAddress: configuredDevice?.address,
    gasType: configuredDevice?.gasType,
  };
  const externalValue = toInputValue(paramKey in scannedValues ? scannedValues[paramKey]
    : ['deviceSelection', 'targetFlowRate'].includes(paramKey) ? value : value === undefined ? defaultValue : value);
  const { localValue, setLocalValue, handleFocus, handleKeyDown, consumeBlurCancel } = useBufferedInput(externalValue);

  if (paramKey === 'deviceSelection') {
    const dropdownId = 'mfc-device-selection';
    const currentValue = String(value ?? '');
    const isOpen = dropdownState.isOpen(dropdownId);
    const isHiding = dropdownState.isHiding(dropdownId);
    const position = dropdownState.getPosition(dropdownId);

    // 转换真实设备信息为下拉选择格式
    const deviceOptions = availableDevices.length > 0
      ? availableDevices.map(d => ({
        value: `${d.address}:${d.gasType}`,
        label: `${d.address}:${d.gasType}`,
        maxFlow: d.maxFlowSccm
      }))
      : [{ value: '', label: '未检测到MFC设备', maxFlow: 0 }];

    const selectedDevice = deviceOptions.find(d => d.value === currentValue);
    const label = selectedDevice?.label || '选择设备';

    return (
      <div className="dropdown-wrapper">
        <button
          type="button"
          data-tutorial-parameter={paramKey}
          className="btn btn--md btn--secondary btn--block dropdown-trigger"
          disabled={disabled}
          onClick={(e) => !disabled && dropdownState.open(dropdownId, e)}
          title="选择MFC设备和气体类型"
        >
          <span>{label}</span>
          <svg className={`dropdown__arrow ${isOpen && !isHiding ? 'is-rotated' : ''}`} viewBox="-10 -6 20 12" width="12" height="12">
            <path d="M -8 -3 L 0 5 L 8 -3" fill="none" stroke="var(--text-secondary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {position && (
          <Dropdown
            isOpen={!disabled && isOpen}
            isHiding={isHiding}
            onClose={() => dropdownState.close(dropdownId)}
            position={position}
            triggerElement={dropdownState.getTriggerElement(dropdownId)}
            lockWheelOutside
          >
            {deviceOptions.map(d => (
              <div key={d.value} className={`dropdown__option ${currentValue === d.value ? 'is-selected' : ''}`} onClick={() => {
                if (disabled) return;
                if (d.value) {
                  // 只需要触发 deviceSelection，RightPanel 会处理所有字段更新
                  onChange('deviceSelection', d.value);
                }
                dropdownState.close(dropdownId);
              }}>
                {d.label}
              </div>
            ))}
          </Dropdown>
        )}
      </div>
    )
  }

  if (paramKey === 'targetFlowRate') {
    const maxFlow = configuredDevice && Number.isFinite(configuredDevice.maxFlowSccm) && configuredDevice.maxFlowSccm > 0
      ? configuredDevice.maxFlowSccm : undefined;
    return (
      <input
        type="text"
        data-tutorial-parameter={paramKey}
        value={localValue}
        disabled={disabled}
        onChange={(e) => {
          if (disabled) return;
          const val = e.target.value;
          if (/^\d*\.?\d?$/.test(val)) {
            setLocalValue(val);
          }
        }}
        onFocus={handleFocus}
        onKeyDown={handleKeyDown}
        onBlur={(e) => {
          if (consumeBlurCancel()) return;
          if (disabled) return;
          if (!e.target.value.trim()) { onChange(paramKey, ''); setLocalValue(''); return; }
          const numValue = parseNumericInput(e.target.value, Number(defaultValue));
          const correctedValue = Math.max(0, maxFlow === undefined ? numValue : Math.min(maxFlow, numValue));
          onChange(paramKey, correctedValue);
          setLocalValue(correctedValue);
        }}
        className="input glass"
        min={0}
        max={maxFlow}
        step={0.1}
        placeholder={getParameterPlaceholder(paramKey)}
        title={maxFlow === undefined ? '目标流量 (sccm)，请先选择已扫描的设备' : `目标流量 (0-${maxFlow} sccm)`}
      />
    );
  }

  // 禁用运行时自动计算的参数
  if (['currentFlowRate', 'deviceAddress', 'gasType', 'maxFlowSccm', 'stabilizationTime'].includes(paramKey)) {
    return <input type="text" value={externalValue} disabled className="input glass disabled" />;
  }

  return <StandardInput {...props} type="number" />;
};
