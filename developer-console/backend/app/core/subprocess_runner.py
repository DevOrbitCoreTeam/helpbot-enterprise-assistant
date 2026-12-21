"""Allowlisted, shell=False subprocess execution wrapper."""

from __future__ import annotations

import subprocess
from dataclasses import dataclass
from pathlib import Path

from app.security.validation import validate_command, validate_path_within_root


@dataclass
class CommandResult:
    command: list[str]
    cwd: str
    exit_code: int
    stdout: str
    stderr: str
    timed_out: bool = False
    not_found: bool = False

    @property
    def combined_output(self) -> str:
        parts = [p for p in (self.stdout.strip(), self.stderr.strip()) if p]
        return "\n".join(parts)


class SubprocessRunner:
    """Executes only allowlisted commands with shell=False and validated working directories."""

    def __init__(self, repo_root: Path) -> None:
        self.repo_root = repo_root.resolve()

    def run(
        self,
        command: list[str],
        *,
        cwd: Path | None = None,
        timeout: int = 30,
        env: dict[str, str] | None = None,
        allow_venv_python: Path | None = None,
    ) -> CommandResult:
        validated_cmd = validate_command(command, allow_venv_python=allow_venv_python)
        target_cwd = validate_path_within_root(cwd or self.repo_root, self.repo_root)

        try:
            proc = subprocess.run(
                validated_cmd,
                cwd=str(target_cwd),
                capture_output=True,
                text=True,
                timeout=timeout,
                shell=False,
                env=env,
                encoding="utf-8",
                errors="replace",
            )
            return CommandResult(
                command=validated_cmd,
                cwd=str(target_cwd),
                exit_code=proc.returncode,
                stdout=proc.stdout or "",
                stderr=proc.stderr or "",
            )
        except FileNotFoundError as exc:
            return CommandResult(
                command=validated_cmd,
                cwd=str(target_cwd),
                exit_code=-1,
                stdout="",
                stderr=str(exc),
                not_found=True,
            )
        except subprocess.TimeoutExpired as exc:
            stdout = exc.stdout if isinstance(exc.stdout, str) else ""
            stderr = exc.stderr if isinstance(exc.stderr, str) else f"Command timed out after {timeout}s"
            return CommandResult(
                command=validated_cmd,
                cwd=str(target_cwd),
                exit_code=-1,
                stdout=stdout,
                stderr=stderr,
                timed_out=True,
            )
