"""Tests for Docker CLI unavailable, Docker Engine unavailable, WSL failure, and container failure."""

from __future__ import annotations

import json
from unittest.mock import MagicMock, patch

from app.core.config import ConsoleSettings
from app.core.models import RequirementStatus
from app.core.subprocess_runner import CommandResult
from app.diagnostics.docker_diagnostics import DockerDiagnostics


def _res(cmd: list[str], code: int = 0, out: str = "", err: str = "", not_found: bool = False) -> CommandResult:
    return CommandResult(command=cmd, cwd=".", exit_code=code, stdout=out, stderr=err, not_found=not_found)


def test_docker_cli_unavailable(test_settings: ConsoleSettings) -> None:
    runner = MagicMock()
    runner.run.return_value = _res(["docker"], -1, "", "No such file or directory: 'docker'", not_found=True)

    diag = DockerDiagnostics(test_settings.repo_root, runner)
    with patch("app.diagnostics.docker_diagnostics.check_port_occupancy", return_value={"port": 3306, "in_use": False, "pid": None, "process_name": None}):
        report = diag.run_full_diagnostics()

    assert report.cli_available is False
    assert report.engine_reachable is False
    assert report.overall_status == "CLI Unavailable"


def test_docker_engine_unavailable_shows_actual_error(test_settings: ConsoleSettings) -> None:
    runner = MagicMock()

    def fake_run(cmd: list[str], **_kwargs):
        if cmd == ["docker", "--version"]:
            return _res(cmd, 0, "Docker version 27.3.1, build ce12230")
        if cmd[:2] == ["docker", "compose"] and "version" in cmd:
            return _res(cmd, 0, "Docker Compose version v2.29.7")
        if cmd[:2] == ["docker", "info"]:
            return _res(
                cmd,
                1,
                "",
                "error during connect: open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified.",
            )
        return _res(cmd, 1, "", "")

    runner.run.side_effect = fake_run
    diag = DockerDiagnostics(test_settings.repo_root, runner)
    with patch("app.diagnostics.docker_diagnostics.check_port_occupancy", return_value={"port": 3306, "in_use": False, "pid": None, "process_name": None}):
        report = diag.run_full_diagnostics()

    assert report.cli_available is True
    assert report.compose_available is True
    assert report.engine_reachable is False
    assert report.overall_status == "Engine Unavailable"
    engine_check = next(c for c in report.checks if c.id == "docker_engine")
    assert engine_check.status == RequirementStatus.FAIL
    assert "dockerDesktopLinuxEngine" in (engine_check.error_detail or "")


def test_docker_container_failure_captures_exit_code_and_logs(test_settings: ConsoleSettings) -> None:
    runner = MagicMock()
    containers_json = json.dumps(
        [
            {
                "ID": "abc123def",
                "Name": "campusdesk-mysql-1",
                "Service": "mysql",
                "Image": "mysql:8.0",
                "State": "exited",
                "Status": "Exited (1) 2 minutes ago",
                "Health": "unhealthy",
                "ExitCode": 1,
                "Ports": "127.0.0.1:3306->3306/tcp",
            }
        ]
    )

    def fake_run(cmd: list[str], **_kwargs):
        if cmd == ["docker", "--version"]:
            return _res(cmd, 0, "Docker version 27.3.1")
        if cmd[:3] == ["docker", "compose", "version"]:
            return _res(cmd, 0, "Docker Compose version v2.29.7")
        if cmd[:2] == ["docker", "info"]:
            return _res(cmd, 0, "27.3.1 | linux/x86_64")
        if "ps" in cmd:
            return _res(cmd, 0, containers_json)
        if cmd[:2] == ["docker", "logs"]:
            return _res(cmd, 0, "[ERROR] InnoDB: Unable to lock ./ibdata1 error: 11")
        return _res(cmd, 0, "")

    runner.run.side_effect = fake_run
    diag = DockerDiagnostics(test_settings.repo_root, runner)
    with patch("app.diagnostics.docker_diagnostics.check_port_occupancy", return_value={"port": 3306, "in_use": False, "pid": None, "process_name": None}):
        report = diag.run_full_diagnostics()

    assert report.engine_reachable is True
    assert report.overall_status == "Degraded"
    assert len(report.containers) == 1
    assert report.containers[0].exit_code == 1
    assert "InnoDB" in report.containers[0].recent_logs
