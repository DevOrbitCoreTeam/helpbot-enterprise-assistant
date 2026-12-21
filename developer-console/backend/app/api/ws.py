"""Authenticated WebSocket endpoint for real-time logs and service status updates."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status

from app.security.auth import verify_websocket_auth

ws_router = APIRouter()


@ws_router.websocket("/ws")
async def console_websocket(websocket: WebSocket) -> None:
    if not verify_websocket_auth(websocket):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION, reason="Unauthorized")
        return

    await websocket.accept()
    loop = asyncio.get_running_loop()
    log_manager = websocket.app.state.log_manager
    queue = log_manager.subscribe(loop)

    try:
        # Send initial connection confirmation
        await websocket.send_json({"type": "connected", "data": {"status": "authenticated"}})
        while True:
            try:
                event = await asyncio.wait_for(queue.get(), timeout=20.0)
                await websocket.send_json(event)
            except asyncio.TimeoutError:
                await websocket.send_json({"type": "heartbeat", "data": {}})
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        log_manager.unsubscribe(loop, queue)
