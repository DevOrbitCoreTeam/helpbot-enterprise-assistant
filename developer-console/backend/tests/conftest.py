"""Shared pytest fixtures for the HelpBot Local Developer Console tests."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = Path(__file__).resolve().parents[3]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import ConsoleSettings, load_settings  # noqa: E402


@pytest.fixture
def test_settings(tmp_path: Path) -> ConsoleSettings:
    """Create isolated ConsoleSettings pointing to the real repo with temp logs dir."""
    settings = load_settings(
        repo_root=REPO_ROOT,
        port=9199,
        session_token="test-secret-console-token-12345",
    )
    settings.logs_dir = tmp_path / "logs"
    settings.logs_dir.mkdir(parents=True, exist_ok=True)
    return settings
