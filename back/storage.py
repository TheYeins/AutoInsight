"""SQLite storage for sessions, agent results, discussion, final results, Q&A."""
from __future__ import annotations
import json
import os
import sqlite3
import threading
from datetime import datetime
from typing import Any

DB_PATH = os.environ.get("QUAL_DB", os.path.join(os.path.dirname(__file__), "qual.db"))
_lock = threading.Lock()


def _conn() -> sqlite3.Connection:
    c = sqlite3.connect(DB_PATH, check_same_thread=False)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("PRAGMA foreign_keys=ON")
    return c


def init_db() -> None:
    with _lock, _conn() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            created_at TEXT NOT NULL,
            provider TEXT NOT NULL,
            model_label TEXT NOT NULL,
            model_id TEXT NOT NULL,
            file_name TEXT NOT NULL,
            status TEXT NOT NULL,
            error TEXT
        );
        CREATE TABLE IF NOT EXISTS raw_data (
            session_id TEXT NOT NULL,
            idx INTEGER NOT NULL,
            speaker TEXT,
            text TEXT NOT NULL,
            PRIMARY KEY (session_id, idx)
        );
        CREATE TABLE IF NOT EXISTS agent_results (
            session_id TEXT NOT NULL,
            hat TEXT NOT NULL,
            step INTEGER NOT NULL,
            payload TEXT NOT NULL,
            created_at TEXT NOT NULL,
            PRIMARY KEY (session_id, hat, step)
        );
        CREATE TABLE IF NOT EXISTS discussion (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            round INTEGER NOT NULL,
            hat TEXT NOT NULL,
            text TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS final_result (
            session_id TEXT PRIMARY KEY,
            payload TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS qa (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL,
            role TEXT NOT NULL,
            text TEXT NOT NULL,
            citations TEXT,
            created_at TEXT NOT NULL
        );
        """)


def _now() -> str:
    return datetime.utcnow().isoformat()


def create_session(sid: str, provider: str, model_label: str, model_id: str, file_name: str, raw: list[dict]) -> None:
    with _lock, _conn() as c:
        c.execute(
            "INSERT INTO sessions (id, created_at, provider, model_label, model_id, file_name, status) VALUES (?,?,?,?,?,?,?)",
            (sid, _now(), provider, model_label, model_id, file_name, "pending"),
        )
        for i, row in enumerate(raw, start=1):
            c.execute(
                "INSERT INTO raw_data (session_id, idx, speaker, text) VALUES (?,?,?,?)",
                (sid, i, row.get("speaker"), row["text"]),
            )


def set_status(sid: str, status: str, error: str | None = None) -> None:
    with _lock, _conn() as c:
        c.execute("UPDATE sessions SET status=?, error=? WHERE id=?", (status, error, sid))


def get_session(sid: str) -> dict | None:
    with _lock, _conn() as c:
        row = c.execute("SELECT * FROM sessions WHERE id=?", (sid,)).fetchone()
        if not row:
            return None
        return dict(row)


def get_raw(sid: str) -> list[dict]:
    with _lock, _conn() as c:
        rows = c.execute(
            "SELECT idx, speaker, text FROM raw_data WHERE session_id=? ORDER BY idx", (sid,)
        ).fetchall()
        return [dict(r) for r in rows]


def save_agent_result(sid: str, hat: str, step: int, payload: dict) -> None:
    with _lock, _conn() as c:
        c.execute(
            "INSERT OR REPLACE INTO agent_results (session_id, hat, step, payload, created_at) VALUES (?,?,?,?,?)",
            (sid, hat, step, json.dumps(payload, ensure_ascii=False), _now()),
        )


def get_agent_results(sid: str) -> list[dict]:
    with _lock, _conn() as c:
        rows = c.execute(
            "SELECT hat, step, payload FROM agent_results WHERE session_id=? ORDER BY step, hat", (sid,)
        ).fetchall()
        return [{"hat": r["hat"], "step": r["step"], "payload": json.loads(r["payload"])} for r in rows]


def save_discussion(sid: str, round_num: int, hat: str, text: str) -> int:
    with _lock, _conn() as c:
        cur = c.execute(
            "INSERT INTO discussion (session_id, round, hat, text, created_at) VALUES (?,?,?,?,?)",
            (sid, round_num, hat, text, _now()),
        )
        return cur.lastrowid


def get_discussion(sid: str) -> list[dict]:
    with _lock, _conn() as c:
        rows = c.execute(
            "SELECT round, hat, text, created_at FROM discussion WHERE session_id=? ORDER BY id", (sid,)
        ).fetchall()
        return [dict(r) for r in rows]


def save_final(sid: str, payload: dict) -> None:
    with _lock, _conn() as c:
        c.execute(
            "INSERT OR REPLACE INTO final_result (session_id, payload, created_at) VALUES (?,?,?)",
            (sid, json.dumps(payload, ensure_ascii=False), _now()),
        )


def get_final(sid: str) -> dict | None:
    with _lock, _conn() as c:
        row = c.execute("SELECT payload FROM final_result WHERE session_id=?", (sid,)).fetchone()
        if not row:
            return None
        return json.loads(row["payload"])


def save_qa(sid: str, role: str, text: str, citations: list[int] | None = None) -> None:
    with _lock, _conn() as c:
        c.execute(
            "INSERT INTO qa (session_id, role, text, citations, created_at) VALUES (?,?,?,?,?)",
            (sid, role, text, json.dumps(citations or []), _now()),
        )


def get_qa(sid: str) -> list[dict]:
    with _lock, _conn() as c:
        rows = c.execute(
            "SELECT role, text, citations, created_at FROM qa WHERE session_id=? ORDER BY id", (sid,)
        ).fetchall()
        return [
            {"role": r["role"], "text": r["text"], "citations": json.loads(r["citations"] or "[]"), "created_at": r["created_at"]}
            for r in rows
        ]
