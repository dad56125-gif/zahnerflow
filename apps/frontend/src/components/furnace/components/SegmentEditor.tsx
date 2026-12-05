import React from 'react';
import { segmentFieldError, type SegmentInputs } from '../../../modules/furnace/segmentValidation';
import { FURNACE_PROGRAM_SEGMENT_COUNT } from '../../../modules/furnace/temperatureLimits';

interface SegmentEditorProps {
  isConnected: boolean;
  inputs: SegmentInputs;
  setInputs: React.Dispatch<React.SetStateAction<SegmentInputs>>;
  errors: Record<string, string>;
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}

export const SegmentEditor: React.FC<SegmentEditorProps> = ({
  isConnected, inputs, setInputs, errors, setErrors,
}) => {
  const renderField = (id: number, field: 'temp' | 'time') => {
    const key = `${field}_${id}`;
    const isTemperature = field === 'temp';
    const label = `${isTemperature ? 'C' : 't'}${String(id).padStart(2, '0')}`;
    const update = (value: string) => {
      setInputs(previous => ({ ...previous, [key]: value }));
      if (errors[key]) setErrors(previous => ({ ...previous, [key]: '' }));
    };
    return <>
      <div className="segment__label">{label}</div>
      <div className="input-group">
        <input
          type="text"
          inputMode={isTemperature ? 'decimal' : 'numeric'}
          aria-label={label}
          aria-invalid={Boolean(errors[key])}
          className={`input segment__input ${errors[key] ? 'has-error' : ''}`}
          value={inputs[key] ?? ''}
          onChange={event => update(event.currentTarget.value)}
          onBlur={(event) => {
            const text = event.currentTarget.value.trim();
            if (text) setErrors(previous => ({ ...previous, [key]: segmentFieldError(field, text) }));
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') {
              event.preventDefault();
              event.currentTarget.blur();
            } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault();
              const text = event.currentTarget.value.trim();
              // 原数字控件每次增减 1；借用原生步进以保留小数精度。
              const numeric = document.createElement('input');
              numeric.type = 'number';
              numeric.defaultValue = text;
              if (text && !Number.isFinite(numeric.valueAsNumber)) return;
              if (event.key === 'ArrowUp') numeric.stepUp();
              else numeric.stepDown();
              update(numeric.value);
            }
          }}
          disabled={!isConnected}
          title={errors[key] || undefined}
        />
        <span className="unit">{isTemperature ? '°C' : 'min'}</span>
      </div>
    </>;
  };

  return (
    <div className="segments__editor">
      <div className="segments__grid">
        {Array.from({ length: FURNACE_PROGRAM_SEGMENT_COUNT }, (_, index) => (
          <div key={index} className="segment__item">
            {renderField(index + 1, 'temp')}
            {renderField(index + 1, 'time')}
          </div>
        ))}
      </div>
    </div>
  );
};
