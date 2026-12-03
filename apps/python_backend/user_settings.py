"""设置的读取、合并与持久化边界，供路由、执行和通知共用。"""

import json
from datetime import datetime, timezone
from sqlite3 import Connection

from database import db
from shared.contracts.settings import UserSettings


def normalize_user_settings(settings: dict | None) -> dict:
    return UserSettings.model_validate(settings or {}).model_dump(by_alias=True)


def _read_settings(conn: Connection, user: str, require_user: bool, profile_id: str | None = None) -> dict:
    row = conn.execute(
        "SELECT users.id, user_settings.settings_json FROM users "
        "LEFT JOIN user_settings ON user_settings.user = users.username WHERE users.username = ?",
        (user,),
    ).fetchone()
    if require_user and (row is None or (profile_id is not None and profile_id != row["id"])):
        raise LookupError("User not found")
    try:
        stored = json.loads(row["settings_json"]) if row and row["settings_json"] else {}
    except (TypeError, json.JSONDecodeError):
        stored = {}
    normalized = normalize_user_settings(stored if isinstance(stored, dict) else {})
    normalized["filePath"].update(individualName="", electrodeAreaCm2=None)
    return normalized


def load_user_settings(user: str, *, require_user: bool = False, profile_id: str | None = None) -> dict:
    return _read_settings(db.conn, user, require_user or profile_id is not None, profile_id)


def _merge_settings(settings: dict, patch: dict) -> dict:
    for section, values in patch.items():
        if section not in settings:
            raise ValueError(f"未知设置分组：{section}")
        if not isinstance(values, dict):
            raise ValueError(f"设置分组 {section} 必须是对象")
        unknown = set(values) - set(settings[section])
        if unknown:
            raise ValueError(f"未知设置字段：{section}.{sorted(unknown)[0]}")
        if section == "filePath" and "electrodeAreaCm2" not in values and any(
            key in values and values[key] != settings[section].get(key) for key in ("projectName", "individualName")
        ):
            settings[section]["electrodeAreaCm2"] = None
        settings[section].update(values)
    return normalize_user_settings(settings)


def save_user_settings(user: str, patch: dict, profile_id: str | None = None) -> dict:
    with db.write_transaction() as conn:
        settings = _read_settings(conn, user, require_user=True, profile_id=profile_id)
        normalized = _merge_settings(settings, patch)
        persisted = {**normalized, "filePath": {**normalized["filePath"], "individualName": "", "electrodeAreaCm2": None}}
        conn.execute(
            "INSERT INTO user_settings (user, settings_json, updated_at) VALUES (?, ?, ?) "
            "ON CONFLICT(user) DO UPDATE SET settings_json=excluded.settings_json, updated_at=excluded.updated_at",
            (user, json.dumps(persisted, ensure_ascii=False), datetime.now(timezone.utc).isoformat()),
        )
    return normalized
