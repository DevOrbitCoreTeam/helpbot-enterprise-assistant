"""Pydantic data models for the Developer Console API and diagnostics."""

from __future__ import annotations

from enum import Enum
from typing import Any

from pydantic import BaseModel, Field


class RequirementStatus(str, Enum):
    PASS = "pass"
    FAIL = "fail"
    WARNING = "warning"
    CHECKING = "checking"


class ServiceStatus(str, Enum):
    NOT_STARTED = "Not Started"
    CHECKING = "Checking"
    STARTING = "Starting"
    RUNNING = "Running"
    HEALTHY = "Healthy"
    UNHEALTHY = "Unhealthy"
    FAILED = "Failed"
    STOPPED = "Stopped"
    WAITING_FOR_DEPENDENCY = "Waiting for Dependency"


class LogLevel(str, Enum):
    DEBUG = "DEBUG"
    INFO = "INFO"
    WARNING = "WARNING"
    ERROR = "ERROR"


class RequirementItem(BaseModel):
    id: str
    name: str
    category: str
    mandatory: bool
    expected: str
    detected: str
    status: RequirementStatus
    failure_reason: str | None = None
    recommended_resolution: str | None = None
    checked_at: str


class RequirementsReport(BaseModel):
    checked_at: str
    all_mandatory_passed: bool
    mandatory_passed: int
    mandatory_total: int
    optional_passed: int
    optional_total: int
    items: list[RequirementItem]


class DockerContainerInfo(BaseModel):
    id: str = ""
    name: str
    service: str = ""
    image: str = ""
    state: str = ""
    status: str = ""
    health: str = ""
    exit_code: int | None = None
    ports: str = ""
    recent_logs: str = ""


class DockerDiagnosticCheck(BaseModel):
    id: str
    name: str
    status: RequirementStatus
    summary: str
    raw_output: str = ""
    error_detail: str | None = None
    recommended_resolution: str | None = None


class DockerDiagnosticsReport(BaseModel):
    checked_at: str
    overall_status: str
    cli_available: bool
    desktop_detected: bool
    engine_reachable: bool
    compose_available: bool
    wsl_applicable: bool
    wsl_healthy: bool | None = None
    checks: list[DockerDiagnosticCheck]
    containers: list[DockerContainerInfo]
    images_summary: list[str] = Field(default_factory=list)
    networks: list[str] = Field(default_factory=list)
    volumes: list[str] = Field(default_factory=list)
    port_conflicts: list[dict[str, Any]] = Field(default_factory=list)


class ServiceRuntimeInfo(BaseModel):
    id: str
    name: str
    type: str
    required: bool
    status: ServiceStatus
    pid: int | None = None
    container_name: str | None = None
    url: str | None = None
    port: int | None = None
    command: str | None = None
    working_directory: str | None = None
    started_at: str | None = None
    uptime_seconds: int | None = None
    last_health_check: str | None = None
    health_detail: str | None = None
    exit_code: int | None = None
    last_error: str | None = None
    available_controls: list[str] = Field(default_factory=list)


class DiagnosticErrorRecord(BaseModel):
    id: str
    timestamp: str
    component: str
    error_message: str
    command: str | None = None
    working_directory: str | None = None
    exit_code: int | None = None
    original_logs: str
    root_cause: str
    recommended_resolution: str
    can_retry: bool = True
    can_restart: bool = False
    service_id: str | None = None


class LogEntry(BaseModel):
    id: int
    timestamp: str
    service: str
    level: LogLevel
    message: str


class ActionResponse(BaseModel):
    ok: bool
    action: str
    message: str
    command: str | None = None
    working_directory: str | None = None
    pid: int | None = None
    exit_code: int | None = None
    error_record: DiagnosticErrorRecord | None = None


class ConfirmActionRequest(BaseModel):
    confirmed: bool = False
    migrate: bool = False
    mode: str = "local"  # "local" (start-dev.ps1/.sh) or "docker"
