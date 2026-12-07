"""Process supervisor that runs server.py and auto-updates from Git."""

import os
from pathlib import Path
import signal
import subprocess
import sys
import time

BASE_DIR = Path(__file__).resolve().parent
ENV_FILE = BASE_DIR / ".env"
SERVER_SCRIPT = BASE_DIR / "server.py"
SUPERVISOR_SCRIPT = Path(__file__).resolve()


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


def main() -> None:
    load_dotenv(ENV_FILE)

    auto_update = os.environ.get("AUTO_UPDATE", "1").strip().lower() not in {"0", "false", "no", "off"}
    interval = max(5, int(os.environ.get("AUTO_UPDATE_INTERVAL", "20")))
    remote = os.environ.get("AUTO_UPDATE_REMOTE", "origin").strip() or "origin"
    branch = os.environ.get("AUTO_UPDATE_BRANCH", "").strip() or current_branch()

    stopping = False
    server_proc: subprocess.Popen | None = None

    def handle_exit(_signum, _frame) -> None:
        nonlocal stopping
        stopping = True
        stop_process(server_proc)
        sys.exit(0)

    signal.signal(signal.SIGINT, handle_exit)
    signal.signal(signal.SIGTERM, handle_exit)

    def spawn_server() -> subprocess.Popen:
        return subprocess.Popen([sys.executable, "-u", str(SERVER_SCRIPT)], cwd=str(BASE_DIR))

    print(
        f"[Supervisor] Starting PocketNode (auto_update={'on' if auto_update else 'off'}, "
        f"interval={interval}s, target={remote}/{branch})",
        flush=True,
    )
    server_proc = spawn_server()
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

            if auto_update and (time.monotonic() - last_check) >= interval:
                last_check = time.monotonic()
                updated, supervisor_changed = check_and_pull(remote, branch)
                if updated and not stopping:
                    print("[Supervisor] Restarting server.py with latest code...", flush=True)
                    stop_process(server_proc)
                    server_proc = None
                    if supervisor_changed:
                        print("[Supervisor] Reloading supervisor.py...", flush=True)
                        os.execv(sys.executable, [sys.executable, "-u", str(SUPERVISOR_SCRIPT)])
                    server_proc = spawn_server()
    finally:
        stop_process(server_proc)


if __name__ == "__main__":
    main()
