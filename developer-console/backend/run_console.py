"""Single-instance launcher for the HelpBot Local Developer Console.

Binds strictly to 127.0.0.1, generates a cryptographic session token, prevents
multiple console instances, and opens the dashboard automatically in the browser.
"""

from __future__ import annotations

import os
import secrets
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

# Ensure developer-console/backend is on sys.path
BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import uvicorn  # noqa: E402

from app.core.config import load_settings  # noqa: E402
from app.main import create_app  # noqa: E402


def _is_console_already_running(host: str, port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://{host}:{port}/api/public/ping", timeout=1.0) as resp:
            return resp.status == 200 and b"helpbot-developer-console" in resp.read()
    except Exception:
        return False


def _is_port_busy(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.4)
        return sock.connect_ex((host, port)) == 0


def _open_browser_when_ready(host: str, port: int, token: str) -> None:
    url = f"http://{host}:{port}/?token={token}"
    ping_url = f"http://{host}:{port}/api/public/ping"
    for _ in range(40):
        time.sleep(0.25)
        try:
            with urllib.request.urlopen(ping_url, timeout=0.8) as resp:
                if resp.status == 200:
                    webbrowser.open(url)
                    return
        except Exception:
            continue


def main() -> int:
    host = "127.0.0.1"
    port = int(os.environ.get("DEV_CONSOLE_PORT", "9100"))

    if _is_console_already_running(host, port):
        print(f"[Developer Console] Another instance is already running at http://{host}:{port}.")
        print("[Developer Console] Close the existing console window first or use the already-open browser tab.")
        return 0

    if _is_port_busy(host, port):
        print(f"[ERROR] Port {port} on {host} is already occupied by another application.")
        print("Set DEV_CONSOLE_PORT to a free port (e.g., set DEV_CONSOLE_PORT=9105) and relaunch.")
        return 1

    token = os.environ.get("DEV_CONSOLE_TOKEN") or secrets.token_urlsafe(32)
    os.environ["DEV_CONSOLE_TOKEN"] = token

    settings = load_settings(port=port, session_token=token)
    application = create_app(settings=settings)

    print("==================================================================")
    print("  HelpBot Enterprise Assistant — Local Developer Console")
    print("==================================================================")
    print(f"  Dashboard URL : http://{host}:{port}/?token={token}")
    print(f"  Bind Address  : {host}:{port} (localhost only)")
    print("  Security      : Session token required | Command allowlist active")
    print("  Shutdown      : Press Ctrl+C in this window to stop cleanly.")
    print("==================================================================")

    if os.environ.get("DEV_CONSOLE_NO_BROWSER", "").lower() not in ("1", "true", "yes"):
        threading.Thread(
            target=_open_browser_when_ready,
            args=(host, port, token),
            daemon=True,
        ).start()

    uvicorn.run(
        application,
        host=host,
        port=port,
        log_level="warning",
        access_log=False,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
