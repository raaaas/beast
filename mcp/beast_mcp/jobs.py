"""SQLite track registry and single-worker job queue."""

from __future__ import annotations

import json
import queue
import sqlite3
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Callable

from .config import Config

SCHEMA = """
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, tool TEXT, track_id TEXT, state TEXT, progress REAL,
  message TEXT, result TEXT, created_at REAL, updated_at REAL
);
CREATE TABLE IF NOT EXISTS tracks (
  track_id TEXT PRIMARY KEY, path TEXT, title TEXT, artist TEXT, duration_s REAL,
  bpm REAL, key TEXT, status TEXT, created_at REAL
);
"""

Runner = Callable[[Callable[[float, str], None]], dict[str, Any]]


class JobManager:
    def __init__(self, config: Config, start_worker: bool = True):
        self.config = config
        self.path = config.jobs_db
        self._queue: queue.Queue[tuple[str, Runner] | None] = queue.Queue()
        self._lock = threading.Lock()
        config.ensure()
        with self._connect() as db:
            db.executescript(SCHEMA)
        self._mark_interrupted()
        self._worker: threading.Thread | None = None
        if start_worker:
            self._worker = threading.Thread(target=self._work, daemon=True, name="beast-jobs")
            self._worker.start()

    def _connect(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        return db

    def _mark_interrupted(self) -> None:
        now = time.time()
        with self._connect() as db:
            db.execute(
                "UPDATE jobs SET state='error', message='server restarted before job finished', updated_at=? "
                "WHERE state IN ('queued','running')",
                (now,),
            )

    def _update(self, job_id: str, **fields: Any) -> None:
        fields["updated_at"] = time.time()
        assignments = ", ".join(f"{key}=?" for key in fields)
        with self._lock, self._connect() as db:
            db.execute(f"UPDATE jobs SET {assignments} WHERE id=?", (*fields.values(), job_id))

    def submit(self, tool: str, track_id: str, runner: Runner) -> str:
        job_id = uuid.uuid4().hex[:16]
        now = time.time()
        with self._connect() as db:
            db.execute(
                "INSERT INTO jobs (id, tool, track_id, state, progress, message, result, created_at, updated_at) "
                "VALUES (?, ?, ?, 'queued', 0, 'queued', NULL, ?, ?)",
                (job_id, tool, track_id, now, now),
            )
        self._queue.put((job_id, runner))
        return job_id

    def _work(self) -> None:
        while True:
            item = self._queue.get()
            if item is None:
                return
            job_id, runner = item
            self._update(job_id, state="running", progress=0.01, message="running")
            try:
                result = runner(lambda progress, message: self._update(
                    job_id, progress=min(1.0, max(0.0, progress)), message=message
                ))
                self._update(
                    job_id, state="done", progress=1.0, message="done",
                    result=json.dumps(result, default=str),
                )
            except Exception as error:  # keep the worker alive
                self._update(job_id, state="error", message=str(error)[:1000])
            finally:
                self._queue.task_done()

    def status(self, job_id: str) -> dict[str, Any]:
        with self._connect() as db:
            row = db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        if row is None:
            return {"state": "error", "progress": 0, "message": "unknown job_id"}
        result = json.loads(row["result"]) if row["result"] else None
        return {
            "job_id": row["id"],
            "tool": row["tool"],
            "track_id": row["track_id"],
            "state": row["state"],
            "progress": row["progress"],
            "message": row["message"],
            "result": result,
        }

    def wait(self, job_id: str, timeout: float = 120.0) -> dict[str, Any]:
        end = time.time() + timeout
        while time.time() < end:
            status = self.status(job_id)
            if status["state"] in ("done", "error"):
                return status
            time.sleep(0.05)
        return self.status(job_id)

    def upsert_track(self, **track: Any) -> None:
        fields = ["track_id", "path", "title", "artist", "duration_s", "bpm", "key", "status"]
        values = [track.get(field) for field in fields]
        with self._lock, self._connect() as db:
            db.execute(
                "INSERT INTO tracks (track_id, path, title, artist, duration_s, bpm, key, status, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) "
                "ON CONFLICT(track_id) DO UPDATE SET path=excluded.path, title=excluded.title, "
                "artist=excluded.artist, duration_s=excluded.duration_s, bpm=excluded.bpm, "
                "key=excluded.key, status=excluded.status",
                (*values, time.time()),
            )

    def get_track(self, track_id: str) -> dict[str, Any] | None:
        with self._connect() as db:
            row = db.execute("SELECT * FROM tracks WHERE track_id=?", (track_id,)).fetchone()
        return dict(row) if row else None

    def list_tracks(self) -> list[dict[str, Any]]:
        with self._connect() as db:
            rows = db.execute("SELECT * FROM tracks ORDER BY created_at DESC").fetchall()
        return [dict(row) for row in rows]

    def track_work(self, track_id: str) -> Path:
        return self.config.work / track_id

    def close(self) -> None:
        self._queue.put(None)
        if self._worker:
            self._worker.join(timeout=2)
