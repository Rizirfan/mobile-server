"""Process supervisor that runs server.py and auto-updates from Git."""

import base64
import json
import os
from pathlib import Path
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from urllib.parse import quote, urlparse

from discovery import publish_discovery_url

BASE_DIR = Path(__file__).resolve().parent
ENV_FILE = BASE_DIR / ".env"
SERVER_SCRIPT = BASE_DIR / "server.py"
SUPERVISOR_SCRIPT = Path(__file__).resolve()
TUNNEL_URL_FILE = BASE_DIR / ".tunnel_url"
CONFIG_JS_FILE = BASE_DIR / "public" / "config.js"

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


_GIT_LOCK = threading.RLock()


def check_and_pull(remote: str, branch: str) -> tuple[bool, bool]:
    """Return (updated, supervisor_changed)."""
    with _GIT_LOCK:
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

        # If local is strictly ahead (for instance an unpushed commit), do not treat upstream as newer.
        behind = run_git("rev-list", "--count", f"HEAD..{remote}/{branch}", timeout=5)
        if behind.returncode == 0 and behind.stdout.strip() == "0":
            return False, False

        diff = run_git("diff", "--name-only", local_sha, upstream_sha, timeout=5)
        changed_files = set(diff.stdout.splitlines()) if diff.returncode == 0 else set()

        print(
            f"[AutoUpdate] Update found ({local_sha[:7]} -> {upstream_sha[:7]}), pulling...",
            flush=True,
        )
        pull = run_git("pull", "--ff-only", remote, branch, timeout=20)
        if pull.returncode != 0:
            # If local diverged only from auto-saved public/config.js, drop that unpushed commit cleanly and fast-forward.
            mb_res = run_git("merge-base", "HEAD", f"{remote}/{branch}", timeout=5)
            merge_base = mb_res.stdout.strip() if mb_res.returncode == 0 else ""
            if merge_base:
                ahead_files_res = run_git("diff", "--name-only", merge_base, "HEAD", timeout=5)
                ahead_files = (
                    {f.strip() for f in ahead_files_res.stdout.splitlines() if f.strip()}
                    if ahead_files_res.returncode == 0
                    else set()
                )
                if ahead_files and ahead_files <= {"public/config.js"}:
                    run_git("reset", "--soft", merge_base, timeout=10)
                    run_git("checkout", "HEAD", "--", "public/config.js", timeout=10)
                    retry_pull = run_git("pull", "--ff-only", remote, branch, timeout=20)
                    if retry_pull.returncode == 0:
                        print("[AutoUpdate] Synced past auto-config commit cleanly.", flush=True)
                        return True, ("supervisor.py" in changed_files)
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
    cf_token = os.environ.get("CLOUDFLARED_TUNNEL_TOKEN", "").strip()

    if mode in {"auto", "cloudflared", "cloudflare"}:
        if cf_bin and cf_token:
            return (
                "cloudflared-named",
                [
                    cf_bin,
                    "tunnel",
                    "--no-autoupdate",
                    "--edge-ip-version",
                    "4",
                    "--protocol",
                    "http2",
                    "run",
                    "--token",
                    cf_token,
                ],
                CLOUDFLARE_URL_RE,
            )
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


GIST_ID_JS_RE = re.compile(r'DISCOVERY_GIST_ID\s*:\s*"([^"]*)"')
BACKEND_URL_JS_RE = re.compile(r'BACKEND_URL\s*:\s*"([^"]*)"')


def _env_flag(name: str, default: bool = True) -> bool:
    raw = os.environ.get(name, "1" if default else "0").strip().lower()
    return raw not in {"0", "false", "no", "off"}


def render_config_js(backend_url: str, gist_id: str = "", config_path: Path = CONFIG_JS_FILE) -> str:
    """Return the public/config.js contents for the active backend URL."""
    existing = config_path.read_text(encoding="utf-8") if config_path.is_file() else ""
    resolved_gist = gist_id.strip()
    if not resolved_gist and existing:
        match = GIST_ID_JS_RE.search(existing)
        if match:
            resolved_gist = match.group(1).strip()

    return (
        "// Auto-managed by supervisor.py or Render build.\n"
        "window.POCKETNODE_CONFIG = {\n"
        f"  BACKEND_URL: {json.dumps(backend_url.strip().rstrip('/'))},\n"
        f"  DISCOVERY_GIST_ID: {json.dumps(resolved_gist)},\n"
        "};\n"
    )


def write_config_js(backend_url: str, gist_id: str = "", config_path: Path = CONFIG_JS_FILE) -> bool:
    """Write public/config.js with the live tunnel URL; return True if content changed."""
    existing = config_path.read_text(encoding="utf-8") if config_path.is_file() else ""
    content = render_config_js(backend_url, gist_id=gist_id, config_path=config_path)
    if existing == content:
        return False
    config_path.parent.mkdir(parents=True, exist_ok=True)
    config_path.write_text(content, encoding="utf-8")
    return True


def github_repo_slug(remote: str = "origin") -> str:
    """Return owner/repo from git remote (or GITHUB_REPO env override)."""
    override = os.environ.get("GITHUB_REPO", "").strip().strip("/")
    if override:
        return override
    target_remote = (remote or os.environ.get("AUTO_UPDATE_REMOTE", "origin")).strip() or "origin"
    res = run_git("remote", "get-url", target_remote, timeout=5)
    if res.returncode != 0:
        return ""
    url = res.stdout.strip()
    match = re.search(r"github\.com[:/]+([^/\s]+)/([^/\s]+?)(?:\.git)?$", url, re.I)
    if not match:
        return ""
    return f"{match.group(1)}/{match.group(2)}"


def _github_api_request(
    url: str, token: str, method: str = "GET", payload: dict | None = None
) -> tuple[int, dict, str]:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "PocketNode-Supervisor",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            body = resp.read().decode("utf-8")
            return resp.status, (json.loads(body) if body else {}), ""
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            detail = exc.read().decode("utf-8", "replace")[:300]
        except Exception:
            pass
        return exc.code, {}, detail or f"HTTP {exc.code}"
    except Exception as exc:
        return 0, {}, str(exc)


def _sync_local_after_api_commit(remote: str, branch: str) -> tuple[bool, str]:
    """Fast-forward local git metadata after a repository API commit without touching files."""
    target_remote = (remote or os.environ.get("AUTO_UPDATE_REMOTE", "origin")).strip() or "origin"
    target_branch = (branch or current_branch()).strip() or "main"
    with _GIT_LOCK:
        fetch = run_git("fetch", target_remote, target_branch, "--quiet", timeout=20)
        if fetch.returncode != 0:
            return False, fetch.stderr.strip() or "git fetch failed"
        upstream = f"{target_remote}/{target_branch}"
        ancestor = run_git("merge-base", "--is-ancestor", "HEAD", upstream, timeout=10)
        if ancestor.returncode != 0:
            return False, "local branch has unpushed commits"
        staged = run_git("diff", "--cached", "--name-only", timeout=10)
        staged_files = {f.strip() for f in staged.stdout.splitlines() if f.strip()}
        if staged_files - {"public/config.js"}:
            return False, "other staged changes present"
        reset = run_git("reset", "--mixed", upstream, timeout=15)
        if reset.returncode != 0:
            return False, reset.stderr.strip() or "git reset failed"
    return True, f"{target_remote}/{target_branch}"


def update_repo_config_via_api(
    backend_url: str,
    gist_id: str = "",
    remote: str = "",
    branch: str = "",
) -> tuple[bool, str]:
    """Update public/config.js through the GitHub Contents API (no git credentials needed)."""
    token = (
        os.environ.get("GITHUB_REPO_TOKEN", "").strip()
        or os.environ.get("GITHUB_GIST_TOKEN", "").strip()
    )
    if not token:
        return False, "GITHUB_REPO_TOKEN or GITHUB_GIST_TOKEN not set"

    target_remote = (remote or os.environ.get("AUTO_UPDATE_REMOTE", "origin")).strip() or "origin"
    target_branch = (
        branch
        or os.environ.get("GITHUB_BRANCH", "").strip()
        or current_branch()
    ).strip() or "main"
    repo = github_repo_slug(target_remote)
    if not repo:
        return False, "Could not detect GitHub repository from git remote (set GITHUB_REPO)"

    content = render_config_js(backend_url, gist_id=gist_id)
    content_path = os.environ.get("GITHUB_CONFIG_PATH", "public/config.js").strip().strip("/")
    api_url = f"https://api.github.com/repos/{repo}/contents/{content_path}?ref={quote(target_branch, safe='')}"

    status, current, error = _github_api_request(api_url, token)
    sha = ""
    if status == 200:
        try:
            cached = base64.b64decode(current.get("content", "")).decode("utf-8")
            if cached == content:
                return True, "unchanged"
            sha = current.get("sha", "")
        except Exception:
            return False, "Could not decode current repository config.js"
    elif status != 404:
        return False, error or f"GitHub API HTTP {status}"

    payload = {
        "message": "[publish] update mobile backend address",
        "content": base64.b64encode(content.encode("utf-8")).decode("ascii"),
        "branch": target_branch,
    }
    if sha:
        payload["sha"] = sha

    status, data, error = _github_api_request(
        f"https://api.github.com/repos/{repo}/contents/{content_path}",
        token,
        method="PUT",
        payload=payload,
    )
    if status not in {200, 201}:
        if status == 403:
            return False, "GitHub token needs Contents write access to the repository"
        return False, error or f"GitHub API HTTP {status}"

    sync_ok, sync_detail = _sync_local_after_api_commit(target_remote, target_branch)
    if not sync_ok:
        return True, f"{repo}@{target_branch} (local sync pending: {sync_detail})"
    return True, f"{repo}@{target_branch}"



def auto_push_config(
    url: str,
    remote: str = "",
    branch: str = "",
    config_path: Path = CONFIG_JS_FILE,
) -> tuple[bool, str]:
    """Save active tunnel URL to public/config.js and auto-push to Git if enabled."""
    gist_id = os.environ.get("DISCOVERY_GIST_ID", "").strip()

    # Keep tracked public/config.js untouched when disabled so git pull stays conflict-free long term.
    if not _env_flag("AUTO_PUSH_CONFIG", default=False):
        return False, "disabled"

    target_remote = (remote or os.environ.get("AUTO_UPDATE_REMOTE", "origin")).strip() or "origin"
    target_branch = (branch or os.environ.get("AUTO_UPDATE_BRANCH", "")).strip() or current_branch()

    # If a GitHub token is configured in .env, push config.js cleanly via Contents API first.
    if config_path == CONFIG_JS_FILE and (
        os.environ.get("GITHUB_REPO_TOKEN", "").strip()
        or os.environ.get("GITHUB_GIST_TOKEN", "").strip()
    ):
        api_ok, api_detail = update_repo_config_via_api(
            url,
            gist_id=gist_id,
            remote=target_remote,
            branch=target_branch,
        )
        if api_ok:
            write_config_js(url, gist_id=gist_id, config_path=config_path)
            return (api_detail != "unchanged"), api_detail

    try:
        rel_config = config_path.resolve().relative_to(BASE_DIR.resolve()).as_posix()
    except ValueError:
        rel_config = "public/config.js"

    with _GIT_LOCK:
        # Stay fast-forward aligned with remote before committing public/config.js.
        fetch_res = run_git("fetch", target_remote, target_branch, "--quiet", timeout=20)
        if fetch_res.returncode == 0:
            run_git("merge", "--ff-only", f"{target_remote}/{target_branch}", timeout=15)

        write_config_js(url, gist_id=gist_id, config_path=config_path)

        head_res = run_git("rev-parse", "HEAD", timeout=5)
        pre_commit_sha = head_res.stdout.strip() if head_res.returncode == 0 else ""

        add_res = run_git("add", rel_config)
        if add_res.returncode != 0:
            return False, add_res.stderr.strip() or "git add failed"

        diff_res = run_git("diff", "--cached", "--quiet", "--", rel_config)
        if diff_res.returncode == 0:
            return False, "unchanged"

        commit_res = run_git(
            "-c",
            "user.name=PocketNode Auto",
            "-c",
            "user.email=pocketnode@local",
            "commit",
            "-m",
            "[auto] update mobile backend tunnel url",
            "--",
            rel_config,
        )
        if commit_res.returncode != 0:
            return False, commit_res.stderr.strip() or commit_res.stdout.strip() or "git commit failed"

        push_res = run_git("push", target_remote, target_branch, timeout=30)
        if push_res.returncode != 0:
            # Never leave a local diverged auto-commit behind if push is not configured.
            if pre_commit_sha:
                run_git("reset", "--soft", pre_commit_sha, timeout=10)
                run_git("reset", "HEAD", "--", rel_config, timeout=10)
                run_git("checkout", "HEAD", "--", rel_config, timeout=10)
            return False, push_res.stderr.strip() or push_res.stdout.strip() or "git push failed"

    return True, f"{target_remote}/{target_branch}"


def _publish_tunnel_async(url: str, remote: str, branch: str) -> None:
    if os.environ.get("DISCOVERY_GIST_ID", "").strip() and os.environ.get("GITHUB_GIST_TOKEN", "").strip():
        ok, msg = publish_discovery_url(url)
        if ok:
            print(f"[Discovery] Published active URL to Gist ({os.environ['DISCOVERY_GIST_ID']})", flush=True)
        else:
            print(f"[Discovery] Could not publish URL to Gist: {msg}", flush=True)

    pushed, detail = auto_push_config(url, remote=remote, branch=branch)
    if pushed:
        print(f"[Discovery] Auto-pushed public/config.js -> {detail} (Web auto-sync active)", flush=True)
    elif detail == "unchanged":
        print("[Discovery] public/config.js already matches active tunnel URL", flush=True)
    elif detail == "disabled":
        pass
    else:
        print(f"[Discovery] Saved public/config.js locally (auto-push skipped: {detail})", flush=True)


def print_tunnel_banner(
    provider: str,
    url: str,
    frontend_url: str,
    remote: str = "",
    branch: str = "",
) -> None:
    try:
        TUNNEL_URL_FILE.write_text(f"{url}\n", encoding="utf-8")
    except OSError:
        pass
    threading.Thread(
        target=_publish_tunnel_async,
        args=(url, remote, branch),
        daemon=True,
    ).start()
    print("", flush=True)
    print("============================================================", flush=True)
    print(f"[Tunnel] Mobile backend LIVE via {provider} (100% free)", flush=True)
    print(f"[Tunnel] Backend URL:  {url}", flush=True)
    if frontend_url:
        print(f"[Tunnel] Open Web App: {frontend_url}/?backend={quote(url, safe='')}", flush=True)
    else:
        print(f"[Tunnel] Query param:  ?backend={quote(url, safe='')}", flush=True)
    print("[Tunnel] Running live — leave this terminal open (Ctrl+C to stop).", flush=True)
    print("============================================================", flush=True)
    print("", flush=True)


def stream_tunnel_output(
    proc: subprocess.Popen,
    provider: str,
    pattern: re.Pattern[str],
    frontend_url: str,
    remote: str = "",
    branch: str = "",
) -> None:
    announced_url = ""
    assert proc.stdout is not None
    for line in proc.stdout:
        match = pattern.search(line)
        if match and match.group(0) != announced_url:
            announced_url = match.group(0)
            print_tunnel_banner(provider, announced_url, frontend_url, remote=remote, branch=branch)
        elif "error" in line.lower() or "failed" in line.lower():
            print(f"[Tunnel:{provider}] {line.rstrip()}", flush=True)


def resolve_pocketbase_spec() -> tuple[str, list[str], Path, int, str] | None:
    """Return (pb_bin, serve_cmd, data_dir, port) if local PocketBase should be managed."""
    pb_url = os.environ.get("POCKETBASE_URL", "").strip()
    parsed = urlparse(pb_url) if pb_url else None
    pb_host = (parsed.hostname or "").lower() if parsed else ""
    is_local_url = pb_host in {"", "127.0.0.1", "localhost", "::1"}
    if not is_local_url:
        return None

    auto_flag = os.environ.get("POCKETBASE_AUTO_START", "").strip().lower()
    if auto_flag in {"0", "false", "no", "off"}:
        return None

    candidates: list[Path] = []
    explicit_bin = os.environ.get("POCKETBASE_BIN", "").strip()
    if explicit_bin:
        candidates.append(Path(explicit_bin).expanduser())
    candidates.extend(
        [
            BASE_DIR / "pocketbase",
            BASE_DIR / "pocketbase.exe",
            BASE_DIR / "bin" / "pocketbase",
            BASE_DIR / "bin" / "pocketbase.exe",
        ]
    )
    pb_bin = ""
    for cand in candidates:
        if cand.is_file():
            pb_bin = str(cand.resolve())
            break
    if not pb_bin:
        pb_bin = shutil.which("pocketbase") or ""
    if not pb_bin:
        return None
    if not pb_url and auto_flag not in {"1", "true", "yes", "on"}:
        return None

    pb_port = parsed.port if parsed and parsed.port else 8090
    listen_host = os.environ.get("POCKETBASE_HOST", "127.0.0.1").strip() or "127.0.0.1"
    data_dir = Path(os.environ.get("POCKETBASE_DATA_DIR", str(BASE_DIR / "pb_data"))).expanduser().resolve()
    data_dir.mkdir(parents=True, exist_ok=True)
    cmd = [pb_bin, "serve", f"--http={listen_host}:{pb_port}", f"--dir={data_dir}"]
    return pb_bin, cmd, data_dir, pb_port, listen_host


def _sync_pocketbase_superuser(pb_bin: str, data_dir: Path) -> None:
    email = os.environ.get("POCKETBASE_ADMIN_EMAIL", "").strip()
    password = os.environ.get("POCKETBASE_ADMIN_PASSWORD", "")
    if not email or not password:
        return
    try:
        res = subprocess.run(
            [pb_bin, "superuser", "upsert", email, password, f"--dir={data_dir}"],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if res.returncode != 0:
            subprocess.run(
                [pb_bin, "admin", "create", email, password, f"--dir={data_dir}"],
                capture_output=True,
                text=True,
                timeout=10,
            )
    except Exception:
        pass


def _wait_for_local_port(port: int, timeout_s: float = 4.0) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.3):
                return
        except OSError:
            time.sleep(0.2)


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
    pb_proc: subprocess.Popen | None = None
    server_proc: subprocess.Popen | None = None
    tunnel_proc: subprocess.Popen | None = None

    def handle_exit(signum, _frame) -> None:
        nonlocal stopping
        print(f"\n[Supervisor] Received signal {signum}; shutting down...", flush=True)
        stopping = True
        stop_process(tunnel_proc)
        stop_process(server_proc)
        stop_process(pb_proc)
        sys.exit(0)

    signal.signal(signal.SIGINT, handle_exit)
    signal.signal(signal.SIGTERM, handle_exit)

    pb_spec = resolve_pocketbase_spec()

    def spawn_pocketbase() -> subprocess.Popen | None:
        if pb_spec is None:
            return None
        pb_bin, cmd, data_dir, pb_port, listen_host = pb_spec
        _sync_pocketbase_superuser(pb_bin, data_dir)
        print(f"[PocketBase] Starting local DB -> http://{listen_host}:{pb_port} ...", flush=True)
        proc = subprocess.Popen(cmd, cwd=str(BASE_DIR))
        _wait_for_local_port(pb_port)
        return proc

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
            args=(proc, provider, pattern, frontend_url, remote, branch),
            daemon=True,
        ).start()
        return proc

    print(
        f"[Supervisor] Starting PocketNode (auto_update={'on' if auto_update else 'off'}, "
        f"interval={interval}s, target={remote}/{branch})",
        flush=True,
    )
    pb_proc = spawn_pocketbase()
    server_proc = spawn_server()
    tunnel_proc = spawn_tunnel()
    last_check = time.monotonic()

    try:
        while not stopping:
            time.sleep(1)

            if pb_proc is not None and pb_proc.poll() is not None and not stopping:
                print(f"[PocketBase] Exited with code {pb_proc.returncode}; restarting in 3s...", flush=True)
                time.sleep(3)
                if not stopping:
                    pb_proc = spawn_pocketbase()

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
                        stop_process(pb_proc)
                        os.execv(sys.executable, [sys.executable, "-u", str(SUPERVISOR_SCRIPT)])
                    server_proc = spawn_server()
    finally:
        stop_process(tunnel_proc)
        stop_process(server_proc)
        stop_process(pb_proc)


if __name__ == "__main__":
    main()
