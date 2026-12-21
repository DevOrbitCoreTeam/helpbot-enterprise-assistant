"""Protected REST API routes for the HelpBot Local Developer Console."""

from __future__ import annotations

import platform
import sys
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import PlainTextResponse

from app.core.models import (
    ActionResponse,
    ConfirmActionRequest,
    DiagnosticErrorRecord,
    DockerDiagnosticsReport,
    LogEntry,
    RequirementsReport,
    ServiceRuntimeInfo,
    ServiceStatus,
)
from app.diagnostics.docker_diagnostics import check_port_occupancy
from app.diagnostics.requirements_checker import check_mysql_tcp, parse_env_file
from app.security.auth import require_console_auth
from app.security.masking import mask_dict, mask_env_value
from app.security.validation import SecurityValidationError

public_router = APIRouter(prefix="/api/public", tags=["public"])
router = APIRouter(prefix="/api", tags=["console"], dependencies=[Depends(require_console_auth)])


@public_router.get("/ping")
def ping() -> dict[str, str]:
    """Minimal unauthenticated readiness probe for the single-instance launcher."""
    return {"status": "ok", "service": "helpbot-developer-console"}


@router.get("/overview")
def get_overview(request: Request, force: bool = Query(default=False)) -> dict[str, Any]:
    state = request.app.state
    docker_report: DockerDiagnosticsReport = state.docker_diagnostics.run_full_diagnostics(force=force, lite=True)
    req_report: RequirementsReport = state.requirements_checker.run_all(force=force, docker_report=docker_report)
    services: list[ServiceRuntimeInfo] = state.service_monitor.get_all_services_status()

    api_env = parse_env_file(state.settings.repo_root / "campusdesk-api" / ".env") or parse_env_file(
        state.settings.repo_root / "campusdesk-api" / ".env.example"
    )
    db_ok, db_detail, db_err = check_mysql_tcp(api_env.get("DATABASE_URL"))

    counts = {
        "total": len(services),
        "running": sum(1 for s in services if s.status in (ServiceStatus.RUNNING, ServiceStatus.HEALTHY, ServiceStatus.STARTING)),
        "healthy": sum(1 for s in services if s.status == ServiceStatus.HEALTHY),
        "failed": sum(1 for s in services if s.status in (ServiceStatus.FAILED, ServiceStatus.UNHEALTHY)),
        "stopped": sum(1 for s in services if s.status in (ServiceStatus.STOPPED, ServiceStatus.NOT_STARTED)),
    }

    return {
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "environment_ready": req_report.all_mandatory_passed,
        "mandatory_passed": req_report.mandatory_passed,
        "mandatory_total": req_report.mandatory_total,
        "optional_passed": req_report.optional_passed,
        "optional_total": req_report.optional_total,
        "service_counts": counts,
        "docker_status": docker_report.overall_status,
        "docker_engine_reachable": docker_report.engine_reachable,
        "database_status": "Connected" if db_ok else "Unreachable",
        "database_detail": db_detail if db_ok else (db_err or db_detail),
        "last_startup_result": state.process_manager.last_startup_result,
        "active_errors_count": len(state.error_engine.list_errors()),
    }


@router.get("/requirements", response_model=RequirementsReport)
def get_requirements(request: Request, force: bool = Query(default=False)) -> RequirementsReport:
    return request.app.state.requirements_checker.run_all(force=force)


@router.get("/docker", response_model=DockerDiagnosticsReport)
def get_docker_diagnostics(request: Request, force: bool = Query(default=False)) -> DockerDiagnosticsReport:
    return request.app.state.docker_diagnostics.run_full_diagnostics(force=force, lite=False)


@router.get("/database/check")
def check_database(request: Request) -> dict[str, Any]:
    state = request.app.state
    api_env = parse_env_file(state.settings.repo_root / "campusdesk-api" / ".env") or parse_env_file(
        state.settings.repo_root / "campusdesk-api" / ".env.example"
    )
    ok, detail, err = check_mysql_tcp(api_env.get("DATABASE_URL"))
    return {
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "connected": ok,
        "detail": detail,
        "error": err,
    }


@router.get("/ports/check")
def check_ports(request: Request) -> dict[str, Any]:
    state = request.app.state
    ports = state.settings.services_config.get("requirements", {}).get("ports_to_check", [3306, 4000, 5173, 8080, 8200])
    results = [check_port_occupancy(int(p), state.runner) for p in ports]
    return {
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "ports": results,
    }


@router.get("/services", response_model=list[ServiceRuntimeInfo])
def get_services(request: Request) -> list[ServiceRuntimeInfo]:
    return request.app.state.service_monitor.get_all_services_status()


@router.post("/actions/run-all", response_model=ActionResponse)
def run_all_services(request: Request, body: ConfirmActionRequest) -> ActionResponse:
    state = request.app.state
    req_report: RequirementsReport = state.requirements_checker.run_all()
    if not req_report.all_mandatory_passed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot run project until all mandatory requirements pass.",
        )
    if body.mode not in ("local", "docker"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Mode must be 'local' or 'docker'.")
    return state.process_manager.run_all_services(mode=body.mode, migrate=body.migrate)


@router.post("/actions/stop-all", response_model=ActionResponse)
def stop_all_services(request: Request, body: ConfirmActionRequest) -> ActionResponse:
    if not body.confirmed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit confirmation (confirmed=true) is required to stop all services.",
        )
    return request.app.state.process_manager.stop_all_services(include_docker=(body.mode == "docker"))


@router.post("/actions/restart-all", response_model=ActionResponse)
def restart_all_services(request: Request, body: ConfirmActionRequest) -> ActionResponse:
    if not body.confirmed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit confirmation (confirmed=true) is required to restart all services.",
        )
    state = request.app.state
    state.process_manager.stop_all_services(include_docker=(body.mode == "docker"))
    return state.process_manager.run_all_services(mode=body.mode, migrate=body.migrate)


@router.post("/services/{service_id}/start", response_model=ActionResponse)
def start_service(request: Request, service_id: str) -> ActionResponse:
    try:
        return request.app.state.process_manager.start_service(service_id)
    except SecurityValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/services/{service_id}/stop", response_model=ActionResponse)
def stop_service(request: Request, service_id: str) -> ActionResponse:
    try:
        return request.app.state.process_manager.stop_service(service_id)
    except SecurityValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.post("/services/{service_id}/restart", response_model=ActionResponse)
def restart_service(request: Request, service_id: str) -> ActionResponse:
    try:
        return request.app.state.process_manager.restart_service(service_id)
    except SecurityValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.get("/logs", response_model=list[LogEntry])
def get_logs(
    request: Request,
    service: str | None = Query(default=None),
    level: str | None = Query(default=None),
    search: str | None = Query(default=None),
    limit: int = Query(default=500, ge=1, le=5000),
) -> list[LogEntry]:
    return request.app.state.log_manager.query(service=service, level=level, search=search, limit=limit)


@router.get("/logs/latest-error")
def get_latest_error_log(request: Request) -> dict[str, Any]:
    entry = request.app.state.log_manager.latest_error()
    return {"entry": entry.model_dump() if entry else None}


@router.post("/logs/clear")
def clear_logs(request: Request) -> dict[str, str]:
    request.app.state.log_manager.clear()
    return {"status": "cleared"}


@router.get("/logs/download")
def download_logs(
    request: Request,
    service: str | None = Query(default=None),
    level: str | None = Query(default=None),
) -> PlainTextResponse:
    content = request.app.state.log_manager.export_text(service=service, level=level)
    return PlainTextResponse(
        content=content,
        headers={"Content-Disposition": 'attachment; filename="helpbot-developer-console-logs.txt"'},
    )


@router.get("/errors", response_model=list[DiagnosticErrorRecord])
def get_errors(request: Request, limit: int = Query(default=100, ge=1, le=500)) -> list[DiagnosticErrorRecord]:
    return request.app.state.error_engine.list_errors(limit=limit)


@router.post("/errors/clear")
def clear_errors(request: Request) -> dict[str, str]:
    request.app.state.error_engine.clear()
    return {"status": "cleared"}


@router.get("/environment")
def get_environment_info(request: Request) -> dict[str, Any]:
    state = request.app.state
    git_branch_res = state.runner.run(["git", "rev-parse", "--abbrev-ref", "HEAD"], timeout=5)
    git_commit_res = state.runner.run(["git", "rev-parse", "--short", "HEAD"], timeout=5)

    env_files_summary: list[dict[str, Any]] = []
    for svc in state.settings.service_definitions:
        env_rel = svc.get("env_file")
        if not env_rel:
            continue
        env_path = state.settings.repo_root / env_rel
        parsed = parse_env_file(env_path)
        masked_vars = {k: mask_env_value(k, v) for k, v in parsed.items()}
        env_files_summary.append(
            {
                "service_id": svc["id"],
                "path": env_rel,
                "exists": env_path.is_file(),
                "variables": masked_vars,
            }
        )

    return {
        "os": f"{platform.system()} {platform.release()} ({platform.machine()})",
        "python_version": sys.version.split()[0],
        "repository_root": str(state.settings.repo_root),
        "git_branch": git_branch_res.stdout.strip() if git_branch_res.exit_code == 0 else "Unavailable (non-Git snapshot)",
        "git_commit": git_commit_res.stdout.strip() if git_commit_res.exit_code == 0 else "N/A",
        "controller_bind": f"{state.settings.host}:{state.settings.port}",
        "env_files": env_files_summary,
    }


@router.get("/config")
def get_config(request: Request) -> dict[str, Any]:
    state = request.app.state
    return {
        "services_config": mask_dict(state.settings.services_config),
        "security": {
            "bind_host": state.settings.host,
            "remote_connections_blocked": True,
            "session_token_auth": True,
            "websocket_auth": True,
            "command_allowlist_enforced": True,
            "shell_execution_disabled": True,
            "secret_masking_enabled": True,
            "max_log_entries": state.settings.max_log_entries,
        },
    }
