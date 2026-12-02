import type { ProgramSegment } from './furnaceTypes';
import {
  FURNACE_TEMPERATURE_MAX_C,
  FURNACE_TEMPERATURE_MIN_C,
  FURNACE_TEMPERATURE_RANGE_LABEL,
  FURNACE_PROGRAM_SEGMENT_COUNT,
} from './temperatureLimits';

export type SegmentInputs = Record<string, string>;

export function segmentInputsFrom(segments: readonly ProgramSegment[]): SegmentInputs {
  const inputs: SegmentInputs = {};
  for (const segment of segments) {
    inputs[`temp_${segment.id}`] = String(segment.temperature);
    inputs[`time_${segment.id}`] = String(segment.time);
  }
  return inputs;
}

export function segmentFieldError(field: 'temp' | 'time', text: string): string {
  const number = Number(text);
  if (field === 'temp') {
    if (!text || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)
      || number < FURNACE_TEMPERATURE_MIN_C || number > FURNACE_TEMPERATURE_MAX_C) {
      return `温度范围：${FURNACE_TEMPERATURE_RANGE_LABEL}`;
    }
    if (/[1-9]/.test(text.split('.')[1]?.slice(1) ?? '')) {
      return '炉温程序段的温度精度为 0.1°C';
    }
  } else if (!/^[+-]?\d+$/.test(text) || (number !== -121 && (number < 0 || number > 9999))) {
    return '时间必须为整数：-121（停止符）、0 或 1-9999';
  }
  return '';
}

export function validateSegmentInputs(inputs: SegmentInputs, action: 'write' | 'save') {
  const segments: ProgramSegment[] = [];
  const errors: Record<string, string> = {};
  for (let id = 1; id <= FURNACE_PROGRAM_SEGMENT_COUNT; id++) {
    let temperature = (inputs[`temp_${id}`] ?? '').trim();
    let time = (inputs[`time_${id}`] ?? '').trim();
    if (!temperature && !time) continue;

    // 新预设沿用默认温度与默认时间；直接写设备只允许省略时间（0 分钟）。
    if (!temperature && action === 'save') temperature = String(FURNACE_TEMPERATURE_MIN_C);
    if (!time) time = action === 'save' ? '1001' : '0';
    const tempError = segmentFieldError('temp', temperature);
    const timeError = segmentFieldError('time', time);
    if (tempError) errors[`temp_${id}`] = tempError;
    if (timeError) errors[`time_${id}`] = timeError;
    if (!tempError && !timeError) {
      segments.push({ id, temperature: Number(temperature), time: Number(time) });
    }
  }
  return { segments, errors };
}
