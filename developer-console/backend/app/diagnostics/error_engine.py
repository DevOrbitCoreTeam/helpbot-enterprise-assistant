"""Independent deterministic error diagnostics engine.

Preserves complete original diagnostic output (secret-masked) and never invents root causes.
When no deterministic pattern matches, explicitly reports "Root cause not determined".
"""

from __future__ import annotations

import re
import threading
import uuid
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timezone

from app.core.models import DiagnosticErrorRecord
from app.logging.log_manager import LogManager
from app.security.masking import mask_secrets

UNKNOWN_ROOT_CAUSE = "Root cause not determined"


@dataclass(frozen=True)
class DiagnosticRule:
    id: str
    pattern: re.Pattern[str]
    root_cause: str
    recommended_resolution: str
    can_restart: bool = False


_RULES: list[DiagnosticRule] = [
    # --- Prisma / MySQL Database ---
    DiagnosticRule(
        id="prisma_p1001",
        pattern=re.compile(r"(P1001|Can't reach database server|ECONNREFUSED.*3306|Access denied.*mysql|connect ECONNREFUSED 127\.0\.0\.1:3306)", re.IGNORECASE),
        root_cause="MySQL database server is not reachable on the configured host/port (default 127.0.0.1:3306).",
        recommended_resolution=(
            "Start the MySQL container via 'Start Docker Services' (docker compose -f infrastructure/docker-compose.local.yml up -d mysql) "
            "or verify your local MySQL 8.0 service is running, then recheck Database Connectivity."
        ),
        can_restart=True,
    ),
    DiagnosticRule(
        id="prisma_p1000",
        pattern=re.compile(r"(P1000|Authentication failed against database server|Access denied for user)", re.IGNORECASE),
        root_cause="MySQL rejected the database username or password configured in DATABASE_URL.",
        recommended_resolution=(
            "Verify DATABASE_URL in campusdesk-api/.env matches the credentials in infrastructure/docker-compose.local.yml "
            "(default user 'campusdesk', database 'campusdesk_dev')."
        ),
        can_restart=True,
    ),
    DiagnosticRule(
        id="prisma_p3009",
        pattern=re.compile(r"(P3009|found failed migrations in the target database)", re.IGNORECASE),
        root_cause="Prisma detected an incomplete or previously failed migration in the MySQL database.",
        recommended_resolution=(
            "Inspect the failed migration in campusdesk-api/prisma/migrations. For a fresh local dev database, "
            "run 'docker compose -f infrastructure/docker-compose.local.yml down -v' after confirming data reset, then restart MySQL and migrate."
        ),
        can_restart=True,
    ),
    DiagnosticRule(
        id="prisma_client_missing",
        pattern=re.compile(r"(@prisma/client did not initialize yet|Cannot find module '\.prisma/client'|prisma generate)", re.IGNORECASE),
        root_cause="Prisma Client has not been generated for campusdesk-api.",
        recommended_resolution="Run 'npx prisma generate' inside campusdesk-api/ and restart the backend.",
        can_restart=True,
    ),
    # --- Docker & WSL ---
    DiagnosticRule(
        id="docker_daemon_unavailable",
        pattern=re.compile(
            r"(dockerDesktopLinuxEngine|Cannot connect to the Docker daemon|error during connect|The system cannot find the file specified.*docker|open //\./pipe/docker)",
            re.IGNORECASE,
        ),
        root_cause="Docker Engine / daemon is not running or not accepting connections.",
        recommended_resolution=(
            "Launch Docker Desktop and wait until the engine status indicator turns green. "
            "If Docker Desktop hangs on Windows, check WSL 2 status or switch to Docker VMM backend."
        ),
        can_restart=False,
    ),
    DiagnosticRule(
        id="wsl_failure",
        pattern=re.compile(
            r"(Wsl/CallMsi|REGDB_E_CLASSNOTREG|WSL 2 installation is incomplete|wsl\.exe.*failed|Virtual Machine Platform|HCS_E_HYPERV_NOT_INSTALLED|0x80370102)",
            re.IGNORECASE,
        ),
        root_cause="Windows Subsystem for Linux (WSL 2) or virtualization backend failed to initialize.",
        recommended_resolution=(
            "Run 'wsl --status' and 'wsl --update' in an elevated PowerShell window, ensure Virtual Machine Platform is enabled, "
            "or reinstall Docker Desktop using the All-users installation with Docker VMM backend (as noted in howtorun.md)."
        ),
        can_restart=False,
    ),
    DiagnosticRule(
        id="docker_image_pull_auth",
        pattern=re.compile(r"(pull access denied|unauthorized: authentication required|manifest unknown|TLS handshake timeout|lookup registry-1\.docker\.io)", re.IGNORECASE),
        root_cause="Docker failed to pull a required container image due to registry authentication, network, or DNS error.",
        recommended_resolution="Check internet/proxy connectivity, verify Docker Hub login ('docker login') if required, and retry.",
        can_restart=False,
    ),
    DiagnosticRule(
        id="docker_port_allocated",
        pattern=re.compile(r"(port is already allocated|Bind for .* failed|address already in use.*docker)", re.IGNORECASE),
        root_cause="A host port required by a Docker container (e.g., 3306, 4000, or 8080) is already occupied by another process.",
        recommended_resolution="Check the Port Conflicts section in Requirements/Docker Diagnostics to identify the occupying PID and stop the conflicting service.",
        can_restart=True,
    ),
    DiagnosticRule(
        id="docker_mount_volume",
        pattern=re.compile(r"(error mounting|bind source path does not exist|invalid mount config|Mounts denied)", re.IGNORECASE),
        root_cause="Docker failed to mount a host directory or volume into the container.",
        recommended_resolution="Ensure the host path exists and is shared in Docker Desktop -> Settings -> Resources -> File Sharing.",
        can_restart=False,
    ),
    # --- Port Conflicts (Node / Python / General) ---
    DiagnosticRule(
        id="port_in_use",
        pattern=re.compile(r"(EADDRINUSE|Address already in use|WinError 10048|only one usage of each socket address|Port \d+ is already in use)", re.IGNORECASE),
        root_cause="The target TCP port is already in use by another running process.",
        recommended_resolution=(
            "Recheck occupied ports in Requirements Check, stop the conflicting process, or use 'Stop All Services' to clear previous CampusDesk processes."
        ),
        can_restart=True,
    ),
    # --- Node.js / Vite / TypeScript ---
    DiagnosticRule(
        id="node_missing_module",
        pattern=re.compile(r"(Cannot find module|ERR_MODULE_NOT_FOUND|Cannot find package|node_modules.*not found)", re.IGNORECASE),
        root_cause="Required Node.js package(s) are missing from node_modules.",
        recommended_resolution="Run 'npm install' inside the affected service directory (campusdesk-api or campusdesk-demo) and retry.",
        can_restart=True,
    ),
    DiagnosticRule(
        id="vite_ts_compile",
        pattern=re.compile(r"(error TS\d+:|\[vite\].*Internal server error|SyntaxError:.*tsx|Failed to resolve import)", re.IGNORECASE),
        root_cause="Frontend or TypeScript compilation failed due to a syntax, type, or import error.",
        recommended_resolution="Inspect the exact file and line number in the Original Diagnostic Logs below, fix the source error, and restart the service.",
        can_restart=True,
    ),
    # --- Python / FastAPI / Uvicorn ---
    DiagnosticRule(
        id="python_missing_module",
        pattern=re.compile(r"(ModuleNotFoundError: No module named|ImportError: cannot import name)", re.IGNORECASE),
        root_cause="A required Python package is missing from the active Python environment.",
        recommended_resolution="Install dependencies via 'pip install -r requirements.txt' in the service's virtual environment and retry.",
        can_restart=True,
    ),
    # --- PowerShell Execution Policy ---
    DiagnosticRule(
        id="powershell_execution_policy",
        pattern=re.compile(r"(running scripts is disabled on this system|PSSecurityException|UnauthorizedAccess.*ps1)", re.IGNORECASE),
        root_cause="Windows PowerShell ExecutionPolicy blocked execution of the repository startup script.",
        recommended_resolution=(
            "The console invokes PowerShell with '-ExecutionPolicy Bypass'. If scripts were downloaded as a ZIP, "
            "run 'Unblock-File .\\start-dev.ps1, .\\scripts\\*.ps1' in PowerShell."
        ),
        can_restart=True,
    ),
    # --- Missing Environment Variables / Files ---
    DiagnosticRule(
        id="missing_env",
        pattern=re.compile(r"(Missing required environment variable|Environment variable not found:|DATABASE_URL.*not set|\.env.*not found)", re.IGNORECASE),
        root_cause="A required environment file (.env) or environment variable is missing.",
        recommended_resolution="Copy the service's .env.example to .env and verify all required variables are populated.",
        can_restart=True,
    ),
    # --- HTTP Health Check Failures ---
    DiagnosticRule(
        id="http_health_refused",
        pattern=re.compile(r"(HTTP health check failed|Connection refused|ConnectError|ReadTimeout|status code 503)", re.IGNORECASE),
        root_cause="The service did not pass its HTTP health or readiness check.",
        recommended_resolution="Inspect the service's live logs for startup errors or database connection issues, then restart the service.",
        can_restart=True,
    ),
]


class ErrorDiagnosticsEngine:
    """Analyzes failures deterministically, records them, and broadcasts updates."""

    def __init__(self, log_manager: LogManager | None = None, max_records: int = 500) -> None:
        self.log_manager = log_manager
        self._records: deque[DiagnosticErrorRecord] = deque(maxlen=max_records)
        self._lock = threading.Lock()

    def analyze(
        self,
        *,
        component: str,
        error_message: str,
        original_logs: str,
        command: str | None = None,
        working_directory: str | None = None,
        exit_code: int | None = None,
        service_id: str | None = None,
        record: bool = True,
    ) -> DiagnosticErrorRecord:
        masked_error = mask_secrets(error_message)
        masked_logs = mask_secrets(original_logs)
        masked_cmd = mask_secrets(command) if command else None
        haystack = f"{masked_error}\n{masked_logs}"

        root_cause = UNKNOWN_ROOT_CAUSE
        resolution = (
            "Review the complete original diagnostic logs below and verify service configuration, "
            "dependencies, and port availability."
        )
        can_restart = bool(service_id)

        for rule in _RULES:
            if rule.pattern.search(haystack):
                root_cause = rule.root_cause
                resolution = rule.recommended_resolution
                can_restart = rule.can_restart or bool(service_id)
                break

        entry = DiagnosticErrorRecord(
            id=str(uuid.uuid4())[:12],
            timestamp=datetime.now(timezone.utc).isoformat(),
            component=component,
            error_message=masked_error,
            command=masked_cmd,
            working_directory=working_directory,
            exit_code=exit_code,
            original_logs=masked_logs,
            root_cause=root_cause,
            recommended_resolution=resolution,
            can_retry=True,
            can_restart=can_restart,
            service_id=service_id,
        )

        if record:
            with self._lock:
                self._records.appendleft(entry)
            if self.log_manager is not None:
                self.log_manager.broadcast_event("error_recorded", entry.model_dump())

        return entry

    def list_errors(self, limit: int = 100) -> list[DiagnosticErrorRecord]:
        with self._lock:
            return list(self._records)[:limit]

    def clear(self) -> None:
        with self._lock:
            self._records.clear()
