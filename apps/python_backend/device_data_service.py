"""
设备数据持久化服务
统一管理 Furnace 和 MFC 的历史数据、预设等。
所有 SQLite 操作在主进程完成，设备子进程只负责硬件通信。
"""
from time_utils import utc_now_iso
import json
import time
from datetime import datetime
from database import db
from devices.furnace.limits import validate_furnace_program_segments

RAW_SAMPLE_RETENTION_SECONDS = 30 * 24 * 60 * 60


# ============================================================
# 工具函数
# ============================================================

def to_db_timestamp(iso_string: str) -> int:
    """ISO 字符串 → Unix 时间戳（秒），用于数据库存储"""
    try:
        return int(datetime.fromisoformat(iso_string.replace('Z', '+00:00')).timestamp())
    except Exception:
        return int(time.time())


def from_db_timestamp(ts: int) -> str:
    """Unix 时间戳（秒）→ ISO 字符串，用于返回前端"""
    return datetime.utcfromtimestamp(ts).isoformat() + 'Z'


def _archive_sample(execution_id: str | None, timestamp: str, address: int | None, value: float, gas_type: str | None = None) -> None:
    if execution_id:
        db.conn.execute(
            "INSERT INTO execution_environment_samples (execution_id, timestamp, address, value, gas_type) "
            "VALUES (?, ?, ?, ?, ?)", (execution_id, timestamp, address, value, gas_type),
        )


def cleanup_old_raw_samples(table: str, timestamp_column: str = "timestamp") -> None:
    cutoff = int(time.time()) - RAW_SAMPLE_RETENTION_SECONDS
    db.conn.execute(f"DELETE FROM {table} WHERE {timestamp_column} < ?", (cutoff,))


def load_runtime_state(device: str) -> dict | None:
    """读取设备运行时最后一次持久化快照。

    该表只保存后端运行时状态，不保存串口对象、扫描 session 或未完成请求。
    """
    row = db.conn.execute(
        "SELECT state_json FROM device_runtime_state WHERE device = ?",
        (device,),
    ).fetchone()
    if not row:
        return None
    try:
        state = json.loads(row["state_json"])
    except (TypeError, json.JSONDecodeError):
        return None
    return state if isinstance(state, dict) else None


def save_runtime_state(device: str, state: dict) -> None:
    """原子替换设备运行时快照。"""
    updated_at = str(state.get("updatedAt") or utc_now_iso())
    db.conn.execute(
        """
        INSERT INTO device_runtime_state (device, state_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(device) DO UPDATE SET
          state_json = excluded.state_json,
          updated_at = excluded.updated_at
        """,
        (device, json.dumps(state, ensure_ascii=False), updated_at),
    )
    db.conn.commit()


def record_runtime_event(
    device: str,
    event_type: str,
    *,
    execution_id: str | None = None,
    from_status: str | None = None,
    to_status: str | None = None,
    payload: dict | None = None,
    occurred_at: str | None = None,
) -> None:
    """记录后端确认过的设备生命周期事件，不由前端写入。"""
    db.conn.execute(
        """
        INSERT INTO device_runtime_events
          (device, event_type, execution_id, from_status, to_status, payload_json, occurred_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            device,
            event_type,
            execution_id,
            from_status,
            to_status,
            json.dumps(payload or {}, ensure_ascii=False),
            occurred_at or utc_now_iso(),
        ),
    )
    db.conn.commit()


# ============================================================
# Furnace 数据服务
# ============================================================

class FurnaceDataService:
    """Furnace 预设 CRUD + 采样/事件写入与查询"""

    # ---------- 预设管理 ----------

    def list_presets(self) -> list:
        rows = db.conn.execute(
            "SELECT name, created_at, updated_at FROM furnace_presets"
        ).fetchall()
        return [{"name": r["name"], "createdAt": r["created_at"], "updatedAt": r["updated_at"]} for r in rows]

    def get_preset(self, name: str) -> dict:
        row = db.conn.execute(
            "SELECT * FROM furnace_presets WHERE name = ?", (name,)
        ).fetchone()
        if not row:
            return None
        return {
            "name": row["name"],
            "segments": json.loads(row["segments_json"]),
            "summary": row["summary"],
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
        }

    def create_preset(self, name: str, segments: list, summary: str = "") -> dict:
        if not isinstance(name, str) or not name.strip():
            raise ValueError("Preset name must be non-empty text")
        segments = validate_furnace_program_segments(segments)
        now = utc_now_iso()
        with db.write_transaction() as conn:
            cursor = conn.execute(
                "INSERT INTO furnace_presets (name, segments_json, summary, created_at, updated_at) VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT(name) DO NOTHING",
                (name, json.dumps(segments), summary, now, now),
            )
            if not cursor.rowcount:
                raise ValueError("Preset name already exists")
        return {"name": name, "segments": segments, "summary": summary, "createdAt": now, "updatedAt": now}

    def update_preset(self, name: str, segments: list) -> dict:
        segments = validate_furnace_program_segments(segments)
        now = utc_now_iso()
        cursor = db.conn.execute(
            "UPDATE furnace_presets SET segments_json = ?, updated_at = ? WHERE name = ?",
            (json.dumps(segments), now, name),
        )
        db.conn.commit()
        if cursor.rowcount == 0:
            return None
        return self.get_preset(name)

    def delete_preset(self, name: str) -> bool:
        cursor = db.conn.execute("DELETE FROM furnace_presets WHERE name = ?", (name,))
        db.conn.commit()
        return cursor.rowcount > 0

    def clone_preset(self, name: str, new_name: str) -> dict:
        src = self.get_preset(name)
        if not src:
            return None
        return self.create_preset(new_name, src["segments"], src.get("summary", ""))

    def segments_match(self, actual: list, expected: list) -> bool:
        """Compare the addressed preset segments against a full 1-27 device read."""

        actual_by_id = {int(segment.get("id", 0)): segment for segment in actual}
        return all(
            (current := actual_by_id.get(int(segment.get("id", 0)))) is not None
            and current.get("temperature") == segment.get("temperature")
            and current.get("time") == segment.get("time")
            for segment in expected
        )

    # ---------- 采样数据 ----------

    def add_sample(self, pv: float, sv: float, mv: float, status_code: int = 0,
                   segment: int = 0, segment_time: float = 0, segment_time_set: float = 0, *, timestamp: str | None = None, execution_id: str | None = None):
        timestamp = timestamp or utc_now_iso()
        ts = to_db_timestamp(timestamp)
        cleanup_old_raw_samples("furnace_metrics_recent")
        db.conn.execute(
            "INSERT OR IGNORE INTO furnace_metrics_recent (timestamp, pv, sv, mv, status_code, segment, segment_time, segment_time_set) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (ts, pv, sv, mv, status_code, segment, segment_time, segment_time_set),
        )
        _archive_sample(execution_id, timestamp, None, pv)
        db.conn.commit()

    def query_samples(self, from_ts: str = None, to_ts: str = None, limit: int = None, downsample: int = None) -> list:
        select_columns = "timestamp, pv, sv, mv, status_code, segment, segment_time, segment_time_set, tier"
        params = []
        conditions = []

        if from_ts:
            conditions.append("timestamp >= ?")
            params.append(to_db_timestamp(from_ts))
        if to_ts:
            conditions.append("timestamp <= ?")
            params.append(to_db_timestamp(to_ts))

        if conditions:
            where_clause = " WHERE " + " AND ".join(conditions)
        else:
            where_clause = ""

        total = None
        if limit and limit > 0:
            total_row = db.conn.execute(
                f"SELECT COUNT(*) AS total FROM furnace_history_view{where_clause}",
                params,
            ).fetchone()
            total = int(total_row["total"]) if total_row else 0

        if limit and limit > 0 and total and total > limit:
            # 长时间范围不能只截取最早的 limit 条；按完整范围均匀抽样，保留首尾点。
            step = max(1, (total + limit - 2) // max(1, limit - 1))
            sql = f"""
                SELECT {select_columns}
                FROM (
                    SELECT {select_columns},
                           ROW_NUMBER() OVER (ORDER BY timestamp ASC) AS rn,
                           COUNT(*) OVER () AS total_count
                    FROM furnace_history_view
                    {where_clause}
                )
                WHERE rn = 1 OR rn = total_count OR ((rn - 1) % ? = 0)
                ORDER BY timestamp ASC
            """
            query_params = [*params, step]
        else:
            sql = f"SELECT {select_columns} FROM furnace_history_view{where_clause} ORDER BY timestamp ASC"
            query_params = [*params]

        if limit and limit > 0 and not (total and total > limit):
            sql += " LIMIT ?"
            query_params.append(limit)

        rows = db.conn.execute(sql, query_params).fetchall()
        result = [
            {
                "timestamp": from_db_timestamp(r["timestamp"]),
                "pv": r["pv"],
                "sv": r["sv"],
                "mv": r["mv"],
                "statusCode": r["status_code"],
                "segment": r["segment"],
                "segmentTime": r["segment_time"],
                "segmentTimeSet": r["segment_time_set"],
                "tier": r["tier"],  # 0=recent, 1=archive(1min), 更多层级可扩展
            }
            for r in rows
        ]

        if downsample and downsample > 1:
            result = [r for i, r in enumerate(result) if i % downsample == 0]

        return result

    def query_activity_summary(self, from_ts: str = None, to_ts: str = None, slot_hours: int = 4) -> list:
        slot_hours = slot_hours if slot_hours and slot_hours > 0 else 4
        slot_hours = max(1, min(24, int(slot_hours)))
        conditions = []
        params = []

        if from_ts:
            conditions.append("timestamp >= ?")
            params.append(to_db_timestamp(from_ts))
        if to_ts:
            conditions.append("timestamp <= ?")
            params.append(to_db_timestamp(to_ts))

        where_clause = " WHERE " + " AND ".join(conditions) if conditions else ""
        sql = f"""
            WITH ordered AS (
                SELECT
                    timestamp,
                    pv,
                    status_code,
                    date(timestamp, 'unixepoch', 'localtime') AS day_key,
                    CAST(CAST(strftime('%H', timestamp, 'unixepoch', 'localtime') AS INTEGER) / ? AS INTEGER) AS slot_index,
                    LEAD(timestamp) OVER (ORDER BY timestamp ASC) AS next_timestamp,
                    LEAD(date(timestamp, 'unixepoch', 'localtime')) OVER (ORDER BY timestamp ASC) AS next_day_key
                FROM furnace_history_view
                {where_clause}
            )
            SELECT
                day_key,
                slot_index,
                COUNT(*) AS sample_count,
                MAX(pv) AS max_temperature,
                SUM(
                    CASE
                        WHEN status_code = 0
                             AND next_timestamp IS NOT NULL
                             AND next_day_key = day_key
                             AND next_timestamp - timestamp > 0
                             AND next_timestamp - timestamp <= 3600
                        THEN (next_timestamp - timestamp) * 1000
                        ELSE 0
                    END
                ) AS running_ms
            FROM ordered
            GROUP BY day_key, slot_index
            ORDER BY day_key ASC, slot_index ASC
        """
        rows = db.conn.execute(sql, [slot_hours, *params]).fetchall()
        return [
            {
                "day": row["day_key"],
                "slotIndex": int(row["slot_index"]),
                "count": int(row["sample_count"] or 0),
                "maxTemperature": row["max_temperature"],
                "runningMs": int(row["running_ms"] or 0),
            }
            for row in rows
        ]

# ============================================================
# MFC 数据服务
# ============================================================

class MfcDataService:
    """MFC 流量采样写入与查询"""

    def add_flow_sample(self, address: int, flow_sccm: float, flow_percent: float = 0,
                        digital_setpoint_percent: float = 0, active_setpoint_percent: float = 0, *, gas_type: str | None = None,
                        timestamp: str | None = None, execution_id: str | None = None):
        timestamp = timestamp or utc_now_iso()
        ts = to_db_timestamp(timestamp)
        cleanup_old_raw_samples("mfc_samples")
        db.conn.execute(
            "INSERT INTO mfc_samples (timestamp, address, flow_sccm, flow_percent, setpoint, active_setpoint) VALUES (?, ?, ?, ?, ?, ?)",
            (ts, address, flow_sccm, flow_percent, digital_setpoint_percent, active_setpoint_percent),
        )
        _archive_sample(execution_id, timestamp, address, flow_sccm, gas_type)
        db.conn.commit()

    def query_flow_history(self, device_address: int = None, from_ts: str = None,
                           to_ts: str = None, limit: int = None, downsample: int = None) -> dict:
        sql = "SELECT timestamp, address, flow_sccm, flow_percent, setpoint as digital_setpoint_percent, active_setpoint as active_setpoint_percent FROM mfc_samples"
        conditions = []
        params = []

        if device_address is not None:
            conditions.append("address = ?")
            params.append(device_address)
        if from_ts:
            conditions.append("timestamp >= ?")
            params.append(to_db_timestamp(from_ts))
        if to_ts:
            conditions.append("timestamp <= ?")
            params.append(to_db_timestamp(to_ts))

        if conditions:
            sql += " WHERE " + " AND ".join(conditions)

        sql += " ORDER BY timestamp ASC"

        if limit and limit > 0:
            sql += " LIMIT ?"
            params.append(limit)

        rows = db.conn.execute(sql, params).fetchall()
        samples = [
            {
                "timestamp": from_db_timestamp(r["timestamp"]),
                "address": r["address"],
                "flowSccm": r["flow_sccm"],
                "flowPercent": r["flow_percent"],
                "digitalSetpointPercent": r["digital_setpoint_percent"],
                "activeSetpointPercent": r["active_setpoint_percent"],
            }
            for r in rows
        ]

        if downsample and downsample > 1:
            samples = [r for i, r in enumerate(samples) if i % downsample == 0]

        return {"samples": samples, "total": len(rows), "queryInfo": {"address": device_address}}


# 单例
furnace_data = FurnaceDataService()
mfc_data = MfcDataService()
