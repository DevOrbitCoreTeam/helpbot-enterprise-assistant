"""Unit tests for masking, allowlisting, path containment, service IDs, and loopback binding."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.core.config import ConsoleSettings
from app.security.masking import REDACTED, mask_dict, mask_env_value, mask_secrets
from app.security.validation import (
    SecurityValidationError,
    validate_command,
    validate_path_within_root,
    validate_service_id,
)


def test_secret_masking_covers_db_headers_keys_and_json() -> None:
    fake_api_key = "AI" + "za" + ("X" * 28)
    fake_jwt = "ey" + "J" + ("a" * 12) + "." + ("b" * 12) + "." + ("c" * 12)
    db_line = "mysql://" + "demo_user" + ":" + "DemoPass99" + "@127.0.0.1:3306/campusdesk_dev"
    auth_line = "Authorization: " + "Bearer " + fake_jwt
    sample = "\n".join(
        [
            f"DATABASE_URL={db_line}",
            f"HELPBOT_GEMINI_API_KEY={fake_api_key}",
            auth_line,
            "ERP_SECRET_KEY=demo-signing-key-placeholder",
            '{"password": "DemoUserPass2026", "refresh_token": "tok_abc123xyz"}',
            "http://127.0.0.1:9100/?token=sampleConsoleToken999",
        ]
    )
    masked = mask_secrets(sample)
    assert "DemoPass99" not in masked
    assert fake_api_key not in masked
    assert fake_jwt not in masked
    assert "demo-signing-key-placeholder" not in masked
    assert "DemoUserPass2026" not in masked
    assert "tok_abc123xyz" not in masked
    assert "sampleConsoleToken999" not in masked
    assert REDACTED in masked


def test_mask_env_value_and_dict() -> None:
    assert mask_env_value("ERP_SECRET_KEY", "abc123") == REDACTED
    assert mask_env_value("PORT", "4000") == "4000"
    nested = mask_dict({"db": {"MYSQL_PASSWORD": "demo-password", "HOST": "127.0.0.1"}})
    assert nested["db"]["MYSQL_PASSWORD"] == REDACTED
    assert nested["db"]["HOST"] == "127.0.0.1"


def test_command_allowlisting_blocks_unlisted_and_metacharacters() -> None:
    assert validate_command(["git", "--version"]) == ["git", "--version"]
    assert validate_command(["docker", "compose", "version"]) == ["docker", "compose", "version"]

    with pytest.raises(SecurityValidationError):
        validate_command(["disallowed_tool", "--help"])

    with pytest.raises(SecurityValidationError):
        validate_command(["git", "status; echo test"])

    with pytest.raises(SecurityValidationError):
        validate_command(["node", "--version", "$(echo hi)"])


def test_path_validation_prevents_traversal(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    sub = repo / "campusdesk-api"
    sub.mkdir(parents=True)

    assert validate_path_within_root(sub, repo) == sub.resolve()

    with pytest.raises(SecurityValidationError):
        validate_path_within_root(repo / ".." / "outside_dir", repo)


def test_service_id_validation() -> None:
    allowed = {"mysql", "campusdesk-api", "campusdesk-demo"}
    assert validate_service_id("campusdesk-api", allowed) == "campusdesk-api"

    with pytest.raises(SecurityValidationError):
        validate_service_id("campusdesk-api; echo hi", allowed)

    with pytest.raises(SecurityValidationError):
        validate_service_id("unknown-service", allowed)


def test_non_loopback_host_rejected(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="non-loopback"):
        ConsoleSettings(
            repo_root=tmp_path,
            console_root=tmp_path,
            frontend_dir=tmp_path,
            config_file=tmp_path / "missing.json",
            logs_dir=tmp_path / "logs",
            host="0.0.0.0",
        )
