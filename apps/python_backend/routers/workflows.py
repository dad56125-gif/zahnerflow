"""Workflows routes backed by fingerprint-based definitions."""
import json
import threading
from functools import cache

from fastapi import APIRouter, HTTPException

from database import db
from report_service import read_json
from time_utils import utc_now_iso
import workflow_features
from workflow_repository import (
    workflow_from_row as _workflow_from_row,
    workflow_row_by_id as _workflow_row_by_id,
)

router = APIRouter(prefix="/api/workflows", tags=["workflows"])
_workflow_map_lock = threading.Lock()


def _query_workflow_execution_stats(wf_id: str) -> dict:
    stats_row = db.conn.execute(
        """
        SELECT
            COUNT(*) as total,
            SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as success_count,
            SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count,
            SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelled_count
        FROM executions WHERE workflow_id = ?
        """,
        (wf_id,),
    ).fetchone()
    latest_exec = db.conn.execute(
        "SELECT id, status, start_time, end_time, duration FROM executions WHERE workflow_id = ? ORDER BY start_time DESC LIMIT 1",
        (wf_id,),
    ).fetchone()
    failed_count = _count_value(stats_row, "failed_count")
    return {
        "executionCount": _count_value(stats_row, "total"),
        "successCount": _count_value(stats_row, "success_count"),
        "failedCount": failed_count,
        "cancelledCount": _count_value(stats_row, "cancelled_count"),
        "hasFailedRecords": failed_count > 0,
        "latestExecution": {
            "id": latest_exec["id"],
            "status": latest_exec["status"],
            "startedAt": latest_exec["start_time"],
            "endedAt": latest_exec["end_time"],
            "durationMs": latest_exec["duration"],
        } if latest_exec else None,
    }


def _short_workflow_id(workflow_id: str) -> str:
    """从 wf_XXXXXX 格式生成短 ID，如 WF-016"""
    suffix = workflow_id.split("_")[-1] if "_" in workflow_id else workflow_id[-6:]
    try:
        num = int(suffix)
        return f"WF-{num:03d}"
    except (ValueError, TypeError):
        return f"WF-{suffix[-3:]}"


def _count_value(row, key: str) -> int:
    if not row:
        return 0
    return int(row[key] or 0)


@router.get("/summaries")
def get_workflow_summaries():
    """返回工作流级列表，聚合执行统计。"""
    wf_rows = db.conn.execute(
        "SELECT id, json_data, fingerprint, based_on_workflow_id, feature_json FROM workflows"
    ).fetchall()

    summaries = []
    for row in wf_rows:
        wf = _workflow_from_row(row)
        wf_id = wf["id"]
        nodes = wf.get("nodes") or []
        summaries.append({
            "id": wf_id,
            "shortId": _short_workflow_id(wf_id),
            "name": wf.get("name", ""),
            "nodeCount": len(nodes),
            "loopCount": len([n for n in nodes if n.get("type") == "loop_start"]),
            "isFavorite": wf.get("isFavorite", False),
            "basedOnWorkflowId": wf.get("basedOnWorkflowId"),
            **_query_workflow_execution_stats(wf_id),
            "createdAt": wf.get("createdAt", ""),
            "updatedAt": wf.get("updatedAt", ""),
        })

    # 按最近执行时间或创建时间降序
    summaries.sort(
        key=lambda s: (s["latestExecution"] or {}).get("startedAt") or s["createdAt"],
        reverse=True,
    )
    return {"items": summaries, "total": len(summaries)}


@router.get("/{id}/executions")
def get_workflow_executions(id: str, limit: int = 3, offset: int = 0):
    """返回指定工作流的执行历史。"""
    row = _workflow_row_by_id(id)
    if not row:
        raise HTTPException(status_code=404, detail="Workflow not found")

    total_row = db.conn.execute(
        "SELECT COUNT(*) as total FROM executions WHERE workflow_id = ?", (id,)
    ).fetchone()
    total = total_row["total"] if total_row else 0

    rows = db.conn.execute(
        """
        SELECT e.id as execution_id, e.status, e.start_time, e.end_time, e.duration, e.error, e.path_config,
            (SELECT COUNT(*) FROM execution_warnings w WHERE w.execution_id = e.id) as warning_count,
            (SELECT COUNT(*) FROM execution_artifacts a WHERE a.execution_id = e.id) as artifact_count
        FROM executions e
        WHERE e.workflow_id = ?
        ORDER BY e.start_time DESC
        LIMIT ? OFFSET ?
        """,
        (id, limit, offset),
    ).fetchall()

    items = []
    for r in rows:
        items.append({
            "id": r["execution_id"],
            "individualName": read_json(r["path_config"], {}).get("individualName") or "",
            "status": r["status"],
            "startedAt": r["start_time"],
            "endedAt": r["end_time"],
            "durationMs": r["duration"],
            "error": r["error"],
            "warningCount": r["warning_count"],
            "artifactCount": r["artifact_count"],
        })

    return {
        "items": items,
        "total": total,
        "hasMore": offset + limit < total,
    }


@router.get("/{id}/definition")
def get_workflow_definition(id: str):
    """返回工作流定义和统计。"""
    row = _workflow_row_by_id(id)
    if not row:
        raise HTTPException(status_code=404, detail="Workflow not found")
    wf = _workflow_from_row(row)

    # 执行统计
    stats_row = db.conn.execute(
        """
        SELECT
            COUNT(*) as total,
            SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as success_count,
            SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count,
            SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelled_count
        FROM executions WHERE workflow_id = ?
        """,
        (id,),
    ).fetchone()

    latest_exec = db.conn.execute(
        "SELECT id, status, start_time, end_time, duration FROM executions WHERE workflow_id = ? ORDER BY start_time DESC LIMIT 1",
        (id,),
    ).fetchone()

    return {
        "id": wf["id"],
        "shortId": _short_workflow_id(wf["id"]),
        "name": wf.get("name", ""),
        "nodes": wf.get("nodes", []),
        "nodeCount": len(wf.get("nodes") or []),
        "loopCount": len([n for n in (wf.get("nodes") or []) if n.get("type") == "loop_start"]),
        "isFavorite": wf.get("isFavorite", False),
        "basedOnWorkflowId": wf.get("basedOnWorkflowId"),
        "executionCount": _count_value(stats_row, "total"),
        "successCount": _count_value(stats_row, "success_count"),
        "failedCount": _count_value(stats_row, "failed_count"),
        "cancelledCount": _count_value(stats_row, "cancelled_count"),
        "latestExecution": {
            "id": latest_exec["id"],
            "status": latest_exec["status"],
            "startedAt": latest_exec["start_time"],
            "endedAt": latest_exec["end_time"],
            "durationMs": latest_exec["duration"],
        } if latest_exec else None,
        "createdAt": wf.get("createdAt", ""),
        "updatedAt": wf.get("updatedAt", ""),
    }


@router.get("/map")
def get_workflow_map(limit: int = 200, min_score: float = 0.5, edge_limit_per_node: int = 8):
    with _workflow_map_lock:
        return _build_workflow_map(limit, min_score, edge_limit_per_node)


@cache
def _restore_missing_workflow_edges() -> None:
    """旧库首次打开地图时补建索引。互不相似的工作流允许一直没有边。"""
    if db.conn.execute("SELECT 1 FROM workflow_similarity_edges LIMIT 1").fetchone():
        return
    for row in db.conn.execute("SELECT id FROM workflows").fetchall():
        with db.write_transaction() as conn:
            workflow_features.refresh_workflow_similarity_edges(conn, row["id"])


def _build_workflow_map(limit: int = 200, min_score: float = 0.5, edge_limit_per_node: int = 8):
    """返回实验地图数据：workflow 节点和相似关系边。"""
    rows = db.conn.execute(
        """
        SELECT id, json_data, fingerprint, based_on_workflow_id, feature_json, feature_version
        FROM workflows
        ORDER BY updated_at DESC, created_at DESC
        LIMIT ?
        """,
        (max(1, min(limit, 500)),),
    ).fetchall()
    features = {row["id"]: workflow_features.cached_workflow_feature(row) for row in rows}
    missing_features = [wf_id for wf_id, feature in features.items() if feature is None]
    if missing_features:
        with db.write_transaction() as conn:
            for wf_id in missing_features:
                features[wf_id] = workflow_features.ensure_workflow_feature(conn, wf_id)
    if len(rows) > 1:
        _restore_missing_workflow_edges()

    workflow_ids = {row["id"] for row in rows}
    nodes = []
    for row in rows:
        wf = _workflow_from_row(row)
        feature = features[wf["id"]]
        capabilities = feature.get("capabilities") or {}
        stats = _query_workflow_execution_stats(wf["id"])
        nodes.append({
            "id": wf["id"],
            "shortId": _short_workflow_id(wf["id"]),
            "name": wf.get("name", ""),
            "nodeCount": len(wf.get("nodes") or []),
            "loopCount": len([n for n in (wf.get("nodes") or []) if n.get("type") == "loop_start"]),
            "isFavorite": wf.get("isFavorite", False),
            "basedOnWorkflowId": wf.get("basedOnWorkflowId"),
            "executionCount": stats["executionCount"],
            "successCount": stats["successCount"],
            "failedCount": stats["failedCount"],
            "cancelledCount": stats["cancelledCount"],
            "latestExecution": stats["latestExecution"],
            "capabilities": capabilities,
            "createdAt": wf.get("createdAt", ""),
            "updatedAt": wf.get("updatedAt", ""),
        })

    edge_rows = db.conn.execute(
        """
        SELECT source_workflow_id, target_workflow_id, score, reason_json
        FROM workflow_similarity_edges
        WHERE source_workflow_id IN ({}) AND target_workflow_id IN ({}) AND score >= ?
        ORDER BY score DESC
        """.format(",".join("?" for _ in workflow_ids), ",".join("?" for _ in workflow_ids)),
        tuple(workflow_ids) + tuple(workflow_ids) + (max(0.0, min(min_score, 1.0)),),
    ).fetchall() if workflow_ids else []
    seen_pairs = set()
    degree_by_workflow_id = {workflow_id: 0 for workflow_id in workflow_ids}
    edges = []
    max_edges_per_node = max(1, min(edge_limit_per_node, 30))
    for row in edge_rows:
        pair = tuple(sorted((row["source_workflow_id"], row["target_workflow_id"])))
        if pair in seen_pairs:
            continue
        if degree_by_workflow_id.get(row["source_workflow_id"], 0) >= max_edges_per_node:
            continue
        if degree_by_workflow_id.get(row["target_workflow_id"], 0) >= max_edges_per_node:
            continue
        seen_pairs.add(pair)
        try:
            reasons = json.loads(row["reason_json"]) if row["reason_json"] else []
        except Exception:
            reasons = []
        edges.append({
            "source": row["source_workflow_id"],
            "target": row["target_workflow_id"],
            "score": round(float(row["score"] or 0), 3),
            "reasons": reasons,
        })
        degree_by_workflow_id[row["source_workflow_id"]] = degree_by_workflow_id.get(row["source_workflow_id"], 0) + 1
        degree_by_workflow_id[row["target_workflow_id"]] = degree_by_workflow_id.get(row["target_workflow_id"], 0) + 1

    return {"nodes": nodes, "edges": edges, "total": len(nodes)}


@router.get("/{id}")
def get_workflow(id: str):
    row = _workflow_row_by_id(id)
    if not row:
        raise HTTPException(status_code=404, detail=f"Workflow {id} not found")
    return _workflow_from_row(row)


@router.post("/{id}/name")
def update_workflow_name(id: str, body: dict):
    value = body.get("name")
    with db.write_transaction() as conn:
        row = conn.execute("SELECT json_data FROM workflows WHERE id = ?", (id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Workflow not found")
        if not isinstance(value, str) or not (name := value.strip()):
            raise HTTPException(status_code=400, detail="Workflow name is required")

        wf = json.loads(row["json_data"])
        now = utc_now_iso()
        wf.update(name=name, updatedAt=now)
        feature = workflow_features.build_workflow_feature(wf)
        conn.execute(
            "UPDATE workflows SET json_data = ?, feature_json = ?, feature_version = ?, updated_at = ? WHERE id = ?",
            (json.dumps(wf), json.dumps(feature, ensure_ascii=False), workflow_features.FEATURE_VERSION, now, id),
        )
        workflow_features.refresh_workflow_similarity_edges(conn, id)
    return {"id": id, "name": name, "updatedAt": now}


@router.post("/{id}/favorite")
def toggle_favorite(id: str):
    with db.write_transaction() as conn:
        row = conn.execute("SELECT json_data FROM workflows WHERE id = ?", (id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Workflow not found")
        wf = json.loads(row["json_data"])
        now = utc_now_iso()
        wf.update(isFavorite=not wf.get("isFavorite", False), updatedAt=now)
        conn.execute("UPDATE workflows SET json_data = ?, updated_at = ? WHERE id = ?", (json.dumps(wf), now, id))
    return {"id": id, "isFavorite": wf["isFavorite"]}
