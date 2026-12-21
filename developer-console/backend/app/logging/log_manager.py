"""Thread-safe, secret-masked ring-buffer log manager with WebSocket pub/sub."""

from __future__ import annotations

import asyncio
import re
import threading
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.models import LogEntry, LogLevel
from app.security.masking import mask_secrets

_ERROR_RE = re.compile(
    r"\b(error|exception|traceback|fatal|failed|eaddrinuse|enoent|p1001|p3009|err_)\b",
    re.IGNORECASE,
)
_WARN_RE = re.compile(r"\b(warn|warning|deprecated|retry|timeout|busy)\b", re.IGNORECASE)
_DEBUG_RE = re.compile(r"\b(debug|trace)\b", re.IGNORECASE)


def infer_log_level(message: str, is_stderr: bool = False) -> LogLevel:
    if _ERROR_RE.search(message):
        return LogLevel.ERROR
    if _WARN_RE.search(message):
        return LogLevel.WARNING
    if _DEBUG_RE.search(message):
        return LogLevel.DEBUG
    if is_stderr and message.strip():
        return LogLevel.WARNING
    return LogLevel.INFO


class LogManager:
    """Stores masked logs with bounded retention and pushes real-time events to WebSockets."""

    def __init__(self, logs_dir: Path, max_entries: int = 5000) -> None:
        self.logs_dir = logs_dir
        self.logs_dir.mkdir(parents=True, exist_ok=True)
        self.log_file = self.logs_dir / "console.log"
        self.max_entries = max(100, max_entries)
        self._buffer: deque[LogEntry] = deque(maxlen=self.max_entries)
        self._lock = threading.Lock()
        self._next_id = 1
        self._subscribers: set[tuple[asyncio.AbstractEventLoop, asyncio.Queue[dict[str, Any]]]] = set()

    def subscribe(self, loop: asyncio.AbstractEventLoop) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=500)
        with self._lock:
            self._subscribers.add((loop, queue))
        return queue

    def unsubscribe(self, loop: asyncio.AbstractEventLoop, queue: asyncio.Queue[dict[str, Any]]) -> None:
        with self._lock:
            self._subscribers.discard((loop, queue))

    def broadcast_event(self, event_type: str, payload: dict[str, Any]) -> None:
        event = {"type": event_type, "data": payload}
        with self._lock:
            subscribers = list(self._subscribers)
        for loop, queue in subscribers:
            if loop.is_closed():
                continue
            try:
                loop.call_soon_threadsafe(self._enqueue_nowait, queue, event)
            except RuntimeError:
                pass

    @staticmethod
    def _enqueue_nowait(queue: asyncio.Queue[dict[str, Any]], event: dict[str, Any]) -> None:
        if queue.full():
            try:
                queue.get_nowait()
            except asyncio.QueueEmpty:
                pass
        try:
            queue.put_nowait(event)
        except asyncio.QueueFull:
            pass

    def append(
        self,
        service: str,
        message: str,
        *,
        level: LogLevel | None = None,
        is_stderr: bool = False,
    ) -> LogEntry:
        clean_msg = mask_secrets(message.rstrip("\r\n"))
        resolved_level = level or infer_log_level(clean_msg, is_stderr=is_stderr)
        timestamp = datetime.now(timezone.utc).isoformat()

        with self._lock:
            entry = LogEntry(
                id=self._next_id,
                timestamp=timestamp,
                service=service,
                level=resolved_level,
                message=clean_msg,
            )
            self._next_id += 1
            self._buffer.append(entry)

        try:
            with self.log_file.open("a", encoding="utf-8") as fh:
                fh.write(f"[{entry.timestamp}] [{entry.level.value}] [{entry.service}] {entry.message}\n")
        except OSError:
            pass

        self.broadcast_event("log", entry.model_dump())
        return entry

    def query(
        self,
        *,
        service: str | None = None,
        level: str | None = None,
        search: str | None = None,
        limit: int = 500,
    ) -> list[LogEntry]:
        with self._lock:
            items = list(self._buffer)

        if service and service.lower() != "all":
            items = [e for e in items if e.service.lower() == service.lower()]
        if level and level.upper() != "ALL":
            items = [e for e in items if e.level.value == level.upper()]
        if search:
            needle = search.lower()
            items = [e for e in items if needle in e.message.lower() or needle in e.service.lower()]

        if limit > 0:
            items = items[-limit:]
        return items

    def latest_error(self) -> LogEntry | None:
        with self._lock:
            for entry in reversed(self._buffer):
                if entry.level == LogLevel.ERROR:
                    return entry
        return None

    def clear(self) -> None:
        with self._lock:
            self._buffer.clear()
        self.broadcast_event("logs_cleared", {})

    def export_text(self, *, service: str | None = None, level: str | None = None) -> str:
        entries = self.query(service=service, level=level, limit=self.max_entries)
        return "\n".join(
            f"[{e.timestamp}] [{e.level.value}] [{e.service}] {e.message}" for e in entries
        )
