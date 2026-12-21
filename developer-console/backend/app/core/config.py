"""Configuration and path resolution for the HelpBot Local Developer Console."""

from __future__ import annotations

import json
import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class ConsoleSettings:
    """Runtime settings for the local-only Developer Console controller."""

    repo_root: Path
    console_root: Path
    frontend_dir: Path
    config_file: Path
    logs_dir: Path
    host: str = "127.0.0.1"
    port: int = 9100
    session_token: str = field(default_factory=lambda: secrets.token_urlsafe(32))
    max_log_entries: int = 5000
    max_error_entries: int = 500
    services_config: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        # Security invariant: never allow binding to non-loopback interfaces.
        if self.host not in ("127.0.0.1", "localhost"):
            raise ValueError(f"Refusing to bind Developer Console to non-loopback host: {self.host}")
        self.logs_dir.mkdir(parents=True, exist_ok=True)
        if not self.services_config and self.config_file.is_file():
            self.services_config = json.loads(self.config_file.read_text(encoding="utf-8"))

    @property
    def service_definitions(self) -> list[dict[str, Any]]:
        return list(self.services_config.get("services", []))

    def get_service_definition(self, service_id: str) -> dict[str, Any] | None:
        for svc in self.service_definitions:
            if svc.get("id") == service_id:
                return svc
        return None


def load_settings(
    *,
    repo_root: Path | None = None,
    port: int | None = None,
    session_token: str | None = None,
) -> ConsoleSettings:
    """Resolve repository paths and build ConsoleSettings."""
    if repo_root is None:
        # developer-console/backend/app/core/config.py -> repo root is 5 parents up
        repo_root = Path(__file__).resolve().parents[4]
    repo_root = repo_root.resolve()
    console_root = repo_root / "developer-console"
    frontend_dir = console_root / "frontend"
    config_file = console_root / "config" / "services.json"
    logs_dir = console_root / "logs"

    resolved_port = port or int(os.environ.get("DEV_CONSOLE_PORT", "9100"))
    resolved_token = session_token or os.environ.get("DEV_CONSOLE_TOKEN") or secrets.token_urlsafe(32)

    return ConsoleSettings(
        repo_root=repo_root,
        console_root=console_root,
        frontend_dir=frontend_dir,
        config_file=config_file,
        logs_dir=logs_dir,
        host="127.0.0.1",
        port=resolved_port,
        session_token=resolved_token,
    )
