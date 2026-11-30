import { FURNACE_LIMITS } from '@zahnerflow/types';

export const FURNACE_TEMPERATURE_MIN_C = FURNACE_LIMITS.minTemperatureC;
export const FURNACE_TEMPERATURE_MAX_C = FURNACE_LIMITS.maxTemperatureC;
export const FURNACE_HARDWARE_SEGMENT_COUNT = FURNACE_LIMITS.hardwareSegmentCount;
export const FURNACE_PROGRAM_SEGMENT_COUNT = FURNACE_LIMITS.programSegmentCount;
export const FURNACE_RATE_MIN_C_PER_MIN = FURNACE_LIMITS.rateMinCPerMin;
export const FURNACE_RATE_MAX_C_PER_MIN = FURNACE_LIMITS.rateMaxCPerMin;
export const FURNACE_TRANSIENT_SEGMENT_START = FURNACE_PROGRAM_SEGMENT_COUNT + 1;

export const FURNACE_TEMPERATURE_RANGE_LABEL = `${FURNACE_TEMPERATURE_MIN_C}-${FURNACE_TEMPERATURE_MAX_C}°C`;

export const isFurnaceTransientSegment = (segment: number): boolean => (
  segment >= FURNACE_TRANSIENT_SEGMENT_START && segment <= FURNACE_HARDWARE_SEGMENT_COUNT
);
