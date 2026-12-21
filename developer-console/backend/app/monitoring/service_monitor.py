"""Real-time service monitoring with genuine HTTP, readiness, TCP, and Docker health checks."""

from __future__ import annotations

import socket
from datetime import datetime, timezone
from typing import Any

import httpx

from app.core.config import ConsoleSettings
from app.core.models import ServiceRuntimeInfo, ServiceStatus
from app.diagnostics.docker_diagnostics import DockerDiagnostics
from app.diagnostics.requirements_checker import check_mysql_tcp, parse_env_file
from app.services.process_manager import ProcessManager


def _http_probe(url: str, timeout: float = 1.5) -> tuple[bool, int | None, str]:
    try:
        with httpx.Client(timeout=timeout, follow_redirects=True) as client:
            resp = client.get(url)
            if 200 <= resp.status_code < 400:
                return True, resp.status_code, f"HTTP {resp.status_code}"
            return False, resp.status_code, f"HTTP {resp.status_code}: {resp.text[:160]}"
    except Exception as exc:
        return False, None, str(exc)


def _tcp_probe(host: str, port: int, timeout: float = 0.6) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(timeout)
        try:
            return sock.connect_ex((host, port)) == 0
        except OSError:
            return False


class ServiceMonitor:
    """Evaluates live status and health for every service declared in services.json."""

    def __init__(
        self,
        settings: ConsoleSettings,
        process_manager: ProcessManager,
        docker_diag: DockerDiagnostics,
    ) -> None:
        self.settings = settings
        self.process_manager = process_manager
        self.docker_diag = docker_diag

    def get_all_services_status(self) -> list[ServiceRuntimeInfo]:
        now = datetime.now(timezone.utc).isoformat()
        docker_containers_by_service: dict[str, Any] = {}
        try:
            # Lightweight container lookup only if docker compose is reachable
            containers = self.docker_diag._inspect_containers()
            for c in containers:
                if c.service:
                    docker_containers_by_service[c.service] = c
        except Exception:
            pass

        results: list[ServiceRuntimeInfo] = []
        status_map: dict[str, ServiceStatus] = {}

        for svc in self.settings.service_definitions:
            info = self._inspect_single_service(svc, now, docker_containers_by_service, status_map)
            status_map[svc["id"]] = info.status
            results.append(info)

        return results

    def _inspect_single_service(
        self,
        svc: dict[str, Any],
        now: str,
        docker_map: dict[str, Any],
        prior_statuses: dict[str, ServiceStatus],
    ) -> ServiceRuntimeInfo:
        svc_id = svc["id"]
        port = svc.get("port")
        host = svc.get("host", "127.0.0.1")
        hc = svc.get("health_check", {})
        managed = self.process_manager.get_managed(svc_id)
        all_local = self.process_manager.get_managed("all-local")
        docker_svc_name = svc.get("docker_service")
        container = docker_map.get(docker_svc_name) if docker_svc_name else None

        pid: int | None = managed.pid if managed and managed.is_running else None
        started_at = managed.started_at if managed else None
        uptime = managed.uptime_seconds if managed else None
        exit_code = managed.exit_code if managed else None
        last_error = managed.last_error if managed else None
        command = " ".join(managed.command) if managed else None
        working_dir = managed.working_directory if managed else str(self.settings.repo_root / svc.get("directory", ""))
        container_name = container.name if container else None

        # Perform actual health check
        health_ok = False
        health_detail = "Not checked"
        if hc.get("type") == "tcp":
            api_env = parse_env_file(self.settings.repo_root / "campusdesk-api" / ".env")
            ok, det, err = check_mysql_tcp(api_env.get("DATABASE_URL"))
            health_ok = ok
            health_detail = det
            if not ok and err:
                last_error = last_error or err
        elif hc.get("type") == "http" and hc.get("url"):
            ok, code, det = _http_probe(hc["url"])
            health_ok = ok
            health_detail = det
            # Check readiness endpoint too (e.g., campusdesk-api /api/ready checks MySQL)
            if ok and hc.get("readiness_url"):
                r_ok, r_code, r_det = _http_probe(hc["readiness_url"])
                if not r_ok:
                    health_ok = False
                    health_detail = f"API up ({det}), but readiness failed ({r_det})"
                    last_error = health_detail
                else:
                    health_detail = f"API healthy & database ready ({r_det})"

        # Determine accurate ServiceStatus enum
        depends_on: list[str] = svc.get("depends_on", [])
        waiting_dep = any(
            prior_statuses.get(dep) not in (ServiceStatus.HEALTHY, ServiceStatus.RUNNING)
            for dep in depends_on
        )

        if health_ok:
            status = ServiceStatus.HEALTHY
        elif managed and managed.is_running:
            if waiting_dep:
                status = ServiceStatus.WAITING_FOR_DEPENDENCY
            elif (managed.uptime_seconds or 0) < 12:
                status = ServiceStatus.STARTING
            else:
                status = ServiceStatus.UNHEALTHY
        elif managed and managed.stopped_by_user:
            status = ServiceStatus.STOPPED
        elif managed and managed.exit_code not in (None, 0):
            status = ServiceStatus.FAILED
        elif container:
            c_state = container.state.lower()
            c_health = (container.health or "").lower()
            if c_state == "running":
                if c_health == "unhealthy":
                    status = ServiceStatus.UNHEALTHY
                    last_error = f"Container {container.name} reported unhealthy."
                elif c_health == "starting":
                    status = ServiceStatus.STARTING
                else:
                    status = ServiceStatus.RUNNING
            elif c_state in ("exited", "dead"):
                status = ServiceStatus.FAILED if (container.exit_code or 0) != 0 else ServiceStatus.STOPPED
                if container.exit_code:
                    last_error = f"Container {container.name} exited with code {container.exit_code}."
            else:
                status = ServiceStatus.STOPPED
        elif port and _tcp_probe(host, int(port)):
            # Port is open (e.g., launched via all-local or external terminal), but health check didn't pass
            status = ServiceStatus.UNHEALTHY
            last_error = last_error or f"Port {port} is open, but health check failed: {health_detail}"
        elif all_local and all_local.is_running and (all_local.uptime_seconds or 0) < 20:
            status = ServiceStatus.STARTING
        else:
            status = ServiceStatus.NOT_STARTED

        controls: list[str] = []
        if svc.get("independent_control", False):
            if status in (ServiceStatus.NOT_STARTED, ServiceStatus.STOPPED, ServiceStatus.FAILED):
                controls = ["start"]
            else:
                controls = ["restart", "stop"]

        return ServiceRuntimeInfo(
            id=svc_id,
            name=svc["name"],
            type=svc["type"],
            required=bool(svc.get("required", False)),
            status=status,
            pid=pid,
            container_name=container_name,
            url=svc.get("url"),
            port=port,
            command=command,
            working_directory=working_dir,
            started_at=started_at,
            uptime_seconds=uptime,
            last_health_check=now,
            health_detail=health_detail,
            exit_code=exit_code,
            last_error=last_error,
            available_controls=controls,
        )
