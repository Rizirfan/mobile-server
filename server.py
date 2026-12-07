"""Lightweight static + status HTTP server for Termux / mobile hosting."""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import platform
import socket
import time

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
START_TIME = time.monotonic()

HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "8080"))


class MobileServerHandler(SimpleHTTPRequestHandler):
    """Serve static assets strictly from public/ plus JSON health/status APIs."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def _send_json(self, payload: dict, status: int = 200) -> None:
        body = json.dumps(payload, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        route = self.path.split("?", 1)[0]
        if route == "/health":
            self._send_json({"status": "ok"})
            return
        if route == "/api/status":
            self._send_json(
                {
                    "status": "online",
                    "uptime_seconds": round(time.monotonic() - START_TIME, 1),
                    "arch": platform.machine() or "unknown",
                    "system": platform.system(),
                    "hostname": socket.gethostname(),
                    "port": PORT,
                }
            )
            return
        super().do_GET()


def main() -> None:
    if not PUBLIC_DIR.is_dir():
        raise FileNotFoundError(f"Static directory missing: {PUBLIC_DIR}")

    server = ThreadingHTTPServer((HOST, PORT), MobileServerHandler)
    print(f"PocketNode listening on http://{HOST}:{PORT} (root: {PUBLIC_DIR})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down PocketNode.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
