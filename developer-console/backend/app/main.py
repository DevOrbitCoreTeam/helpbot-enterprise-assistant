"""FastAPI application factory for the HelpBot Local Developer Console."""

from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import public_router, router as api_router
from app.api.ws import ws_router
from app.core.config import ConsoleSettings, load_settings
from app.core.subprocess_runner import SubprocessRunner
from app.diagnostics.docker_diagnostics import DockerDiagnostics
from app.diagnostics.error_engine import ErrorDiagnosticsEngine
from app.diagnostics.requirements_checker import RequirementsChecker
from app.logging.log_manager import LogManager
from app.monitoring.service_monitor import ServiceMonitor
from app.services.process_manager import ProcessManager


def create_app(settings: ConsoleSettings | None = None) -> FastAPI:
    """Create and wire the localhost-only HelpBot Developer Console FastAPI app."""
    resolved_settings = settings or load_settings()

    runner = SubprocessRunner(resolved_settings.repo_root)
    log_manager = LogManager(
        logs_dir=resolved_settings.logs_dir,
        max_entries=resolved_settings.max_log_entries,
    )
    error_engine = ErrorDiagnosticsEngine(
        log_manager=log_manager,
        max_records=resolved_settings.max_error_entries,
    )
    docker_diagnostics = DockerDiagnostics(
        repo_root=resolved_settings.repo_root,
        runner=runner,
        error_engine=error_engine,
    )
    requirements_checker = RequirementsChecker(
        settings=resolved_settings,
        runner=runner,
        docker_diag=docker_diagnostics,
    )
    process_manager = ProcessManager(
        settings=resolved_settings,
        runner=runner,
        log_manager=log_manager,
        error_engine=error_engine,
    )
    service_monitor = ServiceMonitor(
        settings=resolved_settings,
        process_manager=process_manager,
        docker_diag=docker_diagnostics,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        log_manager.append(
            "console",
            f"HelpBot Local Developer Console ready on http://{resolved_settings.host}:{resolved_settings.port}",
        )
        try:
            yield
        finally:
            log_manager.append("console", "Shutting down Developer Console and stopping managed services...")
            process_manager.shutdown_all()

    app = FastAPI(
        title="HelpBot Local Developer Console",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )

    # Strictly allow loopback origins only
    allowed_origins = [
        f"http://127.0.0.1:{resolved_settings.port}",
        f"http://localhost:{resolved_settings.port}",
    ]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Console-Token"],
    )

    app.state.settings = resolved_settings
    app.state.runner = runner
    app.state.log_manager = log_manager
    app.state.error_engine = error_engine
    app.state.docker_diagnostics = docker_diagnostics
    app.state.requirements_checker = requirements_checker
    app.state.process_manager = process_manager
    app.state.service_monitor = service_monitor

    app.include_router(public_router)
    app.include_router(api_router)
    app.include_router(ws_router)

    # Serve static dashboard frontend
    frontend_dir = resolved_settings.frontend_dir
    if frontend_dir.is_dir():
        css_dir = frontend_dir / "css"
        js_dir = frontend_dir / "js"
        if css_dir.is_dir():
            app.mount("/css", StaticFiles(directory=str(css_dir)), name="css")
        if js_dir.is_dir():
            app.mount("/js", StaticFiles(directory=str(js_dir)), name="js")

        @app.get("/", include_in_schema=False)
        def serve_index() -> FileResponse:
            return FileResponse(str(frontend_dir / "index.html"))

    return app


app = create_app()
