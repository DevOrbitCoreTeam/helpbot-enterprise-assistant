"""Tests for process management, duplicate prevention, stop/restart, health monitoring, and log retention."""

from __future__ import annotations

import sys
import time
from pathlib import Path
from unittest.mock import patch

from app.core.config import ConsoleSettings
from app.core.models import ServiceStatus
from app.core.subprocess_runner import SubprocessRunner
from app.diagnostics.docker_diagnostics import DockerDiagnostics
from app.diagnostics.error_engine import ErrorDiagnosticsEngine
from app.logging.log_manager import LogManager
from app.monitoring.service_monitor import ServiceMonitor
from app.services.process_manager import ProcessManager


def test_log_retention_and_secret_masking(tmp_path: Path) -> None:
    lm = LogManager(tmp_path / "logs", max_entries=100)
    for i in range(150):
        lm.append("campusdesk-api", f"Line {i} ERP_SECRET_KEY=supersecret{i}")
    entries = lm.query(limit=500)
    assert len(entries) == 100
    assert entries[0].message.startswith("Line 50")
    assert all("supersecret" not in e.message for e in entries)
    assert all("***REDACTED***" in e.message for e in entries)


def test_duplicate_process_prevention_and_clean_stop(tmp_path: Path, test_settings: ConsoleSettings) -> None:
    sleep_script = tmp_path / "sleep_worker.py"
    sleep_script.write_text("import time\nprint('started', flush=True)\ntime.sleep(30)\n", encoding="utf-8")

    test_settings.repo_root = tmp_path
    runner = SubprocessRunner(tmp_path)
    lm = LogManager(test_settings.logs_dir)
    err = ErrorDiagnosticsEngine(lm)
    pm = ProcessManager(test_settings, runner, lm, err)

    py_exe = Path(sys.executable)
    managed = pm._spawn_tracked(
        service_id="campusdesk-api",
        command=[str(py_exe), str(sleep_script)],
        cwd=tmp_path,
        allow_venv_python=py_exe,
    )
    assert managed.is_running is True

    try:
        duplicate_blocked = False
        try:
            pm._spawn_tracked(
                service_id="campusdesk-api",
                command=[str(py_exe), str(sleep_script)],
                cwd=tmp_path,
                allow_venv_python=py_exe,
            )
        except RuntimeError as exc:
            duplicate_blocked = "Duplicate launch blocked" in str(exc)
        assert duplicate_blocked is True

        stop_res = pm.stop_service("campusdesk-api")
        assert stop_res.ok is True
        time.sleep(0.2)
        assert managed.is_running is False
    finally:
        pm.shutdown_all()


def test_backend_startup_failure_records_diagnostic_error(tmp_path: Path, test_settings: ConsoleSettings) -> None:
    fail_script = tmp_path / "fail_worker.py"
    fail_script.write_text(
        "import sys\nprint(\"P1001 Can't reach database server\", file=sys.stderr, flush=True)\nsys.exit(1)\n",
        encoding="utf-8",
    )

    test_settings.repo_root = tmp_path
    runner = SubprocessRunner(tmp_path)
    lm = LogManager(test_settings.logs_dir)
    err = ErrorDiagnosticsEngine(lm)
    pm = ProcessManager(test_settings, runner, lm, err)

    py_exe = Path(sys.executable)
    pm._spawn_tracked(
        service_id="campusdesk-api",
        command=[str(py_exe), str(fail_script)],
        cwd=tmp_path,
        allow_venv_python=py_exe,
    )
    time.sleep(0.6)
    errors = err.list_errors()
    assert len(errors) >= 1
    assert errors[0].component == "campusdesk-api"
    assert errors[0].exit_code == 1
    assert "MySQL" in errors[0].root_cause


def test_service_health_monitoring_detects_unhealthy_when_readiness_fails(test_settings: ConsoleSettings) -> None:
    runner = SubprocessRunner(test_settings.repo_root)
    lm = LogManager(test_settings.logs_dir)
    err = ErrorDiagnosticsEngine(lm)
    pm = ProcessManager(test_settings, runner, lm, err)
    docker_diag = DockerDiagnostics(test_settings.repo_root, runner, err)
    monitor = ServiceMonitor(test_settings, pm, docker_diag)

    def fake_http(url: str, timeout: float = 1.5):
        if url.endswith("/api/health") and "4000" in url:
            return True, 200, "HTTP 200"
        if url.endswith("/api/ready"):
            return False, 503, "HTTP 503: database disconnected"
        if "5173" in url:
            return True, 200, "HTTP 200"
        return False, None, "Connection refused"

    with patch("app.monitoring.service_monitor._http_probe", side_effect=fake_http):
        with patch("app.monitoring.service_monitor.check_mysql_tcp", return_value=(False, "Unreachable", "Connection refused")):
            with patch("app.monitoring.service_monitor._tcp_probe", side_effect=lambda h, p: p == 4000):
                with patch.object(docker_diag, "_inspect_containers", return_value=[]):
                    statuses = {s.id: s for s in monitor.get_all_services_status()}

    assert statuses["campusdesk-demo"].status == ServiceStatus.HEALTHY
    assert statuses["campusdesk-api"].status == ServiceStatus.UNHEALTHY
    assert "503" in (statuses["campusdesk-api"].health_detail or "")
    assert statuses["mysql"].status == ServiceStatus.NOT_STARTED
