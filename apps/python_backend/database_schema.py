"""数据库结构与版本迁移。列定义统一维护于 TABLES。"""

import sqlite3
from datetime import datetime, timezone
from math import ceil, floor

SCHEMA_VERSION = 7

TABLES: dict[str, tuple[str, ...]] = {
    'workflows': (
        'id TEXT PRIMARY KEY',
        'json_data TEXT NOT NULL',
        'fingerprint TEXT',
        'based_on_workflow_id TEXT',
        'feature_json TEXT',
        'feature_version INTEGER',
        'created_at TEXT',
        'updated_at TEXT',
    ),
    'counters': (
        'key TEXT PRIMARY KEY',
        'value INTEGER',
    ),
    'executions': (
        'id TEXT PRIMARY KEY',
        'workflow_id TEXT',
        'status TEXT',
        'start_time TEXT',
        'end_time TEXT',
        'duration INTEGER',
        'error TEXT',
        'logs_json TEXT',
        'workflow_snapshot TEXT',
        'path_config TEXT',
        'environment_snapshot TEXT',
        'summary_metrics TEXT',
    ),
    'execution_steps': (
        'id INTEGER PRIMARY KEY AUTOINCREMENT',
        'execution_id TEXT NOT NULL',
        'original_index INTEGER',
        'unrolled_index INTEGER',
        'node_id TEXT',
        'node_type TEXT',
        'status TEXT',
        'params TEXT',
        'params_hash TEXT',
        'iteration_path TEXT',
        'block_path TEXT',
        'estimated_seconds REAL',
        'eta_source TEXT',
        'actual_seconds REAL',
        'result TEXT',
        'error TEXT',
        'started_at TEXT',
        'ended_at TEXT',
    ),
    'execution_environment_samples': (
        'execution_id TEXT NOT NULL REFERENCES executions(id) ON DELETE CASCADE',
        'timestamp TEXT NOT NULL',
        'address INTEGER',
        'gas_type TEXT',
        'value REAL NOT NULL',
    ),
    'node_duration_estimates': (
        'id INTEGER PRIMARY KEY AUTOINCREMENT',
        'node_type TEXT NOT NULL',
        'params_hash TEXT NOT NULL',
        'params_json TEXT NOT NULL',
        'sample_count INTEGER NOT NULL DEFAULT 0',
        'average_seconds REAL NOT NULL DEFAULT 0',
        'min_seconds REAL',
        'max_seconds REAL',
        'last_seconds REAL',
        'updated_at TEXT',
        'UNIQUE(node_type, params_hash)',
    ),
    'workflow_similarity_edges': (
        'source_workflow_id TEXT NOT NULL',
        'target_workflow_id TEXT NOT NULL',
        'score REAL NOT NULL',
        'reason_json TEXT',
        'updated_at TEXT',
        'PRIMARY KEY (source_workflow_id, target_workflow_id)',
    ),
    'execution_artifacts': (
        'id INTEGER PRIMARY KEY AUTOINCREMENT',
        'execution_id TEXT NOT NULL',
        'node_id TEXT',
        'file_type TEXT',
        'file_path TEXT',
        'metadata TEXT',
        'created_at TEXT',
    ),
    'execution_warnings': (
        'id INTEGER PRIMARY KEY AUTOINCREMENT',
        'execution_id TEXT NOT NULL',
        'warning_type TEXT',
        'message TEXT',
        'metadata TEXT',
        'created_at TEXT',
    ),
    'files': (
        'id TEXT PRIMARY KEY',
        'user TEXT',
        'project_name TEXT',
        'individual_name TEXT',
        'test_type TEXT',
        'base_path TEXT',
        'dir_path TEXT',
        'filename TEXT',
        'created_at TEXT',
    ),
    'users': (
        'id TEXT PRIMARY KEY',
        'username TEXT UNIQUE NOT NULL',
        'email TEXT',
        'created_at TEXT NOT NULL',
    ),
    'serial_port_bindings': (
        'device TEXT PRIMARY KEY',
        'adapter_id TEXT NOT NULL UNIQUE',
    ),
    'user_settings': (
        'user TEXT PRIMARY KEY',
        'settings_json TEXT NOT NULL',
        'updated_at TEXT',
    ),
    'furnace_presets': (
        'name TEXT PRIMARY KEY',
        'segments_json TEXT',
        'summary TEXT',
        'created_at TEXT',
        'updated_at TEXT',
    ),
    'furnace_metrics_recent': (
        'timestamp INTEGER PRIMARY KEY',
        'pv REAL',
        'sv REAL',
        'mv REAL',
        'status_code INTEGER',
        'segment INTEGER',
        'segment_time REAL',
        'segment_time_set REAL',
    ),
    'furnace_metrics_archive': (
        'timestamp INTEGER PRIMARY KEY',
        'pv REAL',
        'tier INTEGER DEFAULT 1',
    ),
    'mfc_samples': (
        'timestamp INTEGER',
        'address INTEGER NOT NULL',
        'flow_sccm REAL',
        'flow_percent REAL',
        'setpoint REAL',
        'active_setpoint REAL',
    ),
    'device_runtime_state': (
        'device TEXT PRIMARY KEY',
        'state_json TEXT NOT NULL',
        'updated_at TEXT NOT NULL',
    ),
    'device_runtime_events': (
        'id INTEGER PRIMARY KEY AUTOINCREMENT',
        'device TEXT NOT NULL',
        'event_type TEXT NOT NULL',
        'execution_id TEXT',
        'from_status TEXT',
        'to_status TEXT',
        'payload_json TEXT',
        'occurred_at TEXT NOT NULL',
    ),
}

SCHEMA_OBJECTS = (
    'CREATE INDEX IF NOT EXISTS idx_execution_environment_time ON execution_environment_samples(execution_id, address, timestamp)',
    """CREATE VIEW IF NOT EXISTS furnace_history_view AS
       SELECT timestamp, pv, sv, mv, status_code, segment, segment_time, segment_time_set, 0 AS tier
       FROM furnace_metrics_recent
       UNION ALL
       SELECT timestamp, pv, NULL, NULL, NULL, NULL, NULL, NULL, tier
       FROM furnace_metrics_archive""",
    'CREATE INDEX IF NOT EXISTS idx_executions_workflow_id ON executions(workflow_id)',
    'CREATE INDEX IF NOT EXISTS idx_execution_steps_execution_id ON execution_steps(execution_id)',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_execution_steps_identity ON execution_steps(execution_id, unrolled_index)',
    'CREATE INDEX IF NOT EXISTS idx_node_duration_estimates_lookup ON node_duration_estimates(node_type, params_hash)',
    'CREATE INDEX IF NOT EXISTS idx_workflow_similarity_source ON workflow_similarity_edges(source_workflow_id, score DESC)',
    'CREATE INDEX IF NOT EXISTS idx_workflow_similarity_target ON workflow_similarity_edges(target_workflow_id)',
    'CREATE INDEX IF NOT EXISTS idx_execution_artifacts_execution_id ON execution_artifacts(execution_id)',
    'CREATE INDEX IF NOT EXISTS idx_execution_warnings_execution_id ON execution_warnings(execution_id)',
    'CREATE INDEX IF NOT EXISTS idx_furnace_recent_time ON furnace_metrics_recent(timestamp)',
    'CREATE INDEX IF NOT EXISTS idx_mfc_samples_time_address ON mfc_samples(timestamp, address)',
    'CREATE INDEX IF NOT EXISTS idx_device_runtime_events_device_time ON device_runtime_events(device, occurred_at)',
    'CREATE INDEX IF NOT EXISTS idx_workflows_fingerprint ON workflows(fingerprint)',
)


def migrate(connection: sqlite3.Connection) -> int:
    """在一个事务中升级数据库。"""
    version = connection.execute("PRAGMA user_version").fetchone()[0]
    if version > SCHEMA_VERSION:
        raise RuntimeError(f"数据库版本 {version} 高于应用支持的 {SCHEMA_VERSION}")
    if version == SCHEMA_VERSION:
        return version
    connection.execute("BEGIN IMMEDIATE")
    try:
        connection.execute("DROP VIEW IF EXISTS furnace_history_view")
        if version < 2:
            connection.execute("DROP INDEX IF EXISTS idx_furnace_events_time")
            connection.execute("DROP TABLE IF EXISTS hooks")
            connection.execute("DROP TABLE IF EXISTS furnace_events")
        for table, definitions in TABLES.items():
            connection.execute(f"CREATE TABLE IF NOT EXISTS {table} ({', '.join(definitions)})")
            columns = {row[1] for row in connection.execute(f"PRAGMA table_info({table})")}
            for definition in definitions:
                name = definition.split()[0]
                if name.startswith(("UNIQUE", "PRIMARY", "FOREIGN", "CHECK")) or name in columns:
                    continue
                # 既有版本允许补齐可空列或有默认值的列；不猜测缺失主键/必填数据。
                if "PRIMARY KEY" in definition or "UNIQUE" in definition or ("NOT NULL" in definition and "DEFAULT" not in definition):
                    raise RuntimeError(f"无法无损补齐 {table}.{name}，请检查数据库来源")
                connection.execute(f"ALTER TABLE {table} ADD COLUMN {definition}")
        # 必须在补列之后创建索引，旧库可能尚无被索引的新字段。
        for statement in SCHEMA_OBJECTS:
            connection.execute(statement)
        if version < 4:
            # 旧版恢复为执行和活动工步写入了相同的重启时刻。
            reason = "RUNTIME_RESTARTED: 后端重启，上一进程中的执行无法继续"
            connection.execute(
                "UPDATE execution_steps SET ended_at = NULL WHERE status = 'failed' AND error = ? "
                "AND actual_seconds IS NULL AND (execution_id, ended_at) IN "
                "(SELECT id, end_time FROM executions WHERE status = 'failed' AND error = ?)",
                (reason, reason),
            )
            connection.execute(
                "UPDATE executions SET end_time = NULL, duration = NULL WHERE status = 'failed' AND error = ?",
                (reason,),
            )
        if version < 3:
            _backfill_environment(connection)
        if version < 5:
            _recover_unnamed_presets(connection)
        connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    return SCHEMA_VERSION


def _recover_unnamed_presets(connection: sqlite3.Connection) -> None:
    rows = connection.execute("SELECT rowid, name FROM furnace_presets ORDER BY rowid").fetchall()
    names = {name for _, name in rows}
    number = 1
    for rowid, name in rows:
        if name and name.strip():
            continue
        while (replacement := f"未命名预设 {number}") in names:
            number += 1
        connection.execute("UPDATE furnace_presets SET name = ? WHERE rowid = ?", (replacement, rowid))
        number += 1

def _backfill_environment(connection: sqlite3.Connection) -> None:
    """旧设备历史只精确到秒，仅回填有明确起止时刻的执行。"""
    runs = connection.execute("SELECT id, start_time, end_time FROM executions WHERE start_time IS NOT NULL AND end_time IS NOT NULL")
    for execution_id, start, end in runs:
        try:
            lower, upper = (datetime.fromisoformat(stamp) for stamp in (start, end))
        except (TypeError, ValueError):
            continue
        since = ceil((lower if lower.tzinfo else lower.replace(tzinfo=timezone.utc)).timestamp())
        until = floor((upper if upper.tzinfo else upper.replace(tzinfo=timezone.utc)).timestamp())
        for table, address, value in (
            ("furnace_metrics_recent", "NULL", "pv"),
            ("mfc_samples", "address", "flow_sccm"),
        ):
            connection.execute(f"""
                INSERT INTO execution_environment_samples (execution_id, timestamp, address, value)
                SELECT ?, strftime('%Y-%m-%dT%H:%M:%f000Z', timestamp, 'unixepoch'), {address}, {value}
                FROM {table} WHERE timestamp BETWEEN ? AND ? AND {value} IS NOT NULL
            """, (execution_id, since, until))
