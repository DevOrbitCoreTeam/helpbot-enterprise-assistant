"""Input validation, path containment, service ID allowlisting, and command allowlisting."""

from __future__ import annotations

import os
import re
from pathlib import Path

# Strictly allowlisted executable basenames (case-insensitive on Windows).
ALLOWED_EXECUTABLES: frozenset[str] = frozenset(
    {
        "git",
        "git.exe",
        "node",
        "node.exe",
        "npm",
        "npm.cmd",
        "npm.exe",
        "npx",
        "npx.cmd",
        "npx.exe",
        "python",
        "python.exe",
        "python3",
        "python3.exe",
        "py",
        "py.exe",
        "pip",
        "pip.exe",
        "pip3",
        "docker",
        "docker.exe",
        "docker-compose",
        "docker-compose.exe",
        "wsl",
        "wsl.exe",
        "powershell",
        "powershell.exe",
        "pwsh",
        "pwsh.exe",
        "bash",
        "sh",
        "netstat",
        "netstat.exe",
        "taskkill",
        "taskkill.exe",
        "tasklist",
        "tasklist.exe",
        "lsof",
        "ss",
    }
)

# Forbidden shell metacharacters in individual command arguments.
_SHELL_METACHARS_RE = re.compile(r"[;&|`$<>]|\r|\n")
_SERVICE_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,63}$")


class SecurityValidationError(ValueError):
    """Raised when a path, command, or identifier fails security validation."""


def validate_path_within_root(target: Path, repo_root: Path) -> Path:
    """Resolve target and verify it stays strictly within repo_root."""
    resolved_root = repo_root.resolve()
    resolved_target = target.resolve()
    try:
        resolved_target.relative_to(resolved_root)
    except ValueError as exc:
        raise SecurityValidationError(
            f"Path escapes repository root: {target}"
        ) from exc
    return resolved_target


def validate_service_id(service_id: str, allowed_ids: set[str] | frozenset[str]) -> str:
    """Validate service identifier format and membership in the configured allowlist."""
    if not service_id or not _SERVICE_ID_RE.match(service_id):
        raise SecurityValidationError(f"Invalid service identifier format: {service_id!r}")
    if service_id not in allowed_ids:
        raise SecurityValidationError(f"Unknown or disallowed service identifier: {service_id!r}")
    return service_id


def validate_command(command: list[str], *, allow_venv_python: Path | None = None) -> list[str]:
    """Validate that a command uses an allowlisted executable and safe arguments."""
    if not command or not isinstance(command, list):
        raise SecurityValidationError("Command must be a non-empty list of arguments.")

    executable = command[0]
    if not isinstance(executable, str) or not executable.strip():
        raise SecurityValidationError("Executable cannot be empty.")

    exe_path = Path(executable)
    exe_name = os.path.basename(executable).lower()

    allowed = exe_name in ALLOWED_EXECUTABLES
    if not allowed and allow_venv_python is not None:
        try:
            if exe_path.resolve() == allow_venv_python.resolve():
                allowed = True
        except OSError:
            pass

    if not allowed:
        raise SecurityValidationError(f"Executable is not in the command allowlist: {executable!r}")

    for arg in command[1:]:
        if not isinstance(arg, str):
            raise SecurityValidationError("All command arguments must be strings.")
        if _SHELL_METACHARS_RE.search(arg):
            raise SecurityValidationError(f"Disallowed shell metacharacter in argument: {arg!r}")

    return command
