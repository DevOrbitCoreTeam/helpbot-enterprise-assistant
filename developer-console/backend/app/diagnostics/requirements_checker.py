"""Real environment validation engine for the HelpBot Enterprise Assistant repository."""

from __future__ import annotations

import importlib.util
import platform
import re
import socket
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse

from app.core.config import ConsoleSettings
from app.core.models import RequirementItem, RequirementsReport, RequirementStatus
from app.core.subprocess_runner import SubprocessRunner
from app.diagnostics.docker_diagnostics import DockerDiagnostics, check_port_occupancy
from app.security.masking import mask_secrets


def _parse_version_tuple(text: str) -> tuple[int, ...] | None:
    match = re.search(r"(\d+)\.(\d+)(?:\.(\d+))?", text)
    if not match:
        return None
    major = int(match.group(1))
    minor = int(match.group(2))
    patch = int(match.group(3) or 0)
    return (major, minor, patch)


def parse_env_file(path: Path) -> dict[str, str]:
    """Parse KEY=VALUE pairs from a .env file without mutating os.environ."""
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for raw_line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        if key:
            values[key] = val
    return values


def check_mysql_tcp(database_url: str | None) -> tuple[bool, str, str | None]:
    """Check TCP connectivity to the MySQL host and port specified in DATABASE_URL."""
    host = "127.0.0.1"
    port = 3306
    if database_url:
        try:
            parsed = urlparse(database_url)
            if parsed.hostname:
                host = parsed.hostname
            if parsed.port:
                port = parsed.port
        except ValueError:
            pass
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(1.2)
        try:
            code = sock.connect_ex((host, port))
            if code == 0:
                return True, f"TCP reachable at {host}:{port}", None
            return False, f"Unreachable at {host}:{port}", f"Connection refused or timed out on {host}:{port} (errno {code})."
        except OSError as exc:
            return False, f"Unreachable at {host}:{port}", str(exc)


class RequirementsChecker:
    """Validates actual runtime tools, versions, dependencies, scripts, env vars, ports, and DB."""

    def __init__(
        self,
        settings: ConsoleSettings,
        runner: SubprocessRunner,
        docker_diag: DockerDiagnostics,
        cache_ttl_seconds: float = 30.0,
    ) -> None:
        self.settings = settings
        self.runner = runner
        self.docker_diag = docker_diag
        self.cache_ttl_seconds = cache_ttl_seconds
        self._lock = threading.Lock()
        self._cached_report: tuple[float, RequirementsReport] | None = None

    def run_all(self, *, force: bool = False, docker_report=None) -> RequirementsReport:
        now_mono = time.monotonic()
        if not force and docker_report is None:
            with self._lock:
                if self._cached_report is not None and (now_mono - self._cached_report[0]) < self.cache_ttl_seconds:
                    return self._cached_report[1]
        now = datetime.now(timezone.utc).isoformat()
        items: list[RequirementItem] = []

        items.append(self._check_git(now))
        items.append(self._check_node(now))
        items.append(self._check_npm(now))
        items.append(self._check_python(now))
        items.append(self._check_pip(now))
        items.append(self._check_console_python_packages(now))
        items.append(self._check_backend_dependencies(now))
        items.append(self._check_prisma_client(now))
        items.append(self._check_frontend_dependencies(now))
        items.append(self._check_helpbot_optional_venv(now))

        # Docker & WSL checks
        docker_report = docker_report or self.docker_diag.run_full_diagnostics(force=force, lite=True)
        items.append(
            RequirementItem(
                id="docker_cli",
                name="Docker CLI",
                category="Docker & Containers",
                mandatory=False,
                expected="Docker CLI v24+ (for MySQL container / full Docker stack)",
                detected=next((c.summary for c in docker_report.checks if c.id == "docker_cli"), "Not detected"),
                status=RequirementStatus.PASS if docker_report.cli_available else RequirementStatus.WARNING,
                failure_reason=None if docker_report.cli_available else "Docker CLI is not installed or not in PATH.",
                recommended_resolution=None if docker_report.cli_available else "Install Docker Desktop if you plan to run MySQL or the full stack in Docker.",
                checked_at=now,
            )
        )
        items.append(
            RequirementItem(
                id="docker_engine",
                name="Docker Engine Connectivity",
                category="Docker & Containers",
                mandatory=False,
                expected="Running Docker Engine daemon",
                detected=next((c.summary for c in docker_report.checks if c.id == "docker_engine"), "Unavailable"),
                status=RequirementStatus.PASS if docker_report.engine_reachable else RequirementStatus.WARNING,
                failure_reason=None
                if docker_report.engine_reachable
                else next((c.error_detail for c in docker_report.checks if c.id == "docker_engine"), "Docker Engine unreachable."),
                recommended_resolution=None
                if docker_report.engine_reachable
                else "Start Docker Desktop and wait until the engine is ready.",
                checked_at=now,
            )
        )
        items.append(
            RequirementItem(
                id="docker_compose",
                name="Docker Compose v2",
                category="Docker & Containers",
                mandatory=False,
                expected="docker compose v2.x",
                detected=next((c.summary for c in docker_report.checks if c.id == "docker_compose"), "Unavailable"),
                status=RequirementStatus.PASS if docker_report.compose_available else RequirementStatus.WARNING,
                failure_reason=None if docker_report.compose_available else "Docker Compose v2 plugin not available.",
                recommended_resolution=None if docker_report.compose_available else "Install/update Docker Desktop with Compose v2.",
                checked_at=now,
            )
        )
        if docker_report.wsl_applicable:
            wsl_check = next((c for c in docker_report.checks if c.id == "wsl_status"), None)
            items.append(
                RequirementItem(
                    id="wsl_availability",
                    name="WSL 2 Availability",
                    category="Docker & Containers",
                    mandatory=False,
                    expected="Operational WSL 2 (or Docker VMM backend)",
                    detected=wsl_check.summary if wsl_check else "Not checked",
                    status=RequirementStatus.PASS if docker_report.wsl_healthy else RequirementStatus.WARNING,
                    failure_reason=wsl_check.error_detail if wsl_check and not docker_report.wsl_healthy else None,
                    recommended_resolution=wsl_check.recommended_resolution if wsl_check and not docker_report.wsl_healthy else None,
                    checked_at=now,
                )
            )

        # Repository structure, scripts, config files, env files & vars
        items.append(self._check_required_directories(now))
        items.append(self._check_startup_scripts(now))
        items.append(self._check_config_files(now))
        items.extend(self._check_env_files_and_vars(now))

        # Ports & Database connectivity
        items.append(self._check_ports(now))
        items.append(self._check_database_connectivity(now))

        mandatory_items = [i for i in items if i.mandatory]
        optional_items = [i for i in items if not i.mandatory]
        mandatory_passed = sum(1 for i in mandatory_items if i.status == RequirementStatus.PASS)
        optional_passed = sum(1 for i in optional_items if i.status == RequirementStatus.PASS)

        report = RequirementsReport(
            checked_at=now,
            all_mandatory_passed=(mandatory_passed == len(mandatory_items)),
            mandatory_passed=mandatory_passed,
            mandatory_total=len(mandatory_items),
            optional_passed=optional_passed,
            optional_total=len(optional_items),
            items=items,
        )
        with self._lock:
            self._cached_report = (time.monotonic(), report)
        return report

    def _check_git(self, now: str) -> RequirementItem:
        res = self.runner.run(["git", "--version"], timeout=6)
        ok = not res.not_found and res.exit_code == 0 and "git version" in res.stdout.lower()
        return RequirementItem(
            id="git",
            name="Git CLI",
            category="Core Runtimes",
            mandatory=True,
            expected="Git 2.x",
            detected=res.stdout.strip() if ok else "Not found",
            status=RequirementStatus.PASS if ok else RequirementStatus.FAIL,
            failure_reason=None if ok else mask_secrets(res.combined_output or "git executable not found in PATH."),
            recommended_resolution=None if ok else "Install Git for Windows (https://git-scm.com/download/win) and reopen the console.",
            checked_at=now,
        )

    def _check_node(self, now: str) -> RequirementItem:
        min_major = int(self.settings.services_config.get("requirements", {}).get("min_node_major", 18))
        res = self.runner.run(["node", "--version"], timeout=6)
        ver = _parse_version_tuple(res.stdout) if res.exit_code == 0 else None
        ok = not res.not_found and res.exit_code == 0 and ver is not None and ver[0] >= min_major
        reason = None
        if res.not_found or res.exit_code != 0:
            reason = mask_secrets(res.combined_output or "node executable not found in PATH.")
        elif ver is None:
            reason = f"Unable to parse Node.js version from output: {res.stdout.strip()!r}"
        elif ver[0] < min_major:
            reason = f"Detected Node.js {res.stdout.strip()}, which is below minimum v{min_major}."
        return RequirementItem(
            id="nodejs",
            name="Node.js Runtime",
            category="Core Runtimes",
            mandatory=True,
            expected=f"Node.js >= v{min_major}.0.0 (v20 LTS recommended)",
            detected=res.stdout.strip() if res.exit_code == 0 else "Not found",
            status=RequirementStatus.PASS if ok else RequirementStatus.FAIL,
            failure_reason=reason,
            recommended_resolution=None if ok else f"Install Node.js {min_major}+ (20 LTS recommended) from https://nodejs.org/.",
            checked_at=now,
        )

    def _check_npm(self, now: str) -> RequirementItem:
        npm_bin = "npm.cmd" if platform.system().lower() == "windows" else "npm"
        res = self.runner.run([npm_bin, "--version"], timeout=8)
        if res.not_found and npm_bin == "npm.cmd":
            res = self.runner.run(["npm", "--version"], timeout=8)
        ok = not res.not_found and res.exit_code == 0 and _parse_version_tuple(res.stdout) is not None
        return RequirementItem(
            id="npm",
            name="npm Package Manager",
            category="Core Runtimes",
            mandatory=True,
            expected="npm >= 9.x",
            detected=f"v{res.stdout.strip()}" if ok else "Not found",
            status=RequirementStatus.PASS if ok else RequirementStatus.FAIL,
            failure_reason=None if ok else mask_secrets(res.combined_output or "npm is not available in PATH."),
            recommended_resolution=None if ok else "Reinstall Node.js LTS which bundles npm.",
            checked_at=now,
        )

    def _check_python(self, now: str) -> RequirementItem:
        min_ver_str = str(self.settings.services_config.get("requirements", {}).get("min_python_version", "3.10"))
        min_ver = _parse_version_tuple(min_ver_str) or (3, 10, 0)
        py_cmd = "python" if platform.system().lower() == "windows" else "python3"
        res = self.runner.run([py_cmd, "--version"], timeout=6)
        if res.not_found and py_cmd == "python3":
            res = self.runner.run(["python", "--version"], timeout=6)
        raw = res.stdout.strip() or res.stderr.strip()
        ver = _parse_version_tuple(raw) if res.exit_code == 0 else None
        ok = not res.not_found and res.exit_code == 0 and ver is not None and ver >= min_ver
        return RequirementItem(
            id="python",
            name="Python Runtime",
            category="Core Runtimes",
            mandatory=True,
            expected=f"Python >= {min_ver_str}",
            detected=raw if res.exit_code == 0 else f"Active: {sys.version.split()[0]} (PATH check failed)",
            status=RequirementStatus.PASS if ok else RequirementStatus.FAIL,
            failure_reason=None if ok else (mask_secrets(res.combined_output) or f"Python {min_ver_str}+ required."),
            recommended_resolution=None if ok else "Install Python 3.11+ and check 'Add python.exe to PATH'.",
            checked_at=now,
        )

    def _check_pip(self, now: str) -> RequirementItem:
        py_cmd = "python" if platform.system().lower() == "windows" else "python3"
        res = self.runner.run([py_cmd, "-m", "pip", "--version"], timeout=8)
        ok = not res.not_found and res.exit_code == 0 and "pip " in res.stdout.lower()
        return RequirementItem(
            id="pip",
            name="pip Package Installer",
            category="Core Runtimes",
            mandatory=True,
            expected="pip available via 'python -m pip'",
            detected=res.stdout.strip().split(" from ")[0] if ok else "Unavailable",
            status=RequirementStatus.PASS if ok else RequirementStatus.FAIL,
            failure_reason=None if ok else mask_secrets(res.combined_output or "pip module not functional."),
            recommended_resolution=None if ok else "Run 'python -m ensurepip --upgrade' or reinstall Python with pip enabled.",
            checked_at=now,
        )

    def _check_console_python_packages(self, now: str) -> RequirementItem:
        required = ("fastapi", "uvicorn", "pydantic", "httpx")
        missing = [pkg for pkg in required if importlib.util.find_spec(pkg) is None]
        ok = len(missing) == 0
        return RequirementItem(
            id="console_python_packages",
            name="Developer Console Python Packages",
            category="Dependencies",
            mandatory=True,
            expected=", ".join(required),
            detected="All required packages importable" if ok else f"Missing: {', '.join(missing)}",
            status=RequirementStatus.PASS if ok else RequirementStatus.FAIL,
            failure_reason=None if ok else f"Missing Python packages: {', '.join(missing)}",
            recommended_resolution=None if ok else "Run 'pip install -r developer-console/backend/requirements.txt'.",
            checked_at=now,
        )

    def _check_backend_dependencies(self, now: str) -> RequirementItem:
        nm = self.settings.repo_root / "campusdesk-api" / "node_modules"
        express_dir = nm / "express"
        ok = nm.is_dir() and express_dir.is_dir()
        return RequirementItem(
            id="backend_deps",
            name="Backend Dependencies (campusdesk-api)",
            category="Dependencies",
            mandatory=False,
            expected="campusdesk-api/node_modules installed",
            detected="Installed" if ok else "Not installed yet (start-dev.ps1 auto-installs)",
            status=RequirementStatus.PASS if ok else RequirementStatus.WARNING,
            failure_reason=None if ok else "campusdesk-api/node_modules is missing.",
            recommended_resolution=None if ok else "Run 'cd campusdesk-api && npm install' (or let start-dev.ps1 install automatically).",
            checked_at=now,
        )

    def _check_prisma_client(self, now: str) -> RequirementItem:
        prisma_client = self.settings.repo_root / "campusdesk-api" / "node_modules" / ".prisma" / "client"
        ok = prisma_client.is_dir()
        return RequirementItem(
            id="prisma_client",
            name="Prisma Client Generated",
            category="Dependencies",
            mandatory=False,
            expected="campusdesk-api/node_modules/.prisma/client",
            detected="Generated" if ok else "Not generated yet (start-dev.ps1 auto-generates)",
            status=RequirementStatus.PASS if ok else RequirementStatus.WARNING,
            failure_reason=None if ok else "Prisma Client has not been generated yet.",
            recommended_resolution=None if ok else "Run 'cd campusdesk-api && npx prisma generate'.",
            checked_at=now,
        )

    def _check_frontend_dependencies(self, now: str) -> RequirementItem:
        nm = self.settings.repo_root / "campusdesk-demo" / "node_modules"
        vite_dir = nm / "vite"
        ok = nm.is_dir() and vite_dir.is_dir()
        return RequirementItem(
            id="frontend_deps",
            name="Frontend Dependencies (campusdesk-demo)",
            category="Dependencies",
            mandatory=False,
            expected="campusdesk-demo/node_modules installed",
            detected="Installed" if ok else "Not installed yet (start-dev.ps1 auto-installs)",
            status=RequirementStatus.PASS if ok else RequirementStatus.WARNING,
            failure_reason=None if ok else "campusdesk-demo/node_modules is missing.",
            recommended_resolution=None if ok else "Run 'cd campusdesk-demo && npm install' (or let start-dev.ps1 install automatically).",
            checked_at=now,
        )

    def _check_helpbot_optional_venv(self, now: str) -> RequirementItem:
        venv_win = self.settings.repo_root / "helpbot-service" / ".venv" / "Scripts" / "python.exe"
        venv_unix = self.settings.repo_root / "helpbot-service" / ".venv" / "bin" / "python"
        found = venv_win if venv_win.is_file() else (venv_unix if venv_unix.is_file() else None)
        return RequirementItem(
            id="helpbot_venv",
            name="HelpBot AI Service Virtualenv",
            category="Dependencies",
            mandatory=False,
            expected="helpbot-service/.venv (Optional; required only for local HelpBot AI)",
            detected=str(found.relative_to(self.settings.repo_root)) if found else "Not configured (optional)",
            status=RequirementStatus.PASS if found else RequirementStatus.WARNING,
            failure_reason=None if found else "Optional helpbot-service/.venv not found; start-dev.ps1 skips HelpBot when absent.",
            recommended_resolution=None if found else "Create venv in helpbot-service/: 'python -m venv .venv && .venv\\Scripts\\pip install -r requirements.txt'.",
            checked_at=now,
        )

    def _check_required_directories(self, now: str) -> RequirementItem:
        required_dirs = ["campusdesk-api", "campusdesk-demo", "helpbot-service", "infrastructure", "scripts"]
        missing = [d for d in required_dirs if not (self.settings.repo_root / d).is_dir()]
        ok = len(missing) == 0
        return RequirementItem(
            id="required_dirs",
            name="Repository Directories",
            category="Project Structure",
            mandatory=True,
            expected=", ".join(required_dirs),
            detected="All 5 core directories present" if ok else f"Missing: {', '.join(missing)}",
            status=RequirementStatus.PASS if ok else RequirementStatus.FAIL,
            failure_reason=None if ok else f"Missing repository directories: {', '.join(missing)}",
            recommended_resolution=None if ok else "Ensure the full repository snapshot from Hotfix/Redact-Myprofile was extracted intact.",
            checked_at=now,
        )

    def _check_startup_scripts(self, now: str) -> RequirementItem:
        required_scripts = ["start-dev.ps1", "scripts/start-dev.ps1", "scripts/stop-dev.ps1"]
        missing = [s for s in required_scripts if not (self.settings.repo_root / s).is_file()]
        ok = len(missing) == 0
        return RequirementItem(
            id="startup_scripts",
            name="Repository Startup & Shutdown Scripts",
            category="Project Structure",
            mandatory=True,
            expected=", ".join(required_scripts),
            detected="All scripts present" if ok else f"Missing: {', '.join(missing)}",
            status=RequirementStatus.PASS if ok else RequirementStatus.FAIL,
            failure_reason=None if ok else f"Missing required scripts: {', '.join(missing)}",
            recommended_resolution=None if ok else "Restore missing scripts from Hotfix/Redact-Myprofile.",
            checked_at=now,
        )

    def _check_config_files(self, now: str) -> RequirementItem:
        required_files = [
            "infrastructure/docker-compose.local.yml",
            "campusdesk-api/package.json",
            "campusdesk-api/prisma/schema.prisma",
            "campusdesk-demo/package.json",
            "developer-console/config/services.json",
        ]
        missing = [f for f in required_files if not (self.settings.repo_root / f).is_file()]
        ok = len(missing) == 0
        return RequirementItem(
            id="config_files",
            name="Project Configuration Files",
            category="Project Structure",
            mandatory=True,
            expected="Docker Compose, package.json, Prisma schema, services.json",
            detected="All configuration files present" if ok else f"Missing: {', '.join(missing)}",
            status=RequirementStatus.PASS if ok else RequirementStatus.FAIL,
            failure_reason=None if ok else f"Missing configuration files: {', '.join(missing)}",
            recommended_resolution=None if ok else "Verify complete repository extraction.",
            checked_at=now,
        )

    def _check_env_files_and_vars(self, now: str) -> list[RequirementItem]:
        results: list[RequirementItem] = []
        for svc in self.settings.service_definitions:
            env_rel = svc.get("env_file")
            example_rel = svc.get("env_example")
            req_vars: list[str] = svc.get("required_env_vars", [])
            if not env_rel:
                continue
            env_path = self.settings.repo_root / env_rel
            example_path = self.settings.repo_root / example_rel if example_rel else None
            exists = env_path.is_file()
            parsed = parse_env_file(env_path) if exists else {}
            missing_vars = [v for v in req_vars if not parsed.get(v)]

            if exists and not missing_vars:
                status = RequirementStatus.PASS
                detected = f"{env_rel} present ({len(req_vars)}/{len(req_vars)} required vars set)"
                reason = None
                resolution = None
            elif not exists and example_path and example_path.is_file():
                status = RequirementStatus.WARNING
                detected = f"{env_rel} not created yet ({example_rel} available)"
                reason = f"{env_rel} does not exist yet (start-dev.ps1 copies {example_rel} automatically for API/Frontend)."
                resolution = f"Copy {example_rel} to {env_rel} and customize values as needed."
            elif exists and missing_vars:
                status = RequirementStatus.WARNING
                detected = f"{env_rel} missing vars: {', '.join(missing_vars)}"
                reason = f"Missing required environment variables in {env_rel}: {', '.join(missing_vars)}"
                resolution = f"Add {', '.join(missing_vars)} to {env_rel} using {example_rel} as reference."
            else:
                status = RequirementStatus.FAIL
                detected = f"Missing {env_rel} and {example_rel}"
                reason = f"Neither {env_rel} nor {example_rel} exists."
                resolution = f"Restore {example_rel} from repository."

            results.append(
                RequirementItem(
                    id=f"env_{svc['id']}",
                    name=f"Environment Config ({svc['id']})",
                    category="Environment & Config",
                    mandatory=False,
                    expected=f"{env_rel} with {', '.join(req_vars)}",
                    detected=detected,
                    status=status,
                    failure_reason=reason,
                    recommended_resolution=resolution,
                    checked_at=now,
                )
            )
        return results

    def _check_ports(self, now: str) -> RequirementItem:
        ports = self.settings.services_config.get("requirements", {}).get("ports_to_check", [3306, 4000, 5173, 8200])
        occupied = []
        for port in ports:
            info = check_port_occupancy(int(port), None)
            if info["in_use"]:
                proc = f"{info['process_name']} (PID {info['pid']})" if info["pid"] else "unknown process"
                occupied.append(f":{port} [{proc}]")
        if not occupied:
            return RequirementItem(
                id="ports_availability",
                name="Required Local Ports",
                category="Network & Database",
                mandatory=False,
                expected=f"Ports {', '.join(str(p) for p in ports)} checked",
                detected="All application ports are currently free",
                status=RequirementStatus.PASS,
                checked_at=now,
            )
        return RequirementItem(
            id="ports_availability",
            name="Required Local Ports",
            category="Network & Database",
            mandatory=False,
            expected=f"Ports {', '.join(str(p) for p in ports)} checked",
            detected=f"In use: {', '.join(occupied)}",
            status=RequirementStatus.WARNING,
            failure_reason=f"Occupied ports detected: {', '.join(occupied)}. (Note: port 3306 in use is expected when MySQL is running.)",
            recommended_resolution="If unexpected conflicts exist on 4000/5173/8200, stop the conflicting process or use 'Stop All Services'.",
            checked_at=now,
        )

    def _check_database_connectivity(self, now: str) -> RequirementItem:
        api_env = parse_env_file(self.settings.repo_root / "campusdesk-api" / ".env")
        if not api_env:
            api_env = parse_env_file(self.settings.repo_root / "campusdesk-api" / ".env.example")
        db_url = api_env.get("DATABASE_URL")
        ok, detected, err = check_mysql_tcp(db_url)
        return RequirementItem(
            id="database_connectivity",
            name="MySQL Database Connectivity",
            category="Network & Database",
            mandatory=False,
            expected="MySQL 8.0 reachable on 127.0.0.1:3306",
            detected=detected,
            status=RequirementStatus.PASS if ok else RequirementStatus.WARNING,
            failure_reason=None if ok else f"{err} CampusDesk API requires MySQL to serve data.",
            recommended_resolution=None if ok else "Start MySQL via 'Start Docker Services' (docker compose -f infrastructure/docker-compose.local.yml up -d mysql) or start local MySQL 8.0.",
            checked_at=now,
        )
