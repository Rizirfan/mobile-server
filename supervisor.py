"""Process supervisor that runs server.py and auto-updates from Git."""

import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import threading
import time
from urllib.parse import quote

from discovery import publish_discovery_url

BASE_DIR = Path(__file__).resolve().parent
ENV_FILE = BASE_DIR / ".env"
SERVER_SCRIPT = BASE_DIR / "server.py"
SUPERVISOR_SCRIPT = Path(__file__).resolve()
TUNNEL_URL_FILE = BASE_DIR / ".tunnel_url"

CLOUDFLARE_URL_RE = re.compile(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com")
LOCALHOST_RUN_URL_RE = re.compile(r"https://[a-zA-Z0-9-]+\.(?:lhr\.life|localhost\.run)")


def load_dotenv(path: Path) -> None:
    if not path.is_file():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


def run_git(*args: str, timeout: int = 15) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    return subprocess.run(
        ["git", "-C", str(BASE_DIR), *args],
        capture_output=True,
        text=True,
        timeout=timeout,
        env=env,
    )


def current_branch(default: str = "main") -> str:
    res = run_git("rev-parse", "--abbrev-ref", "HEAD", timeout=5)
    if res.returncode == 0 and res.stdout.strip() and res.stdout.strip() != "HEAD":
        return res.stdout.strip()
    return default


def check_and_pull(remote: str, branch: str) -> tuple[bool, bool]:
    """Return (updated, supervisor_changed)."""
    fetch = run_git("fetch", remote, branch, "--quiet", timeout=20)
    if fetch.returncode != 0:
        err = fetch.stderr.strip() or "network error"
        print(f"[AutoUpdate] git fetch skipped: {err}", flush=True)
        return False, False

    local = run_git("rev-parse", "HEAD", timeout=5)
    upstream = run_git("rev-parse", f"{remote}/{branch}", timeout=5)
    if local.returncode != 0 or upstream.returncode != 0:
        return False, False

    local_sha = local.stdout.strip()
    upstream_sha = upstream.stdout.strip()
    if local_sha == upstream_sha:
        return False, False

    diff = run_git("diff", "--name-only", local_sha, upstream_sha, timeout=5)
    changed_files = set(diff.stdout.splitlines()) if diff.returncode == 0 else set()

    print(
        f"[AutoUpdate] Update found ({local_sha[:7]} -> {upstream_sha[:7]}), pulling...",
        flush=True,
    )
    pull = run_git("pull", "--ff-only", remote, branch, timeout=20)
    if pull.returncode != 0:
        print(
            f"[AutoUpdate] git pull --ff-only failed (keeping running server): {pull.stderr.strip()}",
            flush=True,
        )
        return False, False

    print("[AutoUpdate] Pull succeeded.", flush=True)
    return True, ("supervisor.py" in changed_files)


def stop_process(proc: subprocess.Popen | None) -> None:
    if proc is None or proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=5)


def resolve_tunnel_command(mode: str, port: int) -> tuple[str, list[str], re.Pattern[str]] | None:
    """Return (provider_name, command, url_regex) for a free HTTPS tunnel, or None."""
    if mode in {"0", "off", "false", "no", "none"}:
        return None

    cf_bin = shutil.which("cloudflared")
    ssh_bin = shutil.which("ssh")

    if mode in {"auto", "cloudflared", "cloudflare"}:
        if cf_bin:
            return (
                "cloudflared",
                [
                    cf_bin,
                    "tunnel",
                    "--no-autoupdate",
                    "--edge-ip-version",
                    "4",
                    "--protocol",
                    "http2",
                    "--url",
                    f"http://127.0.0.1:{port}",
                ],
                CLOUDFLARE_URL_RE,
            )
        if mode in {"cloudflared", "cloudflare"}:
            print("[Tunnel] cloudflared not found. Run: pkg install cloudflared -y", flush=True)
            return None

    if mode in {"localhost.run", "ssh"}:
        if ssh_bin:
            return (
                "localhost.run",
                [
                    ssh_bin,
                    "-o",
                    "StrictHostKeyChecking=accept-new",
                    "-o",
                    "ServerAliveInterval=30",
                    "-R",
                    f"80:127.0.0.1:{port}",
                    "nokey@localhost.run",
                ],
                LOCALHOST_RUN_URL_RE,
            )
        print("[Tunnel] ssh not found. Run: pkg install openssh -y", flush=True)
        return None

    if mode == "auto":
        print(
            "[Tunnel] cloudflared not installed (run: pkg install cloudflared -y, "
            "or set TUNNEL_MODE=localhost.run in .env).",
            flush=True,
        )
    return None


def print_tunnel_banner(provider: str, url: str, frontend_url: str) -> None:
    try:
        TUNNEL_URL_FILE.write_text(f"{url}\n", encoding="utf-8")
    except OSError:
        pass
    if os.environ.get("DISCOVERY_GIST_ID", "").strip() and os.environ.get("GITHUB_GIST_TOKEN", "").strip():
        ok, msg = publish_discovery_url(url)
        if ok:
            print(f"[Discovery] Published active URL to Gist ({os.environ['DISCOVERY_GIST_ID']})", flush=True)
        else:
            print(f"[Discovery] Could not publish URL to Gist: {msg}", flush=True)
    print("", flush=True)
    print("============================================================", flush=True)
    print(f"[Tunnel] Mobile backend LIVE via {provider} (100% free)", flush=True)
    print(f"[Tunnel] Backend URL:  {url}", flush=True)
    if frontend_url:
        print(f"[Tunnel] Open Render:  {frontend_url}/?backend={quote(url, safe='')}", flush=True)
    else:
        print(f"[Tunnel] Render query: ?backend={quote(url, safe='')}", flush=True)
    print("============================================================", flush=True)
    print("", flush=True)


def stream_tunnel_output(
    proc: subprocess.Popen,
    provider: str,
    pattern: re.Pattern[str],
    frontend_url: str,
) -> None:
    announced_url = ""
    assert proc.stdout is not None
    for line in proc.stdout:
        match = pattern.search(line)
        if match and match.group(0) != announced_url:
            announced_url = match.group(0)
            print_tunnel_banner(provider, announced_url, frontend_url)
        elif "error" in line.lower() or "failed" in line.lower():
            print(f"[Tunnel:{provider}] {line.rstrip()}", flush=True)


def main() -> None:
    load_dotenv(ENV_FILE)

    port = int(os.environ.get("PORT", "8080"))
    tunnel_mode = os.environ.get("TUNNEL_MODE", "auto").strip().lower() or "auto"
    frontend_url = os.environ.get("FRONTEND_URL", "").strip().rstrip("/")

    auto_update = os.environ.get("AUTO_UPDATE", "1").strip().lower() not in {"0", "false", "no", "off"}
    interval = max(5, int(os.environ.get("AUTO_UPDATE_INTERVAL", "20")))
    remote = os.environ.get("AUTO_UPDATE_REMOTE", "origin").strip() or "origin"
    branch = os.environ.get("AUTO_UPDATE_BRANCH", "").strip() or current_branch()

    stopping = False
    server_proc: subprocess.Popen | None = None
    tunnel_proc: subprocess.Popen | None = None

    def handle_exit(_signum, _frame) -> None:
        nonlocal stopping
        stopping = True
        stop_process(tunnel_proc)
        stop_process(server_proc)
        sys.exit(0)

    signal.signal(signal.SIGINT, handle_exit)
    signal.signal(signal.SIGTERM, handle_exit)

    def spawn_server() -> subprocess.Popen:
        return subprocess.Popen([sys.executable, "-u", str(SERVER_SCRIPT)], cwd=str(BASE_DIR))

    tunnel_spec = resolve_tunnel_command(tunnel_mode, port)

    def spawn_tunnel() -> subprocess.Popen | None:
        if tunnel_spec is None:
            return None
        provider, cmd, pattern = tunnel_spec
        print(f"[Tunnel] Starting free {provider} tunnel -> http://127.0.0.1:{port} ...", flush=True)
        proc = subprocess.Popen(
            cmd,
            cwd=str(BASE_DIR),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
        )
        threading.Thread(
            target=stream_tunnel_output,
            args=(proc, provider, pattern, frontend_url),
            daemon=True,
        ).start()
        return proc

    print(
        f"[Supervisor] Starting PocketNode (auto_update={'on' if auto_update else 'off'}, "
        f"interval={interval}s, target={remote}/{branch})",
        flush=True,
    )
    server_proc = spawn_server()
    tunnel_proc = spawn_tunnel()
    last_check = time.monotonic()

    try:
        while not stopping:
            time.sleep(1)

            if server_proc.poll() is not None and not stopping:
                code = server_proc.returncode
                print(f"[Supervisor] server.py exited with code {code}; restarting in 3s...", flush=True)
                time.sleep(3)
                if not stopping:
                    server_proc = spawn_server()
                    last_check = time.monotonic()
                continue

            if tunnel_proc is not None and tunnel_proc.poll() is not None and not stopping:
                print(f"[Tunnel] Exited with code {tunnel_proc.returncode}; restarting in 5s...", flush=True)
                time.sleep(5)
                if not stopping:
                    tunnel_proc = spawn_tunnel()

            if auto_update and (time.monotonic() - last_check) >= interval:
                last_check = time.monotonic()
                updated, supervisor_changed = check_and_pull(remote, branch)
                if updated and not stopping:
                    print("[Supervisor] Restarting server.py with latest code...", flush=True)
                    stop_process(server_proc)
                    server_proc = None
                    if supervisor_changed:
                        print("[Supervisor] Reloading supervisor.py...", flush=True)
                        stop_process(tunnel_proc)
                        os.execv(sys.executable, [sys.executable, "-u", str(SUPERVISOR_SCRIPT)])
                    server_proc = spawn_server()
    finally:
        stop_process(tunnel_proc)
        stop_process(server_proc)


if __name__ == "__main__":
    main()
