"""Dedicated, strictly non-destructive Docker and WSL diagnostics module."""

from __future__ import annotations

import json
import os
import platform
import re
import socket
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.core.models import (
    DockerContainerInfo,
    DockerDiagnosticCheck,
    DockerDiagnosticsReport,
    RequirementStatus,
)
from app.core.subprocess_runner import SubprocessRunner
from app.diagnostics.error_engine import ErrorDiagnosticsEngine
from app.security.masking import mask_secrets


def _is_windows() -> bool:
    return platform.system().lower() == "windows"


def check_port_occupancy(port: int, runner: SubprocessRunner | None = None) -> dict[str, Any]:
    """Check whether a loopback TCP port is occupied and identify the owning process if possible."""
    in_use = False
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.4)
        try:
            in_use = sock.connect_ex(("127.0.0.1", port)) == 0
        except OSError:
            in_use = False

    pid: int | None = None
    process_name: str | None = None
    if in_use and runner is not None:
        if _is_windows():
            res = runner.run(["netstat", "-ano", "-p", "TCP"], timeout=5)
            if res.exit_code == 0:
                pattern = re.compile(rf":({port})\s+\S+\s+LISTENING\s+(\d+)")
                for line in res.stdout.splitlines():
                    match = pattern.search(line)
                    if match:
                        pid = int(match.group(2))
                        break
                if pid:
                    tl = runner.run(["tasklist", "/FI", f"PID eq {pid}", "/FO", "CSV", "/NH"], timeout=5)
                    if tl.exit_code == 0 and tl.stdout.strip():
                        first = tl.stdout.strip().splitlines()[0]
                        parts = [p.strip('"') for p in first.split(",")]
                        if parts and parts[0]:
                            process_name = parts[0]
        else:
            res = runner.run(["ss", "-ltnp"], timeout=5)
            if res.exit_code == 0:
                for line in res.stdout.splitlines():
                    if f":{port} " in line or f":{port}\t" in line:
                        pid_match = re.search(r"pid=(\d+)", line)
                        name_match = re.search(r'\("([^"]+)"', line)
                        if pid_match:
                            pid = int(pid_match.group(1))
                        if name_match:
                            process_name = name_match.group(1)
                        break

    return {
        "port": port,
        "in_use": in_use,
        "pid": pid,
        "process_name": process_name,
    }


def detect_docker_desktop_installed() -> tuple[bool, str]:
    """Detect whether Docker Desktop binary/installation exists on the host."""
    sys_name = platform.system().lower()
    if sys_name == "windows":
        candidates = [
            Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Docker" / "Docker" / "Docker Desktop.exe",
            Path(os.environ.get("LOCALAPPDATA", "")) / "Docker" / "Docker Desktop.exe",
        ]
        for candidate in candidates:
            if candidate.is_file():
                return True, str(candidate)
        return False, "Docker Desktop executable not found in standard Windows installation paths."
    if sys_name == "darwin":
        app_path = Path("/Applications/Docker.app")
        return app_path.exists(), str(app_path) if app_path.exists() else "Docker.app not found."
    return False, "Docker Desktop check is primarily applicable to Windows/macOS; Linux uses Docker Engine."


class DockerDiagnostics:
    """Inspects Docker CLI, Desktop, Engine, Compose, WSL, containers, images, networks, volumes, and ports."""

    def __init__(
        self,
        repo_root: Path,
        runner: SubprocessRunner,
        error_engine: ErrorDiagnosticsEngine | None = None,
        cache_ttl_seconds: float = 30.0,
    ) -> None:
        self.repo_root = repo_root
        self.runner = runner
        self.error_engine = error_engine
        self.compose_file = self.repo_root / "infrastructure" / "docker-compose.local.yml"
        self.cache_ttl_seconds = cache_ttl_seconds
        self._lock = threading.Lock()
        self._cached_report: tuple[float, bool, DockerDiagnosticsReport] | None = None
        self._cached_containers: tuple[float, list[DockerContainerInfo]] | None = None

    def invalidate_cache(self) -> None:
        with self._lock:
            self._cached_report = None
            self._cached_containers = None

    def run_full_diagnostics(self, *, force: bool = False, lite: bool = False) -> DockerDiagnosticsReport:
        now_mono = time.monotonic()
        if not force:
            with self._lock:
                if self._cached_report is not None:
                    ts, was_lite, report = self._cached_report
                    # Reuse cached full report for lite calls, or same-mode report within TTL
                    if (now_mono - ts) < self.cache_ttl_seconds and (not was_lite or lite):
                        return report
        now = datetime.now(timezone.utc).isoformat()
        checks: list[DockerDiagnosticCheck] = []
        containers: list[DockerContainerInfo] = []
        images_summary: list[str] = []
        networks: list[str] = []
        volumes: list[str] = []

        # 1. Docker CLI
        cli_res = self.runner.run(["docker", "--version"], timeout=8)
        cli_available = not cli_res.not_found and cli_res.exit_code == 0
        checks.append(
            DockerDiagnosticCheck(
                id="docker_cli",
                name="Docker CLI",
                status=RequirementStatus.PASS if cli_available else RequirementStatus.FAIL,
                summary=cli_res.stdout.strip() if cli_available else "Docker CLI is not installed or not in PATH.",
                raw_output=mask_secrets(cli_res.combined_output),
                error_detail=None if cli_available else mask_secrets(cli_res.stderr or "Executable 'docker' not found."),
                recommended_resolution=None if cli_available else "Install Docker Desktop (or Docker Engine CLI) and ensure 'docker' is in your PATH.",
            )
        )

        # 2. Docker Desktop detection
        desktop_installed, desktop_detail = detect_docker_desktop_installed()
        checks.append(
            DockerDiagnosticCheck(
                id="docker_desktop",
                name="Docker Desktop Installation",
                status=RequirementStatus.PASS if desktop_installed else RequirementStatus.WARNING,
                summary=f"Detected at {desktop_detail}" if desktop_installed else desktop_detail,
                raw_output=desktop_detail,
                recommended_resolution=None
                if desktop_installed
                else "Install Docker Desktop for Windows (use All-users + Docker VMM if WSL 2 has issues).",
            )
        )

        # 3. WSL check (Windows)
        wsl_applicable = _is_windows()
        wsl_healthy: bool | None = None
        if wsl_applicable:
            wsl_res = self.runner.run(["wsl", "--status"], timeout=10)
            wsl_raw = mask_secrets(wsl_res.combined_output)
            wsl_healthy = not wsl_res.not_found and wsl_res.exit_code == 0 and "REGDB_E_CLASSNOTREG" not in wsl_raw
            if not wsl_healthy and self.error_engine:
                self.error_engine.analyze(
                    component="WSL 2",
                    error_message="WSL status check failed.",
                    original_logs=wsl_raw or "wsl --status failed",
                    command="wsl --status",
                    working_directory=str(self.repo_root),
                    exit_code=wsl_res.exit_code,
                    record=False,
                )
            checks.append(
                DockerDiagnosticCheck(
                    id="wsl_status",
                    name="Windows Subsystem for Linux (WSL)",
                    status=RequirementStatus.PASS if wsl_healthy else RequirementStatus.WARNING,
                    summary="WSL 2 is operational." if wsl_healthy else "WSL check returned an error.",
                    raw_output=wsl_raw,
                    error_detail=None if wsl_healthy else (wsl_raw or "WSL is not installed or failed to respond."),
                    recommended_resolution=None
                    if wsl_healthy
                    else "Run 'wsl --update' in elevated PowerShell, or configure Docker Desktop with Docker VMM backend.",
                )
            )

        # 4. Docker Compose v2
        compose_available = False
        if cli_available:
            comp_res = self.runner.run(["docker", "compose", "version"], timeout=8)
            compose_available = comp_res.exit_code == 0
            checks.append(
                DockerDiagnosticCheck(
                    id="docker_compose",
                    name="Docker Compose v2",
                    status=RequirementStatus.PASS if compose_available else RequirementStatus.FAIL,
                    summary=comp_res.stdout.strip() if compose_available else "Docker Compose v2 plugin is unavailable.",
                    raw_output=mask_secrets(comp_res.combined_output),
                    error_detail=None if compose_available else mask_secrets(comp_res.stderr or comp_res.stdout),
                    recommended_resolution=None if compose_available else "Install or update Docker Desktop to include 'docker compose' v2.",
                )
            )
        else:
            checks.append(
                DockerDiagnosticCheck(
                    id="docker_compose",
                    name="Docker Compose v2",
                    status=RequirementStatus.FAIL,
                    summary="Skipped because Docker CLI is unavailable.",
                    error_detail="Docker CLI not found.",
                    recommended_resolution="Install Docker Desktop with Docker Compose v2.",
                )
            )

        # 5. Docker Engine / Daemon connectivity
        engine_reachable = False
        if cli_available:
            info_res = self.runner.run(["docker", "info", "--format", "{{.ServerVersion}} | {{.OSType}}/{{.Architecture}}"], timeout=10)
            engine_reachable = info_res.exit_code == 0 and bool(info_res.stdout.strip())
            raw_info = mask_secrets(info_res.combined_output)
            if not engine_reachable:
                hint = (
                    "Docker Desktop appears installed but may not be running. Start Docker Desktop and wait for the green engine status."
                    if desktop_installed
                    else "Start the Docker Engine daemon or launch Docker Desktop."
                )
                checks.append(
                    DockerDiagnosticCheck(
                        id="docker_engine",
                        name="Docker Engine Connectivity",
                        status=RequirementStatus.FAIL,
                        summary="Cannot connect to Docker Engine daemon.",
                        raw_output=raw_info,
                        error_detail=raw_info or "Docker daemon did not respond.",
                        recommended_resolution=hint,
                    )
                )
            else:
                checks.append(
                    DockerDiagnosticCheck(
                        id="docker_engine",
                        name="Docker Engine Connectivity",
                        status=RequirementStatus.PASS,
                        summary=f"Connected to Docker Engine ({info_res.stdout.strip()})",
                        raw_output=raw_info,
                    )
                )
        else:
            checks.append(
                DockerDiagnosticCheck(
                    id="docker_engine",
                    name="Docker Engine Connectivity",
                    status=RequirementStatus.FAIL,
                    summary="Docker Engine cannot be checked without Docker CLI.",
                    error_detail="Docker CLI not available.",
                    recommended_resolution="Install and start Docker Desktop.",
                )
            )

        # 6. Containers, Images, Networks, Volumes (only when Engine is reachable)
        if engine_reachable:
            containers = self._inspect_containers(force=force)
            if not lite:
                images_summary = self._list_lines(["docker", "images", "--format", "{{.Repository}}:{{.Tag}} ({{.Size}})"])
                networks = self._list_lines(["docker", "network", "ls", "--format", "{{.Name}} ({{.Driver}})"])
                volumes = self._list_lines(["docker", "volume", "ls", "--format", "{{.Name}}"])

            failed_containers = [
                c for c in containers
                if c.state.lower() in ("exited", "dead", "restarting")
                or (c.health and c.health.lower() == "unhealthy")
                or (c.exit_code is not None and c.exit_code != 0)
            ]
            checks.append(
                DockerDiagnosticCheck(
                    id="docker_containers",
                    name="Project Containers Health",
                    status=RequirementStatus.FAIL if failed_containers else RequirementStatus.PASS,
                    summary=(
                        f"{len(failed_containers)} container(s) unhealthy or exited."
                        if failed_containers
                        else f"{len(containers)} container(s) inspected; no failures detected."
                    ),
                    error_detail="; ".join(
                        f"{c.name} (state={c.state}, exit={c.exit_code}, health={c.health or 'n/a'})"
                        for c in failed_containers
                    )
                    or None,
                    recommended_resolution=(
                        "Inspect container logs below and resolve configuration, port, or database issues before restarting."
                        if failed_containers
                        else None
                    ),
                )
            )

        # 7. Port mapping conflicts for local stack
        port_conflicts: list[dict[str, Any]] = []
        for port in (3306, 4000, 5173, 8080, 8200):
            info = check_port_occupancy(port, None if lite else self.runner)
            if info["in_use"]:
                port_conflicts.append(info)

        if not cli_available:
            overall = "CLI Unavailable"
        elif not engine_reachable:
            overall = "Engine Unavailable"
        elif any(c.status == RequirementStatus.FAIL for c in checks):
            overall = "Degraded"
        else:
            overall = "Healthy"

        report = DockerDiagnosticsReport(
            checked_at=now,
            overall_status=overall,
            cli_available=cli_available,
            desktop_detected=desktop_installed,
            engine_reachable=engine_reachable,
            compose_available=compose_available,
            wsl_applicable=wsl_applicable,
            wsl_healthy=wsl_healthy,
            checks=checks,
            containers=containers,
            images_summary=images_summary[:30],
            networks=networks[:30],
            volumes=volumes[:30],
            port_conflicts=port_conflicts,
        )
        with self._lock:
            self._cached_report = (time.monotonic(), lite, report)
        return report

    def _list_lines(self, cmd: list[str]) -> list[str]:
        res = self.runner.run(cmd, timeout=10)
        if res.exit_code != 0:
            return []
        return [line.strip() for line in res.stdout.splitlines() if line.strip()]

    def _inspect_containers(self, *, force: bool = False) -> list[DockerContainerInfo]:
        now_mono = time.monotonic()
        if not force:
            with self._lock:
                if self._cached_containers is not None and (now_mono - self._cached_containers[0]) < 15.0:
                    return self._cached_containers[1]
        containers: list[DockerContainerInfo] = []
        if self.compose_file.is_file():
            res = self.runner.run(
                ["docker", "compose", "-f", str(self.compose_file), "ps", "-a", "--format", "json"],
                timeout=12,
            )
            if res.exit_code == 0 and res.stdout.strip():
                raw = res.stdout.strip()
                parsed_rows: list[dict[str, Any]] = []
                if raw.startswith("["):
                    try:
                        parsed_rows = json.loads(raw)
                    except json.JSONDecodeError:
                        parsed_rows = []
                else:
                    for line in raw.splitlines():
                        line = line.strip()
                        if not line:
                            continue
                        try:
                            parsed_rows.append(json.loads(line))
                        except json.JSONDecodeError:
                            continue

                for row in parsed_rows:
                    name = str(row.get("Name") or row.get("Names") or "")
                    state = str(row.get("State") or "")
                    status_str = str(row.get("Status") or "")
                    health = str(row.get("Health") or "")
                    exit_code = row.get("ExitCode")
                    if isinstance(exit_code, str) and exit_code.isdigit():
                        exit_code = int(exit_code)
                    elif not isinstance(exit_code, int):
                        exit_code = None

                    recent_logs = ""
                    if name and (
                        state.lower() in ("exited", "dead", "restarting")
                        or health.lower() == "unhealthy"
                        or (exit_code is not None and exit_code != 0)
                    ):
                        log_res = self.runner.run(["docker", "logs", "--tail", "30", name], timeout=8)
                        recent_logs = mask_secrets(log_res.combined_output)

                    containers.append(
                        DockerContainerInfo(
                            id=str(row.get("ID") or ""),
                            name=name,
                            service=str(row.get("Service") or ""),
                            image=str(row.get("Image") or ""),
                            state=state,
                            status=status_str,
                            health=health,
                            exit_code=exit_code,
                            ports=str(row.get("Ports") or ""),
                            recent_logs=recent_logs,
                        )
                    )
        with self._lock:
            self._cached_containers = (time.monotonic(), containers)
        return containers
