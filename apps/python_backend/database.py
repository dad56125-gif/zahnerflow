"""本地 SQLite 连接与计数器；结构和迁移统一由 database_schema 管理。"""

from __future__ import annotations

import os
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

from database_schema import migrate


BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent.parent
DATA_DIR = Path(os.getenv("ZAHNERFLOW_DATA_DIR", PROJECT_ROOT / "data")).resolve()
DB_PATH = DATA_DIR / "app.db"


class Database:
    def __init__(self, path: Path = DB_PATH) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self.path = path
        self.conn = self._connect()
        self.conn.execute("PRAGMA journal_mode=WAL")
        try:
            self.schema_version = migrate(self.conn)
        except Exception:
            self.conn.close()
            raise

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys=ON")
        return conn

    @contextmanager
    def write_transaction(self):
        with closing(self._connect()) as conn, conn:
            conn.execute("BEGIN IMMEDIATE")
            yield conn


def get_next_counter(conn: sqlite3.Connection, key: str) -> int:
    conn.execute(
        "INSERT INTO counters (key, value) VALUES (?, 1) "
        "ON CONFLICT(key) DO UPDATE SET value = value + 1",
        (key,),
    )
    row = conn.execute("SELECT value FROM counters WHERE key = ?", (key,)).fetchone()
    return int(row["value"])


db = Database()
