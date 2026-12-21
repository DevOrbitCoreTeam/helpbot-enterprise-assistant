"""Local session token authentication for REST API and WebSocket connections."""

from __future__ import annotations

import hmac

from fastapi import Depends, HTTPException, Request, WebSocket, status


def _extract_bearer(header_value: str | None) -> str | None:
    if not header_value:
        return None
    parts = header_value.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


def _is_loopback_host(host: str | None) -> bool:
    if not host:
        return True  # TestClient / internal transport
    return host in ("127.0.0.1", "::1", "localhost", "testclient")


def verify_token_value(provided: str | None, expected: str) -> bool:
    if not provided or not expected:
        return False
    return hmac.compare_digest(provided.encode("utf-8"), expected.encode("utf-8"))


async def require_console_auth(request: Request) -> None:
    """FastAPI dependency enforcing loopback origin and valid local session token."""
    client_host = request.client.host if request.client else None
    if not _is_loopback_host(client_host):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Remote connections to the Developer Console are forbidden.",
        )

    expected_token: str = request.app.state.settings.session_token
    provided = (
        _extract_bearer(request.headers.get("authorization"))
        or request.headers.get("x-console-token")
        or request.query_params.get("token")
    )
    if not verify_token_value(provided, expected_token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing Developer Console session token.",
        )


def verify_websocket_auth(websocket: WebSocket) -> bool:
    """Verify loopback origin and session token for WebSocket connections."""
    client_host = websocket.client.host if websocket.client else None
    if not _is_loopback_host(client_host):
        return False
    expected_token: str = websocket.app.state.settings.session_token
    provided = (
        websocket.query_params.get("token")
        or _extract_bearer(websocket.headers.get("authorization"))
        or websocket.headers.get("x-console-token")
    )
    return verify_token_value(provided, expected_token)


AuthDependency = Depends(require_console_auth)
