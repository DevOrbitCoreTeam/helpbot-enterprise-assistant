"""Safe process manager that reuses existing repository scripts as single source of truth."""

from __future__ import annotations

import os
import platform
import shutil
import subprocess
import threading
import time
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.config import ConsoleSettings
from app.core.models import ActionResponse, LogLevel
from app.core.subprocess_runner import SubprocessRunner
from app.diagnostics.error_engine import ErrorDiagnosticsEngine
from app.logging.log_manager import LogManager
from app.security.masking import mask_secrets
from app.security.validation import validate_command, validate_path_within_root, validate_service_id


def _is_windows() -> bool:
    return platform.system().lower() == "windows"


@dataclass
class ManagedProcess:
    service_id: str
    command: list[str]
    working_directory: str
    process: subprocess.Popen[str]
    started_at: str
    started_monotonic: float
    exit_code: int | None = None
    stopped_by_user: bool = False
    last_error: str | None = None
    recent_output: deque[str] = field(default_factory=lambda: deque(maxlen=80))

    @property
    def is_running(self) -> bool:
        return self.process.poll() is None

    @property
    def pid(self) -> int:
        return self.process.pid

    @property
    def uptime_seconds(self) -> int | None:
        if not self.is_running:
            return None
        return max(0, int(time.monotonic() - self.started_monotonic))


class ProcessManager:
    """Manages project startup via existing scripts and safe individual service lifecycles."""

    def __init__(
        self,
        settings: ConsoleSettings,
        runner: SubprocessRunner,
        log_manager: LogManager,
        error_engine: ErrorDiagnosticsEngine,
    ) -> None:
        self.settings = settings
        self.runner = runner
        self.log_manager = log_manager
        self.error_engine = error_engine
        self._lock = threading.Lock()
        self._processes: dict[str, ManagedProcess] = {}
        self.last_startup_result: dict[str, Any] = {
            "status": "Never Run",
            "timestamp": None,
            "mode": None,
            "message": "No startup has been triggered in this session.",
        }

    @property
    def allowed_service_ids(self) -> set[str]:
        ids = {svc["id"] for svc in self.settings.service_definitions}
        ids.add("all-local")
        return ids

    def get_managed(self, service_id: str) -> ManagedProcess | None:
        with self._lock:
            return self._processes.get(service_id)

    def _resolve_npm(self) -> str:
        if _is_windows():
            return shutil.which("npm.cmd") or shutil.which("npm") or "npm.cmd"
        return shutil.which("npm") or "npm"

    def _resolve_powershell(self) -> str:
        return shutil.which("powershell.exe") or shutil.which("powershell") or shutil.which("pwsh") or "powershell"

    def _resolve_helpbot_python(self) -> Path | None:
        win_py = self.settings.repo_root / "helpbot-service" / ".venv" / "Scripts" / "python.exe"
        if win_py.is_file():
            return win_py
        unix_py = self.settings.repo_root / "helpbot-service" / ".venv" / "bin" / "python"
        if unix_py.is_file():
            return unix_py
        return None

    def _spawn_tracked(
        self,
        *,
        service_id: str,
        command: list[str],
        cwd: Path,
        env_overrides: dict[str, str] | None = None,
        allow_venv_python: Path | None = None,
    ) -> ManagedProcess:
        validated_cmd = validate_command(command, allow_venv_python=allow_venv_python)
        validated_cwd = validate_path_within_root(cwd, self.settings.repo_root)

        with self._lock:
            existing = self._processes.get(service_id)
            if existing and existing.is_running:
                raise RuntimeError(
                    f"Service '{service_id}' is already running (PID {existing.pid}). Duplicate launch blocked."
                )

        env = os.environ.copy()
        if env_overrides:
            env.update(env_overrides)

        creationflags = 0
        if _is_windows() and hasattr(subprocess, "CREATE_NEW_PROCESS_GROUP"):
            creationflags = subprocess.CREATE_NEW_PROCESS_GROUP

        proc = subprocess.Popen(
            validated_cmd,
            cwd=str(validated_cwd),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            shell=False,
            env=env,
            creationflags=creationflags,
        )

        managed = ManagedProcess(
            service_id=service_id,
            command=validated_cmd,
            working_directory=str(validated_cwd),
            process=proc,
            started_at=datetime.now(timezone.utc).isoformat(),
            started_monotonic=time.monotonic(),
        )
        with self._lock:
            self._processes[service_id] = managed

        self.log_manager.append(
            service_id,
            f"Started process (PID {proc.pid}): {' '.join(validated_cmd)}",
            level=LogLevel.INFO,
        )

        threading.Thread(
            target=self._stream_pipe,
            args=(managed, proc.stdout, False),
            daemon=True,
            name=f"log-out-{service_id}",
        ).start()
        threading.Thread(
            target=self._stream_pipe,
            args=(managed, proc.stderr, True),
            daemon=True,
            name=f"log-err-{service_id}",
        ).start()
        threading.Thread(
            target=self._watch_exit,
            args=(managed,),
            daemon=True,
            name=f"watch-{service_id}",
        ).start()
        return managed

    def _stream_pipe(self, managed: ManagedProcess, pipe: Any, is_stderr: bool) -> None:
        if pipe is None:
            return
        try:
            for line in iter(pipe.readline, ""):
                stripped = line.rstrip("\r\n")
                if not stripped:
                    continue
                managed.recent_output.append(mask_secrets(stripped))
                self.log_manager.append(managed.service_id, stripped, is_stderr=is_stderr)
        except Exception:
            pass
        finally:
            try:
                pipe.close()
            except Exception:
                pass

    def _watch_exit(self, managed: ManagedProcess) -> None:
        code = managed.process.wait()
        managed.exit_code = code
        if managed.stopped_by_user:
            self.log_manager.append(
                managed.service_id,
                f"Process (PID {managed.pid}) stopped cleanly (exit code {code}).",
                level=LogLevel.INFO,
            )
            return

        if code != 0:
            raw_logs = "\n".join(managed.recent_output) or f"Process exited with code {code}."
            managed.last_error = f"Process exited unexpectedly with code {code}."
            self.log_manager.append(
                managed.service_id,
                f"Process (PID {managed.pid}) failed with exit code {code}.",
                level=LogLevel.ERROR,
            )
            self.error_engine.analyze(
                component=managed.service_id,
                error_message=f"Service '{managed.service_id}' exited unexpectedly with code {code}.",
                original_logs=raw_logs,
                command=" ".join(managed.command),
                working_directory=managed.working_directory,
                exit_code=code,
                service_id=managed.service_id if managed.service_id != "all-local" else None,
            )

    def run_all_services(self, *, mode: str = "local", migrate: bool = False) -> ActionResponse:
        """Start the complete application using the repository's existing startup script or Docker Compose."""
        now = datetime.now(timezone.utc).isoformat()
        if mode == "docker":
            compose_file = self.settings.repo_root / "infrastructure" / "docker-compose.local.yml"
            cmd = ["docker", "compose", "-f", str(compose_file), "up", "-d", "--build"]
            self.log_manager.append("docker", f"Executing: {' '.join(cmd)}", level=LogLevel.INFO)
            res = self.runner.run(cmd, cwd=self.settings.repo_root, timeout=300)
            ok = res.exit_code == 0 and not res.not_found and not res.timed_out
            err_record = None
            if not ok:
                err_record = self.error_engine.analyze(
                    component="Docker Compose Stack",
                    error_message="Failed to start Docker Compose services.",
                    original_logs=res.combined_output or "Docker Compose command failed.",
                    command=" ".join(cmd),
                    working_directory=str(self.settings.repo_root),
                    exit_code=res.exit_code,
                )
            self.last_startup_result = {
                "status": "Success" if ok else "Failed",
                "timestamp": now,
                "mode": "docker",
                "message": "Docker Compose stack started." if ok else err_record.error_message if err_record else "Failed",
            }
            return ActionResponse(
                ok=ok,
                action="run_all_docker",
                message="Docker Compose stack started." if ok else "Docker Compose startup failed. See Error Diagnostics.",
                command=" ".join(cmd),
                working_directory=str(self.settings.repo_root),
                exit_code=res.exit_code,
                error_record=err_record,
            )

        # Default: reuse the repository's authoritative start-dev.ps1 (Windows) / scripts/start-dev.sh (Unix)
        if _is_windows():
            script_path = self.settings.repo_root / "start-dev.ps1"
            if not script_path.is_file():
                err_record = self.error_engine.analyze(
                    component="Startup Script",
                    error_message="Authoritative start-dev.ps1 script not found at repository root.",
                    original_logs=f"Expected file missing: {script_path}",
                    working_directory=str(self.settings.repo_root),
                )
                return ActionResponse(ok=False, action="run_all_local", message=err_record.error_message, error_record=err_record)
            cmd = [
                self._resolve_powershell(),
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(script_path),
                "-NoWait",
            ]
            if migrate:
                cmd.append("-Migrate")
        else:
            script_path = self.settings.repo_root / "scripts" / "start-dev.sh"
            if not script_path.is_file():
                err_record = self.error_engine.analyze(
                    component="Startup Script",
                    error_message="scripts/start-dev.sh not found.",
                    original_logs=f"Expected file missing: {script_path}",
                    working_directory=str(self.settings.repo_root),
                )
                return ActionResponse(ok=False, action="run_all_local", message=err_record.error_message, error_record=err_record)
            cmd = ["bash", str(script_path)]

        try:
            managed = self._spawn_tracked(
                service_id="all-local",
                command=cmd,
                cwd=self.settings.repo_root,
            )
            self.last_startup_result = {
                "status": "Started",
                "timestamp": now,
                "mode": "local",
                "message": f"Launched repository startup script (PID {managed.pid}).",
            }
            return ActionResponse(
                ok=True,
                action="run_all_local",
                message=f"Launched existing repository startup script (PID {managed.pid}).",
                command=" ".join(managed.command),
                working_directory=managed.working_directory,
                pid=managed.pid,
            )
        except Exception as exc:
            err_record = self.error_engine.analyze(
                component="Startup Script",
                error_message=str(exc),
                original_logs=str(exc),
                command=" ".join(cmd),
                working_directory=str(self.settings.repo_root),
            )
            self.last_startup_result = {
                "status": "Failed",
                "timestamp": now,
                "mode": "local",
                "message": str(exc),
            }
            return ActionResponse(
                ok=False,
                action="run_all_local",
                message=str(exc),
                command=" ".join(cmd),
                working_directory=str(self.settings.repo_root),
                error_record=err_record,
            )

    def start_service(self, service_id: str) -> ActionResponse:
        """Start an individual configured service safely."""
        validate_service_id(service_id, self.allowed_service_ids)
        svc = self.settings.get_service_definition(service_id)
        if not svc:
            raise ValueError(f"Unknown service: {service_id}")

        if service_id == "mysql":
            compose_file = self.settings.repo_root / "infrastructure" / "docker-compose.local.yml"
            cmd = ["docker", "compose", "-f", str(compose_file), "up", "-d", "mysql"]
            self.log_manager.append("mysql", f"Starting MySQL container: {' '.join(cmd)}", level=LogLevel.INFO)
            res = self.runner.run(cmd, cwd=self.settings.repo_root, timeout=120)
            ok = res.exit_code == 0 and not res.not_found
            err_record = None
            if not ok:
                err_record = self.error_engine.analyze(
                    component="MySQL Container",
                    error_message="Failed to start MySQL Docker service.",
                    original_logs=res.combined_output or "docker compose up -d mysql failed.",
                    command=" ".join(cmd),
                    working_directory=str(self.settings.repo_root),
                    exit_code=res.exit_code,
                    service_id="mysql",
                )
            return ActionResponse(
                ok=ok,
                action="start_service",
                message="MySQL container started." if ok else "Failed to start MySQL container.",
                command=" ".join(cmd),
                working_directory=str(self.settings.repo_root),
                exit_code=res.exit_code,
                error_record=err_record,
            )

        if service_id == "campusdesk-api":
            cwd = self.settings.repo_root / "campusdesk-api"
            cmd = [self._resolve_npm(), "run", "dev"]
            allow_py = None
        elif service_id == "campusdesk-demo":
            cwd = self.settings.repo_root / "campusdesk-demo"
            cmd = [self._resolve_npm(), "run", "dev"]
            allow_py = None
        elif service_id == "helpbot-service":
            cwd = self.settings.repo_root / "helpbot-service" / "backend"
            venv_py = self._resolve_helpbot_python()
            if venv_py is None:
                err_record = self.error_engine.analyze(
                    component="helpbot-service",
                    error_message="HelpBot virtual environment (.venv) not found.",
                    original_logs="Expected helpbot-service/.venv/Scripts/python.exe (Windows) or helpbot-service/.venv/bin/python (Unix).",
                    working_directory=str(cwd),
                    service_id="helpbot-service",
                )
                return ActionResponse(ok=False, action="start_service", message=err_record.error_message, error_record=err_record)
            cmd = [str(venv_py), "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8200"]
            allow_py = venv_py
        else:
            raise ValueError(f"Individual start not supported for {service_id}")

        try:
            managed = self._spawn_tracked(
                service_id=service_id,
                command=cmd,
                cwd=cwd,
                allow_venv_python=allow_py,
            )
            return ActionResponse(
                ok=True,
                action="start_service",
                message=f"Started {svc['name']} (PID {managed.pid}).",
                command=" ".join(managed.command),
                working_directory=managed.working_directory,
                pid=managed.pid,
            )
        except Exception as exc:
            err_record = self.error_engine.analyze(
                component=service_id,
                error_message=str(exc),
                original_logs=str(exc),
                command=" ".join(cmd),
                working_directory=str(cwd),
                service_id=service_id,
            )
            return ActionResponse(
                ok=False,
                action="start_service",
                message=str(exc),
                command=" ".join(cmd),
                working_directory=str(cwd),
                error_record=err_record,
            )

    def _terminate_managed(self, managed: ManagedProcess) -> None:
        managed.stopped_by_user = True
        if not managed.is_running:
            return
        try:
            if _is_windows():
                self.runner.run(["taskkill", "/PID", str(managed.pid), "/T", "/F"], timeout=10)
            else:
                managed.process.terminate()
                try:
                    managed.process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    managed.process.kill()
        except Exception:
            try:
                managed.process.kill()
            except Exception:
                pass

    def stop_service(self, service_id: str) -> ActionResponse:
        """Stop an individual managed service cleanly without affecting unrelated processes."""
        validate_service_id(service_id, self.allowed_service_ids)
        if service_id == "mysql":
            compose_file = self.settings.repo_root / "infrastructure" / "docker-compose.local.yml"
            cmd = ["docker", "compose", "-f", str(compose_file), "stop", "mysql"]
            res = self.runner.run(cmd, cwd=self.settings.repo_root, timeout=60)
            ok = res.exit_code == 0 and not res.not_found
            self.log_manager.append("mysql", "Stopped MySQL container." if ok else f"Failed stopping MySQL: {res.combined_output}")
            return ActionResponse(
                ok=ok,
                action="stop_service",
                message="Stopped MySQL container." if ok else "Failed to stop MySQL container.",
                command=" ".join(cmd),
                working_directory=str(self.settings.repo_root),
                exit_code=res.exit_code,
            )

        managed = self.get_managed(service_id)
        if not managed or not managed.is_running:
            return ActionResponse(
                ok=True,
                action="stop_service",
                message=f"Service '{service_id}' is not currently running under console management.",
            )
        self._terminate_managed(managed)
        return ActionResponse(
            ok=True,
            action="stop_service",
            message=f"Stopped '{service_id}' (PID {managed.pid}).",
            pid=managed.pid,
        )

    def restart_service(self, service_id: str) -> ActionResponse:
        """Safely stop then restart a single service."""
        validate_service_id(service_id, self.allowed_service_ids)
        self.stop_service(service_id)
        time.sleep(0.5)
        return self.start_service(service_id)

    def stop_all_services(self, *, include_docker: bool = False) -> ActionResponse:
        """Gracefully stop all managed processes and invoke the repository's stop-dev script."""
        with self._lock:
            managed_list = list(self._processes.values())
        for managed in managed_list:
            self._terminate_managed(managed)

        cmd: list[str] | None = None
        exit_code = 0
        if _is_windows():
            stop_script = self.settings.repo_root / "scripts" / "stop-dev.ps1"
            if stop_script.is_file():
                cmd = [
                    self._resolve_powershell(),
                    "-NoProfile",
                    "-ExecutionPolicy",
                    "Bypass",
                    "-File",
                    str(stop_script),
                ]
                res = self.runner.run(cmd, cwd=self.settings.repo_root, timeout=30)
                exit_code = res.exit_code
        else:
            stop_script = self.settings.repo_root / "scripts" / "stop-dev.sh"
            if stop_script.is_file():
                cmd = ["bash", str(stop_script)]
                res = self.runner.run(cmd, cwd=self.settings.repo_root, timeout=30)
                exit_code = res.exit_code

        if include_docker:
            compose_file = self.settings.repo_root / "infrastructure" / "docker-compose.local.yml"
            if compose_file.is_file():
                self.runner.run(
                    ["docker", "compose", "-f", str(compose_file), "stop"],
                    cwd=self.settings.repo_root,
                    timeout=60,
                )

        self.log_manager.append("console", "Stop All Services completed.", level=LogLevel.INFO)
        return ActionResponse(
            ok=True,
            action="stop_all",
            message="All tracked local development services stopped cleanly.",
            command=" ".join(cmd) if cmd else None,
            working_directory=str(self.settings.repo_root),
            exit_code=exit_code,
        )

    def shutdown_all(self) -> None:
        """Called during FastAPI lifespan shutdown to cleanly stop managed child processes."""
        with self._lock:
            managed_list = list(self._processes.values())
        for managed in managed_list:
            self._terminate_managed(managed)
