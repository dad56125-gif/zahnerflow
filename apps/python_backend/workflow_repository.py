"""工作流持久化与指纹去重仓储函数，供路由层与运行时共用。"""

from __future__ import annotations

import json
from sqlite3 import Connection

from fastapi import HTTPException

from database import db, get_next_counter
from time_utils import utc_now_iso
import workflow_features
from workflow_identity import workflow_fingerprint


def workflow_from_row(row) -> dict:
    wf = json.loads(row["json_data"])
    if row["fingerprint"]:
        wf["fingerprint"] = row["fingerprint"]
    if row["based_on_workflow_id"]:
        wf["basedOnWorkflowId"] = row["based_on_workflow_id"]
    return wf


def workflow_row_by_id(workflow_id: str):
    return db.conn.execute(
        "SELECT id, json_data, fingerprint, based_on_workflow_id, feature_json FROM workflows WHERE id = ?",
        (workflow_id,),
    ).fetchone()


def workflow_row_by_fingerprint(fingerprint: str):
    return db.conn.execute(
        """
        SELECT id, json_data, fingerprint, based_on_workflow_id, feature_json, feature_version
        FROM workflows
        WHERE fingerprint = ?
        ORDER BY created_at ASC
        LIMIT 1
        """,
        (fingerprint,),
    ).fetchone()


def process_workflow_nodes(conn: Connection, nodes: list[dict]) -> list[dict]:
    processed_nodes = []
    for node in nodes:
        n_id = node.get("id")
        if not n_id or str(n_id).startswith("temp_"):
            node_counter = get_next_counter(conn, "node")
            n_id = f"n_{str(node_counter).rjust(8, '0')}"
        processed_nodes.append({**node, "id": n_id})
    return processed_nodes


def validate_workflow_definition(data: dict) -> None:
    errors = []
    if not data.get("name", "").strip():
        errors.append("Workflow name is required")
    nodes = data.get("nodes")
    if not isinstance(nodes, list) or not nodes:
        errors.append("Workflow must have at least one node")
    if errors:
        raise HTTPException(status_code=400, detail=f"Workflow validation failed: {', '.join(errors)}")


def resolve_or_create_workflow(data: dict, based_on_workflow_id: str | None = None) -> dict:
    validate_workflow_definition(data)
    fingerprint = workflow_fingerprint(data["nodes"])
    existing = workflow_row_by_fingerprint(fingerprint)
    if existing:
        workflow = workflow_from_row(existing)
        if workflow_features.cached_workflow_feature(existing) is None:
            with db.write_transaction() as conn:
                workflow_features.ensure_workflow_feature(conn, workflow["id"])
        return workflow

    with db.write_transaction() as conn:
        next_counter = get_next_counter(conn, "workflow")
        wf_id = f"wf_{str(next_counter).rjust(6, '0')}"
        processed_nodes = process_workflow_nodes(conn, data["nodes"])

        now = utc_now_iso()
        wf = {
            **data,
            "id": wf_id,
            "nodes": processed_nodes,
            "fingerprint": fingerprint,
            "createdAt": now,
            "updatedAt": now,
        }
        if based_on_workflow_id:
            wf["basedOnWorkflowId"] = based_on_workflow_id
        feature = workflow_features.build_workflow_feature(wf)
        conn.execute(
            """
            INSERT INTO workflows (id, json_data, fingerprint, based_on_workflow_id, feature_json, feature_version, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (wf_id, json.dumps(wf), fingerprint, based_on_workflow_id, json.dumps(feature, ensure_ascii=False), workflow_features.FEATURE_VERSION, now, now),
        )
        workflow_features.refresh_workflow_similarity_edges(conn, wf_id)
    return wf
