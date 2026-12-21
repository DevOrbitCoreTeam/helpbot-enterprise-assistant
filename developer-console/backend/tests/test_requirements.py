"""Tests for requirements detection, version validation, missing deps, env vars, ports, and DB connectivity."""

from __future__ import annotations

from pathlib import Path
from unittest.mock import MagicMock, patch

from app.core.config import ConsoleSettings
from app.core.models import RequirementStatus
from app.core.subprocess_runner import CommandResult
from app.diagnostics.docker_diagnostics import DockerDiagnostics
from app.diagnostics.requirements_checker import RequirementsChecker


def _make_result(cmd: list[str], exit_code: int = 0, stdout: str = "", stderr: str = "", not_found: bool = False) -> CommandResult:
    return CommandResult(command=cmd, cwd=".", exit_code=exit_code, stdout=stdout, stderr=stderr, not_found=not_found)


def test_version_validation_fails_when_node_too_old(test_settings: ConsoleSettings) -> None:
    runner = MagicMock()

    def fake_run(cmd: list[str], **_kwargs):
        exe = cmd[0].lower()
        if exe == "git":
            return _make_result(cmd, 0, "git version 2.43.0")
        if exe == "node":
            return _make_result(cmd, 0, "v16.14.0")
        if exe in ("npm", "npm.cmd"):
            return _make_result(cmd, 0, "10.2.0")
        if exe in ("python", "python3") and "--version" in cmd:
            return _make_result(cmd, 0, "Python 3.11.5")
        if exe in ("python", "python3") and "pip" in cmd:
            return _make_result(cmd, 0, "pip 24.0 from /usr/lib/python3")
        return _make_result(cmd, 1, "", "not available", not_found=True)

    runner.run.side_effect = fake_run
    docker_diag = DockerDiagnostics(test_settings.repo_root, runner)
    checker = RequirementsChecker(test_settings, runner, docker_diag)

    report = checker.run_all()
    node_item = next(i for i in report.items if i.id == "nodejs")
    assert node_item.status == RequirementStatus.FAIL
    assert "below minimum" in (node_item.failure_reason or "")
    assert report.all_mandatory_passed is False


def test_missing_env_variables_and_dependencies_detected(tmp_path: Path, test_settings: ConsoleSettings) -> None:
    # Build minimal fake repo where .env exists but is missing required variables, and node_modules is missing
    for d in ("campusdesk-api", "campusdesk-demo", "helpbot-service", "infrastructure", "scripts", "developer-console/config"):
        (tmp_path / d).mkdir(parents=True, exist_ok=True)
    (tmp_path / "start-dev.ps1").write_text("# stub", encoding="utf-8")
    (tmp_path / "scripts/start-dev.ps1").write_text("# stub", encoding="utf-8")
    (tmp_path / "scripts/stop-dev.ps1").write_text("# stub", encoding="utf-8")
    (tmp_path / "infrastructure/docker-compose.local.yml").write_text("services: {}", encoding="utf-8")
    (tmp_path / "campusdesk-api/package.json").write_text("{}", encoding="utf-8")
    (tmp_path / "campusdesk-api/prisma").mkdir(exist_ok=True)
    (tmp_path / "campusdesk-api/prisma/schema.prisma").write_text("", encoding="utf-8")
    (tmp_path / "campusdesk-demo/package.json").write_text("{}", encoding="utf-8")
    (tmp_path / "developer-console/config/services.json").write_text("{}", encoding="utf-8")
    # .env exists with only PORT (missing DATABASE_URL, CORS_ORIGINS, etc.)
    (tmp_path / "campusdesk-api/.env").write_text("PORT=4000\n", encoding="utf-8")
    (tmp_path / "campusdesk-api/.env.example").write_text("PORT=4000\nDATABASE_URL=mysql://u:p@127.0.0.1:3306/db\n", encoding="utf-8")

    test_settings.repo_root = tmp_path
    runner = MagicMock()
    runner.run.return_value = _make_result(["stub"], 1, "", "not found", not_found=True)

    docker_diag = DockerDiagnostics(tmp_path, runner)
    checker = RequirementsChecker(test_settings, runner, docker_diag)

    with patch("app.diagnostics.requirements_checker.check_mysql_tcp", return_value=(False, "Unreachable at 127.0.0.1:3306", "Connection refused")):
        with patch("app.diagnostics.requirements_checker.check_port_occupancy", return_value={"port": 4000, "in_use": True, "pid": 4321, "process_name": "node.exe"}):
            report = checker.run_all()

    env_api = next(i for i in report.items if i.id == "env_campusdesk-api")
    assert env_api.status == RequirementStatus.WARNING
    assert "DATABASE_URL" in (env_api.failure_reason or "")

    backend_deps = next(i for i in report.items if i.id == "backend_deps")
    assert backend_deps.status == RequirementStatus.WARNING

    db_item = next(i for i in report.items if i.id == "database_connectivity")
    assert db_item.status == RequirementStatus.WARNING
    assert "Connection refused" in (db_item.failure_reason or "")

    ports_item = next(i for i in report.items if i.id == "ports_availability")
    assert ports_item.status == RequirementStatus.WARNING
    assert "4321" in ports_item.detected
