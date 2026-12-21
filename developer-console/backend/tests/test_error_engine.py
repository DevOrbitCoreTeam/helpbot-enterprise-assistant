"""Tests for the deterministic error diagnostics engine."""

from __future__ import annotations

from app.diagnostics.error_engine import UNKNOWN_ROOT_CAUSE, ErrorDiagnosticsEngine


def test_prisma_p1001_root_cause_identified() -> None:
    engine = ErrorDiagnosticsEngine()
    rec = engine.analyze(
        component="campusdesk-api",
        error_message="Backend exited with code 1",
        original_logs="PrismaClientInitializationError: Error: P1001: Can't reach database server at 127.0.0.1:3306",
        command="npm run dev",
        working_directory="campusdesk-api",
        exit_code=1,
        service_id="campusdesk-api",
    )
    assert "MySQL database server is not reachable" in rec.root_cause
    assert "P1001" in rec.original_logs
    assert rec.can_restart is True


def test_wsl_and_port_conflict_and_missing_node_module_rules() -> None:
    engine = ErrorDiagnosticsEngine()

    wsl_rec = engine.analyze(
        component="WSL",
        error_message="WSL failed",
        original_logs="Wsl/CallMsi/Install/REGDB_E_CLASSNOTREG",
    )
    assert "WSL 2" in wsl_rec.root_cause

    port_rec = engine.analyze(
        component="campusdesk-demo",
        error_message="Frontend startup failed",
        original_logs="Error: listen EADDRINUSE: address already in use 127.0.0.1:5173",
        service_id="campusdesk-demo",
    )
    assert "TCP port is already in use" in port_rec.root_cause

    node_rec = engine.analyze(
        component="campusdesk-api",
        error_message="Startup failed",
        original_logs="Error: Cannot find module 'express'",
    )
    assert "Node.js package" in node_rec.root_cause


def test_unknown_error_reports_exact_not_determined_message() -> None:
    engine = ErrorDiagnosticsEngine()
    rec = engine.analyze(
        component="custom-step",
        error_message="Unexpected custom failure XYZ-999",
        original_logs="Opaque binary exit status 42 with DATABASE_URL=mysql://user:topsecret@127.0.0.1:3306/db",
    )
    assert rec.root_cause == UNKNOWN_ROOT_CAUSE
    assert "topsecret" not in rec.original_logs
    assert "***REDACTED***" in rec.original_logs
