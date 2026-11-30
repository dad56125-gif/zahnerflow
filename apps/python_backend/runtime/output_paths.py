"""工作流与测量输出路径构建工具。"""

from __future__ import annotations

from datetime import datetime, timezone
import os
import re

from devices.zahner.logic import (
    format_current_for_filename,
    format_voltage_for_filename,
    normalize_measurement_parameters,
)


def normalize_path(p: str) -> str:
    path = os.path.expanduser(str(p or "").strip())
    if os.sep == "/":
        path = path.replace("\\", "/")
    else:
        path = path.replace("/", "\\")
    return os.path.normpath(path)


def safe_path_segment(value, fallback: str = "_unnamed") -> str:
    text = str(value or "").strip()
    if not text:
        text = fallback
    text = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", text)
    text = re.sub(r"\s+", " ", text).strip(" .")
    return text or fallback


def get_test_type_from_measurement(measurement_type: str) -> str:
    test_type_map = {
        "eis_potentiostatic": "eis",
        "eis_galvanostatic": "eis",
        "ocp_measurement": "ocp",
        "chronoamperometry": "ca",
        "chronopotentiometry": "cp",
        "voltage_ramp": "lsv",
        "current_ramp": "gsv",
    }
    return test_type_map.get(measurement_type, "general")


def build_advanced_node_folder_name(parent_node_type: str, options: dict) -> str:
    config = normalize_measurement_parameters(
        parent_node_type,
        options.get("nodeConfig") or {},
    )
    timestamp = datetime.now(timezone.utc).strftime("%y%m%d_%H%M%S")

    if parent_node_type == "galvanostatic_step_ramp":
        start = format_current_for_filename(config["start_current"])
        end = format_current_for_filename(config["end_current"])
        step = format_current_for_filename(config["step_current"])
        hold = int(round(config["hold_time"]))
        return f"ChronoRamp_{start}-{end}_step{step}_{hold}s_{timestamp}"
    if parent_node_type == "potentiostatic_step_ramp":
        start = format_voltage_for_filename(config["start_potential"])
        end = format_voltage_for_filename(config["end_potential"])
        step = format_voltage_for_filename(config["step_potential"])
        hold = int(round(config["hold_time"]))
        return f"ChronoRamp_{start}-{end}_step{step}_{hold}s_{timestamp}"
    if parent_node_type == "galvanostatic_switching":
        c1 = format_current_for_filename(config["current_1"])
        c2 = format_current_for_filename(config["current_2"])
        t1 = int(round(config["hold_time_1"]))
        t2 = int(round(config["hold_time_2"]))
        cycles = config["cycles"]
        return f"ChronoSwitch_{c1}-{c2}_{t1}s-{t2}s_cycles_{cycles}_{timestamp}"
    if parent_node_type == "potentiostatic_switching":
        v1 = format_voltage_for_filename(config["potential_1"])
        v2 = format_voltage_for_filename(config["potential_2"])
        t1 = int(round(config["hold_time_1"]))
        t2 = int(round(config["hold_time_2"]))
        cycles = config["cycles"]
        return f"ChronoSwitch_{v1}-{v2}_{t1}s-{t2}s_cycles_{cycles}_{timestamp}"
    return f"Advanced_{timestamp}"


def build_output_path(options: dict) -> str:
    base_path = options.get("basePath", "C:\\data\\archive")
    project_name = options.get("projectName")
    individual_name = options.get("individualName")
    test_type = options.get("testType")
    measurement_type = options.get("measurementType")
    workflow_id = options.get("workflowId")
    workflow_name = options.get("workflowName")
    workflow_timestamp = options.get("workflowTimestamp")
    parent_node_type = options.get("parentNodeType")

    if test_type:
        final_test_type = test_type
    elif measurement_type:
        final_test_type = get_test_type_from_measurement(measurement_type)
    else:
        final_test_type = "general"
    final_test_type = safe_path_segment(final_test_type, "general")

    normalized_base = normalize_path(base_path)
    project_segment = safe_path_segment(project_name) if project_name else ""
    individual_segment = safe_path_segment(individual_name) if individual_name else ""
    workflow_segment = safe_path_segment(workflow_id or workflow_name or "unknown_workflow", "unknown_workflow")

    if project_segment and individual_segment:
        path_segments = [project_segment, individual_segment, final_test_type]
    elif project_segment:
        path_segments = [project_segment, "_unnamed", final_test_type]
    else:
        timestamp = safe_path_segment(
            workflow_timestamp or datetime.now(timezone.utc).strftime("%y%m%d_%H%M%S")
        )
        path_segments = ["_unassigned", workflow_segment, timestamp, final_test_type]

    if parent_node_type:
        folder_name = safe_path_segment(build_advanced_node_folder_name(parent_node_type, options))
        path_segments.append(folder_name)

    return os.path.normpath(os.path.join(normalized_base, *path_segments))
