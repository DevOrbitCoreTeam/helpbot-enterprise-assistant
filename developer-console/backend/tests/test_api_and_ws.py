"""Integration tests for FastAPI authentication, REST endpoints, confirmation gates, and WebSocket security."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.core.config import ConsoleSettings
from app.main import create_app


def test_rest_authentication_enforced(test_settings: ConsoleSettings) -> None:
    app = create_app(settings=test_settings)
    with TestClient(app) as client:
        # Public ping works
        assert client.get("/api/public/ping").status_code == 200

        # Protected endpoints fail without token or with wrong token
        assert client.get("/api/overview").status_code == 401
        assert client.get("/api/overview", headers={"X-Console-Token": "wrong"}).status_code == 401

        # Protected endpoints succeed with valid Bearer or X-Console-Token
        headers = {"Authorization": f"Bearer {test_settings.session_token}"}
        cfg = client.get("/api/config", headers=headers)
        assert cfg.status_code == 200
        assert cfg.json()["security"]["bind_host"] == "127.0.0.1"
        assert cfg.json()["security"]["command_allowlist_enforced"] is True

        # Invalid service ID rejected with 400
        bad_svc = client.post("/api/services/evil;rm/start", headers=headers)
        assert bad_svc.status_code == 400

        # Stop-all without confirmation rejected with 400
        unconfirmed = client.post("/api/actions/stop-all", headers=headers, json={"confirmed": False})
        assert unconfirmed.status_code == 400


def test_websocket_authentication_and_live_log_streaming(test_settings: ConsoleSettings) -> None:
    app = create_app(settings=test_settings)
    with TestClient(app) as client:
        # Unauthenticated WebSocket rejected with policy violation (1008)
        with pytest.raises(WebSocketDisconnect) as exc_info:
            with client.websocket_connect("/ws?token=invalid-token"):
                pass
        assert exc_info.value.code == 1008

        # Authenticated WebSocket connects and receives masked live log events
        with client.websocket_connect(f"/ws?token={test_settings.session_token}") as ws:
            first = ws.receive_json()
            assert first["type"] == "connected"

            app.state.log_manager.append("campusdesk-api", "Booting with ERP_SECRET_KEY=my-secret-value")
            log_evt = ws.receive_json()
            assert log_evt["type"] == "log"
            assert "my-secret-value" not in log_evt["data"]["message"]
            assert "***REDACTED***" in log_evt["data"]["message"]
