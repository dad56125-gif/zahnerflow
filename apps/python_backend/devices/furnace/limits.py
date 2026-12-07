"""Furnace domain limits shared by every public program write path.

The AI-518P exposes 30 hardware segments. Segments 1-27 belong to user
programs and presets; segments 28-30 are reserved scratch segments used by the
``change_temperature`` workflow node for direct point-to-point temperature
changes. Public program APIs must never overwrite those scratch segments.
"""

from __future__ import annotations

import math
from typing import Any

from pydantic import TypeAdapter

from shared.contracts.furnace import (
    FURNACE_HARDWARE_SEGMENT_COUNT,
    FURNACE_MAX_TEMPERATURE_C,
    FURNACE_MIN_TEMPERATURE_C,
    FURNACE_PROGRAM_SEGMENT_COUNT,
    FURNACE_RATE_MAX_C_PER_MIN,
    FURNACE_RATE_MIN_C_PER_MIN,
    ProgramSegment,
    ProgramSegmentId,
)

FURNACE_TRANSIENT_SEGMENT_IDS = (28, 29, 30)
validate_furnace_program_segment_id = TypeAdapter(ProgramSegmentId).validate_python


def validate_furnace_temperature(value: float, context: str = "temperature") -> float:
    try:
        temperature = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Furnace {context} must be a number") from exc
    if isinstance(value, bool) or not math.isfinite(temperature):
        raise ValueError(f"Furnace {context} must be a finite number")
    if temperature < FURNACE_MIN_TEMPERATURE_C or temperature > FURNACE_MAX_TEMPERATURE_C:
        raise ValueError(
            f"Furnace {context} must be between "
            f"{FURNACE_MIN_TEMPERATURE_C} and {FURNACE_MAX_TEMPERATURE_C} C"
        )
    return temperature


def validate_furnace_program_segment(segment: dict[str, Any]) -> dict[str, int | float]:
    """Validate and normalize one user-editable segment (1-27)."""

    validated = ProgramSegment.model_validate(segment)
    return {"id": validated.id, "temperature": validated.temperature, "time": int(validated.time)}


def validate_furnace_program_segments(segments: list[dict[str, Any]]) -> list[dict[str, int | float]]:
    """Validate a public program/preset payload and reject duplicate ids."""

    if not isinstance(segments, list):
        raise ValueError("Furnace program segments must be an array")
    normalized = [validate_furnace_program_segment(segment) for segment in segments]
    ids = [int(segment["id"]) for segment in normalized]
    if len(ids) != len(set(ids)):
        raise ValueError("Furnace program segment ids must be unique")
    return normalized
