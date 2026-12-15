"""Lightweight static + Media Vault HTTP server for Termux / mobile hosting."""

from http import HTTPStatus
import http.client
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import hashlib
import hmac
import json
import logging
import mimetypes
import os
from pathlib import Path
import platform
import re
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
from urllib.parse import parse_qs, quote, unquote, urlencode, urlparse
import urllib.request

from discovery import publish_discovery_url
from media_db import create_media_db
from media_index import MediaIndexer, ensure_thumbnail
from pb_client import sanitize_pb_url
from user_db import DuplicateUserError, create_user_db
from vector_db import create_vector_db

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DIST_DIR = BASE_DIR / "frontend-react" / "dist"
ENV_FILE = BASE_DIR / ".env"
SESSION_SECRET_FILE = BASE_DIR / ".session_secret"
START_TIME = time.monotonic()
CHUNK_SIZE = 256 * 1024

logger = logging.getLogger("pocketnode")
logger.setLevel(logging.ERROR)
if not logger.handlers:
    _log_handler = logging.StreamHandler()
    _log_handler.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s"))
    logger.addHandler(_log_handler)


def detect_git_version() -> str:
    try:
        out = subprocess.check_output(
            ["git", "-C", str(BASE_DIR), "rev-parse", "--short", "HEAD"],
            stderr=subprocess.DEVNULL,
            timeout=2,
        )
        return out.decode("utf-8").strip() or "dev"
    except Exception:
        return "dev"


APP_VERSION = detect_git_version()

VIDEO_EXTS = {".mp4", ".mkv", ".webm", ".mov", ".m4v", ".avi"}
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".svg", ".avif"}
AUDIO_EXTS = {".mp3", ".m4a", ".wav", ".ogg", ".flac", ".aac"}

# Extra MIME types not always present in minimal OS registries
mimetypes.add_type("video/mp4", ".mp4")
mimetypes.add_type("video/mp4", ".m4v")
mimetypes.add_type("video/webm", ".webm")
mimetypes.add_type("video/x-matroska", ".mkv")
mimetypes.add_type("video/quicktime", ".mov")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("image/avif", ".avif")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/manifest+json", ".webmanifest")


def load_dotenv(path: Path) -> None:
    """Load key=value pairs from .env without overriding real environment vars."""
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


def ensure_auth_config() -> tuple[str, str, str]:
    """Return (username, password, signing_secret), auto-generating .env password if unset."""
    user = os.environ.get("MEDIA_USER", "admin")
    password = os.environ.get("MEDIA_PASS", "")
    secret = os.environ.get("SESSION_SECRET", "")

    generated = False
    if not password:
        password = secrets.token_urlsafe(12)
        generated = True
    if not secret:
        if SESSION_SECRET_FILE.is_file():
            try:
                secret = SESSION_SECRET_FILE.read_text(encoding="utf-8").strip()
            except OSError:
                secret = ""
        if not secret:
            secret = secrets.token_hex(32)
            if ENV_FILE.exists():
                try:
                    SESSION_SECRET_FILE.write_text(f"{secret}\n", encoding="utf-8")
                    if os.name == "posix":
                        os.chmod(SESSION_SECRET_FILE, 0o600)
                except OSError:
                    pass

    if generated and not ENV_FILE.exists():
        ENV_FILE.write_text(
            f"MEDIA_USER={user}\nMEDIA_PASS={password}\nSESSION_SECRET={secret}\n",
            encoding="utf-8",
        )
        if os.name == "posix":
            try:
                os.chmod(ENV_FILE, 0o600)
            except OSError:
                pass
        print(f"[PocketNode] Generated credentials in {ENV_FILE.name}: user={user} pass={password}")
    elif generated:
        print(f"[PocketNode] Temporary session password (set MEDIA_PASS in .env to persist): {password}")

    return user, password, secret


load_dotenv(ENV_FILE)

HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "8080"))
MEDIA_ROOT = Path(os.environ.get("MEDIA_DIR", str(BASE_DIR / "media"))).expanduser().resolve()


def resolve_admin_root() -> Path:
    configured = os.environ.get("ADMIN_ROOT_DIR", "").strip()
    if configured:
        return Path(configured).expanduser().resolve()
    android_shared = Path("/storage/emulated/0")
    if android_shared.is_dir():
        return android_shared.resolve()
    # On desktop/dev, default to the server project root so admin can manage server files.
    return BASE_DIR


ADMIN_ROOT = resolve_admin_root()
EDITABLE_TEXT_EXTS = {
    ".txt", ".md", ".markdown", ".json", ".csv", ".tsv", ".log",
    ".py", ".js", ".ts", ".jsx", ".tsx", ".css", ".html", ".htm",
    ".xml", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".conf", ".sh",
    ".env", ".srt", ".vtt", ".sql",
}
MAX_EDIT_BYTES = 1024 * 1024
MAX_UPLOAD_BYTES = max(1, int(os.environ.get("MAX_UPLOAD_MB", "2048"))) * 1024 * 1024
ACTIVE_CONTENT_EXTS = {
    ".html", ".htm", ".xhtml", ".svg", ".xml", ".js", ".mjs", ".swf", ".mhtml",
}
VECTOR_DB_PATH = Path(os.environ.get("VECTOR_DB_PATH", str(BASE_DIR / "vectors.db"))).expanduser().resolve()
POCKETBASE_URL = os.environ.get("POCKETBASE_URL", "").strip().rstrip("/")
POCKETBASE_ADMIN_URL = os.environ.get("POCKETBASE_ADMIN_URL", "").strip()
POCKETBASE_ADMIN_EMAIL = os.environ.get("POCKETBASE_ADMIN_EMAIL", "").strip()
POCKETBASE_ADMIN_PASSWORD = os.environ.get("POCKETBASE_ADMIN_PASSWORD", "")
POCKETBASE_COLLECTION = os.environ.get("POCKETBASE_COLLECTION", "documents").strip() or "documents"
POCKETBASE_FALLBACK_SQLITE = os.environ.get("POCKETBASE_FALLBACK_SQLITE", "1").strip().lower() not in {"0", "false", "no", "off"}
PB_PROXY_PREFIX = "/pb"
PB_SKIP_REQ_HEADERS = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "host",
    "accept-encoding",
    "cookie",
}
PB_SKIP_RESP_HEADERS = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "content-encoding",
    "content-length",
    "x-frame-options",
    "x-content-type-options",
    "referrer-policy",
    "cross-origin-opener-policy",
    "strict-transport-security",
    "permissions-policy",
    "access-control-allow-origin",
    "access-control-allow-credentials",
    "access-control-allow-methods",
    "access-control-allow-headers",
    "access-control-expose-headers",
}
VECTOR_DB = create_vector_db(
    VECTOR_DB_PATH,
    pb_url=POCKETBASE_URL,
    pb_email=POCKETBASE_ADMIN_EMAIL,
    pb_password=POCKETBASE_ADMIN_PASSWORD,
    pb_collection=POCKETBASE_COLLECTION,
    fallback_sqlite=POCKETBASE_FALLBACK_SQLITE,
)
AUTH_DB_PATH = Path(os.environ.get("AUTH_DB_PATH", str(BASE_DIR / "users.db"))).expanduser().resolve()
USER_DB = create_user_db(
    AUTH_DB_PATH,
    pb_url=POCKETBASE_URL,
    pb_email=POCKETBASE_ADMIN_EMAIL,
    pb_password=POCKETBASE_ADMIN_PASSWORD,
    fallback_sqlite=POCKETBASE_FALLBACK_SQLITE,
)
ALLOW_REGISTRATION = os.environ.get("ALLOW_REGISTRATION", "1").strip().lower() not in {"0", "false", "no", "off"}
MEDIA_DB_PATH = Path(os.environ.get("MEDIA_DB_PATH", str(BASE_DIR / "media_index.db"))).expanduser().resolve()
THUMBS_DIR = Path(os.environ.get("THUMBS_DIR", str(BASE_DIR / ".thumbs"))).expanduser().resolve()
MEDIA_DB = create_media_db(MEDIA_DB_PATH)
MEDIA_USER, MEDIA_PASS, SESSION_SECRET = ensure_auth_config()
AUTH_COOKIE = "pn_session"
CSRF_COOKIE = "pn_csrf"
CLOUD_POLICY_FILE = BASE_DIR / "cloud_policy.json"
DEFAULT_CLOUD_POLICY = {"read": True, "write": True, "update": True}
_CLOUD_POLICY_LOCK = threading.Lock()


def get_cloud_policy() -> dict[str, bool]:
    with _CLOUD_POLICY_LOCK:
        policy = dict(DEFAULT_CLOUD_POLICY)
        if CLOUD_POLICY_FILE.is_file():
            try:
                raw = json.loads(CLOUD_POLICY_FILE.read_text(encoding="utf-8"))
                if isinstance(raw, dict):
                    for key in DEFAULT_CLOUD_POLICY:
                        if key in raw:
                            policy[key] = bool(raw[key])
            except Exception:
                pass
        return policy


def save_cloud_policy(updates: dict) -> dict[str, bool]:
    with _CLOUD_POLICY_LOCK:
        current = dict(DEFAULT_CLOUD_POLICY)
        if CLOUD_POLICY_FILE.is_file():
            try:
                raw = json.loads(CLOUD_POLICY_FILE.read_text(encoding="utf-8"))
                if isinstance(raw, dict):
                    for key in DEFAULT_CLOUD_POLICY:
                        if key in raw:
                            current[key] = bool(raw[key])
            except Exception:
                pass
        for key in DEFAULT_CLOUD_POLICY:
            if key in updates:
                current[key] = bool(updates[key])
        tmp = CLOUD_POLICY_FILE.with_suffix(".tmp")
        tmp.write_text(json.dumps(current, indent=2) + "\n", encoding="utf-8")
        tmp.replace(CLOUD_POLICY_FILE)
        return current


def effective_policy_for(username: str | None) -> dict[str, bool]:
    if username and user_role(username) == "admin":
        return {"read": True, "write": True, "update": True, "music_read_only": False}
    return {**get_cloud_policy(), "music_read_only": True}
HTML_CLEAN_ROUTES = {
    "/",
    "/vault",
    "/vault/",
    "/drive",
    "/drive/",
    "/music",
    "/music/",
    "/login",
    "/login/",
    "/admin",
    "/admin/",
    "/admin-login",
    "/admin-login/",
    "/admin-guide",
    "/admin-guide/",
}
RESERVED_DEVICE_NAMES = {
    "con",
    "prn",
    "aux",
    "nul",
    *(f"com{i}" for i in range(1, 10)),
    *(f"lpt{i}" for i in range(1, 10)),
}
CORS_ORIGINS = [o.strip() for o in os.environ.get("CORS_ORIGINS", "*").split(",") if o.strip()] or ["*"]
FRONTEND_URL = os.environ.get("FRONTEND_URL", "").strip().rstrip("/")
if FRONTEND_URL and "*" not in CORS_ORIGINS:
    _frontend_parts = urlparse(FRONTEND_URL)
    if _frontend_parts.scheme in {"http", "https"} and _frontend_parts.netloc:
        _frontend_origin = f"{_frontend_parts.scheme}://{_frontend_parts.netloc}"
        if _frontend_origin not in CORS_ORIGINS:
            CORS_ORIGINS.append(_frontend_origin)

LOCAL_HOST_RE = re.compile(
    r"^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])",
    re.IGNORECASE,
)


def normalize_backend_url(raw: str) -> str:
    """Normalize a user-entered backend address, returning '' when invalid."""
    value = str(raw or "").strip()
    if not value:
        return ""
    scheme_match = re.match(r"^([a-zA-Z][a-zA-Z0-9+.-]*):(.*)$", value)
    if scheme_match and not re.match(r"^https?://", value, re.IGNORECASE):
        # Allow host:port (e.g. localhost:8080) but reject javascript:, ftp:, etc.
        if not scheme_match.group(2).isdigit():
            return ""
    if not re.match(r"^https?://", value, re.IGNORECASE):
        value = f"{'http' if LOCAL_HOST_RE.match(value) else 'https'}://{value}"
    try:
        parsed = urlparse(value)
        port = parsed.port
    except ValueError:
        return ""
    if parsed.scheme.lower() not in {"http", "https"} or not parsed.netloc:
        return ""
    host = parsed.hostname or ""
    if not host or parsed.username or parsed.password or parsed.query or parsed.fragment:
        return ""
    if not re.match(r"^[a-zA-Z0-9.-]+$", host) and not re.match(r"^[0-9a-fA-F:]+$", host):
        return ""
    if port is not None and not (1 <= port <= 65535):
        return ""
    return f"{parsed.scheme.lower()}://{parsed.netloc}{parsed.path.rstrip('/')}"


def build_public_link(base_url: str, backend_url: str = "", gist_id: str = "") -> str:
    """Build a one-tap connection link for users."""
    base = str(base_url or "").strip().rstrip("/")
    if not base and not backend_url:
        return ""
    if gist_id:
        link = f"{base}/?gist={quote(gist_id, safe='')}" if base else f"/?gist={quote(gist_id, safe='')}"
    elif backend_url:
        link = (
            f"{base}/?backend={quote(backend_url, safe='')}"
            if base
            else f"/?backend={quote(backend_url, safe='')}"
        )
    else:
        link = f"{base}/"
    return link



class AuthRateLimiter:
    """Thread-safe sliding-window rate limiter against login/register brute force."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._ip_events: dict[str, list[float]] = {}
        self._reg_events: dict[str, list[float]] = {}
        self._failed_logins: dict[tuple[str, str], list[float]] = {}
        self._buckets: dict[tuple[str, str], list[float]] = {}

    @staticmethod
    def _prune(events: list[float], cutoff: float) -> list[float]:
        return [ts for ts in events if ts >= cutoff]

    def check_bucket(self, bucket: str, ip: str, window_s: int, limit: int) -> int:
        now = time.monotonic()
        key = (bucket, ip)
        with self._lock:
            recent = self._prune(self._buckets.get(key, []), now - window_s)
            if len(recent) >= limit:
                self._buckets[key] = recent
                return max(1, int(recent[0] + window_s - now))
            recent.append(now)
            self._buckets[key] = recent
            return 0

    def check_auth_ip(self, ip: str, window_s: int = 300, limit: int = 25) -> int:
        now = time.monotonic()
        with self._lock:
            recent = self._prune(self._ip_events.get(ip, []), now - window_s)
            if len(recent) >= limit:
                self._ip_events[ip] = recent
                return max(1, int(recent[0] + window_s - now))
            recent.append(now)
            self._ip_events[ip] = recent
            return 0

    def check_login_target(self, ip: str, username: str, window_s: int = 300, limit: int = 5) -> int:
        now = time.monotonic()
        key = (ip, username.lower())
        with self._lock:
            recent = self._prune(self._failed_logins.get(key, []), now - window_s)
            self._failed_logins[key] = recent
            if len(recent) >= limit:
                return max(1, int(recent[0] + window_s - now))
            return 0

    def record_login_failure(self, ip: str, username: str, window_s: int = 300) -> None:
        now = time.monotonic()
        key = (ip, username.lower())
        with self._lock:
            recent = self._prune(self._failed_logins.get(key, []), now - window_s)
            recent.append(now)
            self._failed_logins[key] = recent

    def clear_login_failures(self, ip: str, username: str) -> None:
        with self._lock:
            self._failed_logins.pop((ip, username.lower()), None)

    def check_register_ip(self, ip: str, window_s: int = 900, limit: int = 5) -> int:
        now = time.monotonic()
        with self._lock:
            recent = self._prune(self._reg_events.get(ip, []), now - window_s)
            if len(recent) >= limit:
                self._reg_events[ip] = recent
                return max(1, int(recent[0] + window_s - now))
            recent.append(now)
            self._reg_events[ip] = recent
            return 0


AUTH_LIMITER = AuthRateLimiter()


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def make_session_token(username: str) -> str:
    exp = int(time.time()) + 7 * 86400
    ver = 1 if hmac.compare_digest(username, MEDIA_USER) else USER_DB.get_token_version(username)
    jti = secrets.token_hex(8)
    payload = f"{username}:{exp}:{ver}:{jti}"
    sig = hmac.new(SESSION_SECRET.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{payload}:{sig}"


def parse_session_exp(token: str) -> int:
    parts = token.split(":")
    if len(parts) not in {3, 5}:
        return 0
    try:
        return int(parts[1])
    except ValueError:
        return 0


def verify_session_token(token: str) -> str | None:
    parts = token.split(":")
    if len(parts) != 5:
        return None
    username, exp_str, ver_str, jti, sig = parts
    try:
        exp = int(exp_str)
        ver = int(ver_str)
    except ValueError:
        return None
    if exp < time.time() or not jti:
        return None
    expected = hmac.new(
        SESSION_SECRET.encode("utf-8"),
        f"{username}:{exp_str}:{ver_str}:{jti}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(sig, expected):
        return None
    if USER_DB.is_token_revoked(token_digest(token)):
        return None
    if hmac.compare_digest(username, MEDIA_USER):
        return username if ver == 1 else None
    if USER_DB.exists(username) and USER_DB.get_token_version(username) == ver:
        return username
    return None


def safe_scoped_path(root: Path, rel_path: str, *, block_hidden: bool = False) -> Path:
    """Resolve a relative path inside root, rejecting path traversal and unsafe chars."""
    raw = unquote(rel_path)
    if "\x00" in raw or any(ord(ch) < 32 for ch in raw):
        raise PermissionError("Invalid characters in path")
    cleaned = raw.lstrip("/").replace("\\", "/")
    if ":" in cleaned.split("/", 1)[0]:
        raise PermissionError("Invalid path prefix")
    if block_hidden and any(part.startswith(".") for part in Path(cleaned).parts):
        raise PermissionError("Hidden files and folders are restricted")
    candidate = (root / cleaned).resolve()
    if candidate != root and root not in candidate.parents:
        raise PermissionError("Path outside allowed root")
    return candidate


def safe_media_path(rel_path: str) -> Path:
    """Resolve a relative path inside MEDIA_ROOT, rejecting traversal and hidden paths."""
    return safe_scoped_path(MEDIA_ROOT, rel_path, block_hidden=True)


def admin_root_for_scope(scope: str) -> Path:
    return MEDIA_ROOT if (scope or "").strip().lower() == "media" else ADMIN_ROOT


def is_editable_text_file(path: Path, size: int) -> bool:
    if size > MAX_EDIT_BYTES:
        return False
    ext = path.suffix.lower()
    return ext in EDITABLE_TEXT_EXTS or ext == ""


def sync_media_vector_after_write(target: Path) -> None:
    try:
        target.relative_to(MEDIA_ROOT)
    except ValueError:
        return
    if target.is_file():
        VECTOR_DB.index_file(MEDIA_ROOT, target, classify_file(target))


def sync_media_state_after_delete(target: Path, was_dir: bool) -> None:
    try:
        rel = target.relative_to(MEDIA_ROOT).as_posix()
    except ValueError:
        return
    if not rel or rel == ".":
        return
    if was_dir:
        USER_DB.delete_folder_tree(rel)
        VECTOR_DB.delete_prefix(f"file:{rel}/")
    else:
        USER_DB.delete_file_record(rel)
        VECTOR_DB.delete(f"file:{rel}")
    MEDIA_DB.remove_prefix(rel)


def sync_media_state_after_move(src: Path, dest: Path, was_dir: bool) -> None:
    try:
        old_rel = src.relative_to(MEDIA_ROOT).as_posix()
        src_in_media = bool(old_rel and old_rel != ".")
    except ValueError:
        old_rel = ""
        src_in_media = False
    try:
        new_rel = dest.relative_to(MEDIA_ROOT).as_posix()
        dest_in_media = bool(new_rel and new_rel != ".")
    except ValueError:
        new_rel = ""
        dest_in_media = False

    if src_in_media and dest_in_media:
        MEDIA_DB.move_prefix(old_rel, new_rel)
        if was_dir:
            USER_DB.move_folder_tree(old_rel, new_rel)
            VECTOR_DB.delete_prefix(f"file:{old_rel}/")
            threading.Thread(
                target=VECTOR_DB.sync_vault,
                args=(MEDIA_ROOT, classify_file),
                daemon=True,
            ).start()
            MEDIA_INDEXER.request_scan()
        else:
            USER_DB.move_file_record(old_rel, new_rel)
            VECTOR_DB.delete(f"file:{old_rel}")
            VECTOR_DB.index_file(MEDIA_ROOT, dest, classify_file(dest))
            MEDIA_INDEXER.index_file(dest)
    elif src_in_media:
        sync_media_state_after_delete(src, was_dir)
    elif dest_in_media:
        if was_dir:
            threading.Thread(
                target=VECTOR_DB.sync_vault,
                args=(MEDIA_ROOT, classify_file),
                daemon=True,
            ).start()
            MEDIA_INDEXER.request_scan()
        else:
            sync_media_vector_after_write(dest)
            MEDIA_INDEXER.index_file(dest)


def _folder_has_audio_items(folder: Path) -> bool:
    for item in folder.rglob("*"):
        if item.name.startswith("."):
            continue
        if item.is_file() and classify_file(item) == "audio":
            return True
    return False


def _perform_move_items(
    root: Path,
    raw_paths: list[str],
    dest_dir_rel: str,
    new_folder: str,
    *,
    allow_hidden: bool,
    block_hidden: bool,
    restrict_new_folder_existing: bool,
    auth_user: str | None,
) -> tuple[int, dict]:
    clean_inputs: list[str] = []
    seen_inputs: set[str] = set()
    for p in raw_paths:
        s = str(p or "").strip()
        if s and s not in seen_inputs:
            seen_inputs.add(s)
            clean_inputs.append(s)
    if not clean_inputs:
        return 400, {"error": "Select at least one file or folder to move"}

    dest_parent = safe_scoped_path(root, dest_dir_rel, block_hidden=block_hidden)
    if not dest_parent.is_dir():
        return 404, {"error": "Destination folder not found"}

    clean_new_folder = str(new_folder or "").strip()
    created_folder = ""
    if clean_new_folder:
        folder_name = sanitize_filename(clean_new_folder, allow_hidden=allow_hidden)
        parent_rel = "" if dest_parent == root else dest_parent.relative_to(root).as_posix()
        dest_folder = safe_scoped_path(
            root,
            f"{parent_rel}/{folder_name}" if parent_rel else folder_name,
            block_hidden=block_hidden,
        )
        existed_before = dest_folder.exists()
        if dest_folder.is_file():
            return 409, {"error": "A file with that folder name already exists"}
        if restrict_new_folder_existing and existed_before:
            return 403, {"error": "Folder already exists; standard users cannot modify existing folders"}
    else:
        dest_folder = dest_parent

    planned: list[tuple[Path, Path, bool]] = []
    seen_names: set[str] = set()
    for rel_item in clean_inputs:
        src = safe_scoped_path(root, rel_item, block_hidden=block_hidden)
        if src == root:
            return 400, {"error": "Cannot move root directory"}
        if not src.exists():
            return 404, {"error": f"Item not found: {rel_item}"}
        was_dir = src.is_dir()
        if was_dir and (dest_folder == src or src in dest_folder.parents):
            return 400, {"error": f"Cannot move '{src.name}' into itself or its subfolder"}
        if src.name in seen_names:
            return 409, {"error": f"Duplicate item name '{src.name}' in selection"}
        seen_names.add(src.name)
        dest = dest_folder / src.name
        if dest == src:
            return 400, {"error": f"'{src.name}' is already in that folder"}
        if dest.exists():
            return 409, {"error": f"'{src.name}' already exists in the destination folder"}
        planned.append((src, dest, was_dir))

    if clean_new_folder:
        existed_before = dest_folder.exists()
        dest_folder.mkdir(exist_ok=True)
        created_folder = "" if dest_folder == root else dest_folder.relative_to(root).as_posix()
        if not existed_before and auth_user and dest_folder != root:
            try:
                media_rel = dest_folder.relative_to(MEDIA_ROOT).as_posix()
                if media_rel and media_rel != ".":
                    USER_DB.record_folder(media_rel, auth_user)
            except ValueError:
                pass

    moved: list[dict] = []
    for src, dest, was_dir in planned:
        try:
            src.rename(dest)
        except OSError:
            shutil.move(str(src), str(dest))
        sync_media_state_after_move(src, dest, was_dir)
        moved.append(
            {
                "from": src.relative_to(root).as_posix(),
                "to": dest.relative_to(root).as_posix(),
                "is_dir": was_dir,
            }
        )

    final_dest_rel = "" if dest_folder == root else dest_folder.relative_to(root).as_posix()
    return 200, {
        "ok": True,
        "dest_dir": final_dest_rel,
        "created_folder": created_folder,
        "moved": moved,
    }


def classify_file(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in VIDEO_EXTS:
        return "video"
    if ext in IMAGE_EXTS:
        return "image"
    if ext in AUDIO_EXTS:
        return "audio"
    return "file"


def summarize_media_vault() -> dict:
    counts = {"folders": 0, "files": 0, "video": 0, "image": 0, "audio": 0, "file": 0, "total_bytes": 0}
    if not MEDIA_ROOT.is_dir():
        return counts
    for entry in MEDIA_ROOT.rglob("*"):
        try:
            rel_parts = entry.relative_to(MEDIA_ROOT).parts
        except ValueError:
            continue
        if any(part.startswith(".") for part in rel_parts):
            continue
        if entry.is_dir():
            counts["folders"] += 1
        elif entry.is_file():
            counts["files"] += 1
            kind = classify_file(entry)
            counts[kind] = counts.get(kind, 0) + 1
            try:
                counts["total_bytes"] += entry.stat().st_size
            except OSError:
                pass
    return counts


MEDIA_INDEXER = MediaIndexer(MEDIA_ROOT, MEDIA_DB, classify_file, THUMBS_DIR)


def _asset_json(item: dict, *, owned: set[str] | None = None, is_admin: bool = False) -> dict:
    """Convert an index row into the shape shared by the Media UI."""
    rel = str(item.get("path") or "")
    subtitles: list[str] = []
    try:
        parsed = json.loads(item.get("subtitles") or "[]")
        if isinstance(parsed, list):
            subtitles = [str(x) for x in parsed if x]
    except (ValueError, TypeError):
        subtitles = []
    payload = {
        "name": rel.rsplit("/", 1)[-1],
        "path": rel,
        "kind": item.get("kind") or "file",
        "size": int(item.get("size") or 0),
        "modified": int(item.get("modified") or 0),
        "isDir": False,
        "url": f"/media/{quote(rel)}",
        "thumb": f"/thumb/{quote(rel)}?w=480&v={int(item.get('modified') or 0)}",
        "thumb_large": f"/thumb/{quote(rel)}?w=1280&v={int(item.get('modified') or 0)}",
        "width": int(item.get("width") or 0),
        "height": int(item.get("height") or 0),
        "duration": float(item.get("duration") or 0),
        "taken_at": int(item.get("taken_at") or 0),
        "camera": item.get("camera") or "",
        "subtitles": subtitles,
        "favorite": bool(item.get("favorite")),
        "owned": bool(owned and rel in owned),
        "can_delete": bool(is_admin or (owned and rel in owned)),
    }
    if "position" in item:
        payload["position"] = float(item.get("position") or 0)
        payload["progress_duration"] = float(item.get("progress_duration") or 0)
        payload["progress_at"] = int(item.get("progress_at") or 0)
    if "album_added_at" in item:
        payload["album_added_at"] = int(item.get("album_added_at") or 0)
    return payload


def _srt_to_vtt(text: str) -> str:
    clean = text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    lines = []
    for line in clean.split("\n"):
        if "-->" in line:
            line = line.replace(",", ".")
        lines.append(line)
    return "WEBVTT\n\n" + "\n".join(lines).strip() + "\n"


def sanitize_filename(name: str, *, allow_hidden: bool = False) -> str:
    raw = str(name or "")
    if "\x00" in raw or any(ord(ch) < 32 for ch in raw):
        raise ValueError("Invalid characters in filename")
    if "/" in raw or "\\" in raw:
        raise ValueError("Filename cannot contain path separators")
    base = Path(raw).name.strip()
    if not base or base in {".", ".."} or len(base) > 200 or ":" in base:
        raise ValueError("Invalid filename")
    stem = Path(base).stem.lower()
    if base.lower() in RESERVED_DEVICE_NAMES or stem in RESERVED_DEVICE_NAMES:
        raise ValueError("Filename is reserved")
    if not allow_hidden and base.startswith("."):
        raise ValueError("Hidden dotfiles are not allowed")
    return base


def user_role(username: str | None) -> str:
    if not username:
        return "user"
    if hmac.compare_digest(username, MEDIA_USER):
        return "admin"
    return USER_DB.get_role(username)


def _detect_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.settimeout(0.2)
            sock.connect(("10.255.255.255", 1))
            ip = sock.getsockname()[0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127."):
                return ip
    except OSError:
        pass
    return ""


def _pb_upstream_url() -> str:
    if POCKETBASE_URL:
        return POCKETBASE_URL
    if POCKETBASE_ADMIN_URL:
        parsed_admin = urlparse(POCKETBASE_ADMIN_URL)
        if parsed_admin.scheme in {"http", "https"} and parsed_admin.netloc:
            return f"{parsed_admin.scheme}://{parsed_admin.netloc}"
    auto_flag = os.environ.get("POCKETBASE_AUTO_START", "1").strip().lower()
    if auto_flag in {"0", "false", "no", "off"}:
        return ""
    has_local_pb = any(
        (
            (BASE_DIR / "pb_data").is_dir(),
            (BASE_DIR / "pocketbase").is_file(),
            (BASE_DIR / "pocketbase.exe").is_file(),
            (BASE_DIR / "bin" / "pocketbase").is_file(),
            (BASE_DIR / "bin" / "pocketbase.exe").is_file(),
            bool(shutil.which("pocketbase")),
        )
    )
    if has_local_pb:
        return "http://127.0.0.1:8090"
    return ""


def _pb_port(upstream_url: str = "") -> int:
    if upstream_url:
        parsed = urlparse(upstream_url)
        if parsed.port:
            return parsed.port
    try:
        return int(os.environ.get("POCKETBASE_PORT", "8090").strip() or "8090")
    except ValueError:
        return 8090


def _pb_direct_url(upstream_url: str = "", req_host: str = "") -> str:
    if POCKETBASE_ADMIN_URL:
        parsed_admin = urlparse(POCKETBASE_ADMIN_URL)
        if parsed_admin.scheme in {"http", "https"} and parsed_admin.netloc:
            path = parsed_admin.path.rstrip("/")
            if not path:
                return f"{parsed_admin.scheme}://{parsed_admin.netloc}/_/"
            return f"{parsed_admin.scheme}://{parsed_admin.netloc}{path}/" if parsed_admin.path.endswith("/") else f"{parsed_admin.scheme}://{parsed_admin.netloc}{path}"
    port = _pb_port(upstream_url)
    if req_host:
        host_only = req_host.split(":", 1)[0].strip()
        if host_only and LOCAL_HOST_RE.match(host_only) and host_only not in {"127.0.0.1", "localhost", "::1", "[::1]"}:
            return f"http://{host_only}:{port}/_/"
    if upstream_url:
        parsed = urlparse(upstream_url)
        if parsed.hostname and parsed.hostname not in {"127.0.0.1", "localhost", "::1", "0.0.0.0"}:
            return f"{parsed.scheme}://{parsed.netloc}/_/"
    lan_ip = _detect_lan_ip()
    if lan_ip:
        return f"http://{lan_ip}:{port}/_/"
    return f"http://192.168.0.3:{port}/_/"


def _probe_pb_health(upstream_url: str, timeout: float = 0.5) -> bool:
    if not upstream_url:
        return False
    try:
        req = urllib.request.Request(
            f"{upstream_url.rstrip('/')}/api/health",
            headers={"Accept": "application/json", "User-Agent": "PocketNode-Health"},
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return False
            data = json.loads(resp.read(4096).decode("utf-8", "replace"))
            return int(data.get("code", 0)) == 200
    except Exception:
        return False


class MobileServerHandler(SimpleHTTPRequestHandler):
    """Serve the built React SPA from frontend-react/dist, public/config.js, and authenticated media."""

    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        static_dir = DIST_DIR if DIST_DIR.is_dir() else PUBLIC_DIR
        super().__init__(*args, directory=str(static_dir), **kwargs)

    def translate_path(self, path: str) -> str:
        rel_url = urlparse(path).path.lstrip("/")
        if rel_url == "config.js" and (PUBLIC_DIR / "config.js").is_file():
            return str(PUBLIC_DIR / "config.js")
        if DIST_DIR.is_dir():
            if rel_url == "" and (DIST_DIR / "index.html").is_file():
                return str(DIST_DIR / "index.html")
            candidate = (DIST_DIR / rel_url).resolve()
            try:
                candidate.relative_to(DIST_DIR.resolve())
            except ValueError:
                candidate = None
            if candidate is not None and candidate.exists():
                return str(candidate)
        return super().translate_path(path)

    def setup(self) -> None:
        super().setup()
        try:
            self.connection.settimeout(45)
        except OSError:
            pass

    def _client_ip(self) -> str:
        peer = self.client_address[0] if self.client_address else "unknown"
        if peer in {"127.0.0.1", "::1"}:
            cf_ip = self.headers.get("CF-Connecting-IP", "").strip()
            if cf_ip:
                return cf_ip[:64]
            xff = self.headers.get("X-Forwarded-For", "").split(",")[0].strip()
            if xff:
                return xff[:64]
        return peer

    def _is_https_request(self) -> bool:
        proto = self.headers.get("X-Forwarded-Proto", "").strip().lower()
        if proto == "https":
            return True
        cf_vis = self.headers.get("CF-Visitor", "").lower()
        return '"https"' in cf_vis

    def _cors_origin(self) -> str | None:
        origin = self.headers.get("Origin", "").strip()
        if "*" in CORS_ORIGINS:
            return "*"
        if origin and origin in CORS_ORIGINS:
            return origin
        return None

    def _send_cors_headers(self) -> None:
        allowed_origin = self._cors_origin()
        if not allowed_origin:
            return
        self.send_header("Access-Control-Allow-Origin", allowed_origin)
        if allowed_origin != "*":
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Credentials", "true")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
        self.send_header(
            "Access-Control-Allow-Headers",
            "Content-Type, Authorization, Range, X-CSRF-Token, ngrok-skip-browser-warning",
        )
        self.send_header(
            "Access-Control-Expose-Headers",
            "Content-Range, Content-Length, Accept-Ranges, Content-Disposition",
        )

    def _send_security_headers(self, path_only: str) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        if self._is_https_request():
            self.send_header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        self.send_header(
            "Permissions-Policy",
            "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
        )
        is_html_doc = (
            not (path_only.startswith(("/media/", "/stream/", "/api/", "/pb/", "/assets/")) or path_only == "/pb")
            and (
                path_only in HTML_CLEAN_ROUTES
                or path_only.startswith("/admin/")
                or path_only.endswith(".html")
            )
        )
        if is_html_doc:
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; "
                "script-src 'self' 'unsafe-inline'; "
                "style-src 'self' 'unsafe-inline'; "
                "img-src 'self' data: blob: https: http:; "
                "media-src 'self' blob: https: http:; "
                "connect-src 'self' https: http:; "
                "manifest-src 'self'; "
                "worker-src 'self'; "
                "object-src 'none'; "
                "frame-ancestors 'none'; "
                "base-uri 'self'; "
                "form-action 'self'",
            )

    def end_headers(self) -> None:
        path_only = urlparse(self.path).path
        if (
            path_only in HTML_CLEAN_ROUTES
            or path_only in {"/sw.js", "/manifest.webmanifest"}
            or path_only.endswith((".html", ".css", ".js"))
        ):
            self.send_header("Cache-Control", "no-cache")
        self._send_security_headers(path_only)
        self._send_cors_headers()
        super().end_headers()

    def _redirect(
        self,
        location: str,
        extra_headers: dict[str, str] | list[tuple[str, str]] | None = None,
    ) -> None:
        self.send_response(302)
        self.send_header("Location", location)
        self.send_header("Content-Length", "0")
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            items = extra_headers.items() if isinstance(extra_headers, dict) else extra_headers
            for k, v in items:
                self.send_header(k, v)
        self.end_headers()

    def _send_html(
        self,
        html_body: str,
        status: int = 200,
        extra_headers: dict[str, str] | list[tuple[str, str]] | None = None,
    ) -> None:
        body = html_body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            items = extra_headers.items() if isinstance(extra_headers, dict) else extra_headers
            for k, v in items:
                self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _send_json(
        self,
        payload: dict,
        status: int = 200,
        extra_headers: dict[str, str] | list[tuple[str, str]] | None = None,
    ) -> None:
        body = json.dumps(payload, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            items = extra_headers.items() if isinstance(extra_headers, dict) else extra_headers
            for k, v in items:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _send_text(self, message: str, status: int) -> None:
        body = message.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self, max_bytes: int = 64 * 1024) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid Content-Length")
        if length <= 0 or length > max_bytes:
            raise ValueError("Invalid request body size")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def _parse_cookies(self) -> SimpleCookie:
        cookies = SimpleCookie()
        cookie_header = self.headers.get("Cookie", "")
        if cookie_header:
            try:
                cookies.load(cookie_header)
            except Exception:
                return SimpleCookie()
        return cookies

    def _extract_auth_details(self) -> tuple[str, str]:
        auth_header = self.headers.get("Authorization", "").strip()
        if auth_header.lower().startswith("bearer "):
            token = auth_header[7:].strip()
            if token:
                return token, "bearer"

        query = parse_qs(urlparse(self.path).query)
        query_token = query.get("token", [""])[0].strip()
        if query_token:
            return query_token, "query"

        morsel = self._parse_cookies().get(AUTH_COOKIE)
        if morsel and morsel.value:
            return morsel.value, "cookie"

        return "", ""

    def _extract_auth_token(self) -> str:
        return self._extract_auth_details()[0]

    def _auth_cookie_headers(self, session_token: str | None = None, *, clear: bool = False) -> list[tuple[str, str]]:
        secure_flag = "; Secure" if self._is_https_request() else ""
        if clear:
            return [
                ("Set-Cookie", f"{AUTH_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0{secure_flag}"),
                ("Set-Cookie", f"{CSRF_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0{secure_flag}"),
            ]
        assert session_token is not None
        csrf_token = secrets.token_urlsafe(32)
        return [
            ("Set-Cookie", f"{AUTH_COOKIE}={session_token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800{secure_flag}"),
            ("Set-Cookie", f"{CSRF_COOKIE}={csrf_token}; Path=/; SameSite=Lax; Max-Age=604800{secure_flag}"),
        ]

    def _csrf_bootstrap_headers(self) -> list[tuple[str, str]]:
        token, source = self._extract_auth_details()
        if source != "cookie" or not verify_session_token(token):
            return []
        morsel = self._parse_cookies().get(CSRF_COOKIE)
        if morsel and morsel.value:
            return []
        secure_flag = "; Secure" if self._is_https_request() else ""
        csrf_token = secrets.token_urlsafe(32)
        return [("Set-Cookie", f"{CSRF_COOKIE}={csrf_token}; Path=/; SameSite=Lax; Max-Age=604800{secure_flag}")]

    def _require_csrf_if_cookie(self) -> bool:
        token, source = self._extract_auth_details()
        if source != "cookie" or not token:
            return True
        morsel = self._parse_cookies().get(CSRF_COOKIE)
        cookie_csrf = morsel.value if morsel and morsel.value else ""
        header_csrf = self.headers.get("X-CSRF-Token", "").strip()
        if not cookie_csrf or not header_csrf or not hmac.compare_digest(header_csrf, cookie_csrf):
            self._send_json({"error": "CSRF token missing or invalid"}, status=403)
            return False
        return True

    def _authenticated_user(self) -> str | None:
        token = self._extract_auth_token()
        if not token:
            return None
        return verify_session_token(token)

    def _is_authenticated(self) -> bool:
        return self._authenticated_user() is not None

    def _require_auth_json(self) -> bool:
        if not self._is_authenticated():
            self._send_json({"error": "Authentication required"}, status=401)
            return False
        if self.command == "POST" and not self._require_csrf_if_cookie():
            return False
        return True

    def _require_admin_json(self) -> str | None:
        auth_user = self._authenticated_user()
        if not auth_user:
            self._send_json({"error": "Authentication required"}, status=401)
            return None
        if user_role(auth_user) != "admin":
            self._send_json({"error": "Admin access required"}, status=403)
            return None
        if self.command == "POST" and not self._require_csrf_if_cookie():
            return None
        return auth_user

    def _require_cloud_perm(self, perm: str) -> bool:
        auth_user = self._authenticated_user()
        if auth_user and user_role(auth_user) == "admin":
            return True
        if get_cloud_policy().get(perm, False):
            return True
        self._send_json(
            {"error": f"Cloud {perm} access is disabled by admin policy"},
            status=403,
        )
        return False

    def _check_api_rate_limit(self, route: str) -> bool:
        if not route.startswith("/api/"):
            return True
        ip = self._client_ip()
        wait = AUTH_LIMITER.check_bucket("api", ip, window_s=60, limit=300)
        if wait > 0:
            self._send_json(
                {"error": f"Too many API requests. Try again in {wait}s."},
                status=429,
                extra_headers={"Retry-After": str(wait)},
            )
            return False
        if self.command == "POST" and route.startswith("/api/admin/") and route != "/api/admin/fs/upload":
            admin_wait = AUTH_LIMITER.check_bucket("admin_post", ip, window_s=60, limit=60)
            if admin_wait > 0:
                self._send_json(
                    {"error": f"Too many admin requests. Try again in {admin_wait}s."},
                    status=429,
                    extra_headers={"Retry-After": str(admin_wait)},
                )
                return False
        return True

    def _stream_media_file(self, file_path: Path, download: bool = False) -> None:
        if not file_path.is_file():
            self._send_text("Not found", 404)
            return

        file_size = file_path.stat().st_size
        mime_type, _ = mimetypes.guess_type(str(file_path))
        mime_type = mime_type or "application/octet-stream"

        range_header = self.headers.get("Range")
        start = 0
        end = file_size - 1
        status_code = HTTPStatus.OK

        if range_header and file_size > 0:
            if not range_header.startswith("bytes="):
                self._send_text("Invalid range", 416)
                return
            spec = range_header[6:].split(",", 1)[0].strip()
            if "-" not in spec:
                self._send_text("Invalid range", 416)
                return
            start_s, end_s = spec.split("-", 1)
            try:
                if start_s == "":
                    suffix = int(end_s)
                    if suffix <= 0:
                        raise ValueError
                    start = max(0, file_size - suffix)
                    end = file_size - 1
                else:
                    start = int(start_s)
                    end = int(end_s) if end_s else file_size - 1
            except ValueError:
                self._send_text("Invalid range", 416)
                return

            if start < 0 or start >= file_size or end < start:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{file_size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return

            end = min(end, file_size - 1)
            status_code = HTTPStatus.PARTIAL_CONTENT

        content_length = (end - start + 1) if file_size > 0 else 0
        is_active_content = file_path.suffix.lower() in ACTIVE_CONTENT_EXTS
        self.send_response(status_code)
        self.send_header("Content-Type", "application/octet-stream" if is_active_content else mime_type)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(content_length))
        if status_code == HTTPStatus.PARTIAL_CONTENT:
            self.send_header("Content-Range", f"bytes {start}-{end}/{file_size}")
        if is_active_content:
            self.send_header("Content-Security-Policy", "sandbox")
        if download or is_active_content:
            self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quote(file_path.name)}")
        self.end_headers()

        if self.command == "HEAD" or content_length == 0:
            return

        remaining = content_length
        try:
            with file_path.open("rb") as f:
                f.seek(start)
                while remaining > 0:
                    chunk = f.read(min(CHUNK_SIZE, remaining))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remaining -= len(chunk)
        except ConnectionError:
            pass

    def _probe_codecs(self, file_path: Path) -> tuple[str, str]:
        ffprobe_bin = shutil.which("ffprobe")
        if not ffprobe_bin:
            return "", ""
        try:
            out = subprocess.check_output(
                [
                    ffprobe_bin,
                    "-v",
                    "error",
                    "-show_entries",
                    "stream=codec_type,codec_name",
                    "-of",
                    "json",
                    str(file_path),
                ],
                stderr=subprocess.DEVNULL,
                timeout=5,
            )
            streams = json.loads(out.decode("utf-8")).get("streams", [])
            v_codec = next((s.get("codec_name", "") for s in streams if s.get("codec_type") == "video"), "")
            a_codec = next((s.get("codec_name", "") for s in streams if s.get("codec_type") == "audio"), "")
            return v_codec, a_codec
        except Exception:
            return "", ""

    def _stream_transcoded_mp4(self, file_path: Path) -> None:
        if not file_path.is_file():
            self._send_text("Not found", 404)
            return
        if classify_file(file_path) != "video":
            self._send_json({"error": "Not a video file"}, status=400)
            return

        ffmpeg_bin = shutil.which("ffmpeg")
        if not ffmpeg_bin:
            self._send_text("ffmpeg not installed on server", 501)
            return

        v_codec, a_codec = self._probe_codecs(file_path)
        v_args = ["-c:v", "copy"] if v_codec == "h264" else [
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "24",
            "-pix_fmt", "yuv420p", "-vf", "scale='min(1280,iw)':-2",
        ]
        a_args = ["-c:a", "copy"] if a_codec == "aac" else ["-c:a", "aac", "-ac", "2", "-b:a", "128k"]

        cmd = [
            ffmpeg_bin,
            "-v", "error",
            "-i", str(file_path),
            *v_args,
            *a_args,
            "-movflags", "frag_keyframe+empty_moov+default_base_moof",
            "-f", "mp4",
            "pipe:1",
        ]

        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        self.close_connection = True
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "video/mp4")
        self.send_header("Connection", "close")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

        try:
            assert proc.stdout is not None
            while True:
                chunk = proc.stdout.read(CHUNK_SIZE)
                if not chunk:
                    break
                self.wfile.write(chunk)
        except ConnectionError:
            pass
        finally:
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait(timeout=2)

    def _serve_thumbnail(self, raw_rel: str, query: dict) -> None:
        if not self._is_authenticated():
            self._send_text("Unauthorized", 401)
            return
        try:
            rel = unquote(raw_rel)
            source = safe_media_path(rel)
        except PermissionError:
            self._send_text("Forbidden", 403)
            return
        if not source.is_file():
            self._send_text("Not found", 404)
            return
        auth_user = self._authenticated_user()
        if (
            classify_file(source) != "audio"
            and user_role(auth_user) != "admin"
            and not get_cloud_policy().get("read", True)
        ):
            self._send_text("Forbidden", 403)
            return
        try:
            width = int(query.get("w", ["480"])[0])
        except (TypeError, ValueError):
            width = 480
        width = max(64, min(width, 1600))
        if source.suffix.lower() == ".svg":
            self._redirect(f"/media/{quote(rel)}")
            return
        asset = MEDIA_DB.get_asset(rel)
        if asset is None:
            MEDIA_INDEXER.index_file(source)
            asset = MEDIA_DB.get_asset(rel)
        duration = float(asset.get("duration") or 0) if asset else 0
        try:
            stat = source.stat()
            version = f"{stat.st_mtime_ns}-{stat.st_size}"
        except OSError:
            version = ""
        thumb = ensure_thumbnail(THUMBS_DIR, source, rel, width, classify_file(source), duration, version)
        if not thumb:
            self._send_text("Not found", 404)
            return
        try:
            data = thumb.read_bytes()
        except OSError:
            self._send_text("Not found", 404)
            return
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "image/jpeg")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "private, max-age=604800")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _handle_list_media(self, query: dict) -> None:
        rel_dir = query.get("dir", [""])[0]
        kind_filter = query.get("kind", ["all"])[0]
        if kind_filter != "audio" and not self._require_cloud_perm("read"):
            return
        try:
            target_dir = safe_media_path(rel_dir)
        except PermissionError:
            self._send_json({"error": "Invalid directory"}, status=403)
            return

        if not target_dir.is_dir():
            self._send_json({"error": "Directory not found"}, status=404)
            return

        auth_user = self._authenticated_user()
        is_admin = user_role(auth_user) == "admin"
        owned_folders = set() if is_admin else USER_DB.owned_folders(auth_user)
        owned_files = set() if is_admin else USER_DB.owned_files(auth_user)

        folders = []
        files = []
        counts = {"all": 0, "video": 0, "image": 0, "audio": 0, "file": 0}
        try:
            entries = sorted(
                target_dir.iterdir(),
                key=lambda p: (not p.is_dir(), p.name.lower()),
            )
        except OSError:
            logger.exception("Cannot read media directory")
            self._send_json({"error": "Cannot read directory"}, status=403)
            return

        for entry in entries:
            if entry.name.startswith("."):
                continue
            try:
                rel = entry.relative_to(MEDIA_ROOT).as_posix()
                if entry.is_dir():
                    folders.append(
                        {
                            "name": entry.name,
                            "path": rel,
                            "can_delete": True,
                            "owned": rel in owned_folders,
                        }
                    )
                    continue
                if not entry.is_file():
                    continue
                kind = classify_file(entry)
                counts["all"] += 1
                counts[kind] = counts.get(kind, 0) + 1
                if kind_filter != "all" and kind != kind_filter:
                    continue
                stat = entry.stat()
            except OSError:
                continue
            files.append(
                {
                    "name": entry.name,
                    "path": rel,
                    "kind": kind,
                    "size": stat.st_size,
                    "modified": int(stat.st_mtime),
                    "url": f"/media/{quote(rel)}",
                    "can_delete": is_admin or (kind != "audio"),
                    "owned": rel in owned_files,
                }
            )

        usage = shutil.disk_usage(MEDIA_ROOT)
        current_rel = "" if target_dir == MEDIA_ROOT else target_dir.relative_to(MEDIA_ROOT).as_posix()
        self._send_json(
            {
                "dir": current_rel,
                "media_root": str(MEDIA_ROOT),
                "folders": folders,
                "files": files,
                "counts": counts,
                "storage": {
                    "total_bytes": usage.total,
                    "used_bytes": usage.used,
                    "free_bytes": usage.free,
                },
                "capabilities": {
                    "ffmpeg": bool(shutil.which("ffmpeg")),
                },
                "user": self._authenticated_user(),
                "role": user_role(self._authenticated_user()),
            },
            extra_headers=self._csrf_bootstrap_headers() or None,
        )

    def _handle_upload(
        self,
        root: Path,
        rel_dir: str,
        raw_name: str,
        *,
        allow_hidden: bool,
        restrict_existing: bool = False,
        auth_user: str | None = None,
    ) -> None:
        try:
            length = int(self.headers.get("Content-Length", "-1"))
        except ValueError:
            length = -1
        if length < 0:
            self._send_json({"error": "Content-Length header required"}, status=411)
            return
        if length > MAX_UPLOAD_BYTES:
            self.close_connection = True
            self._send_json({"error": "File exceeds maximum allowed upload size"}, status=413)
            return

        try:
            filename = sanitize_filename(raw_name, allow_hidden=allow_hidden)
            target_dir = safe_scoped_path(root, rel_dir, block_hidden=not allow_hidden)
            if not target_dir.is_dir():
                self.close_connection = True
                self._send_json({"error": "Target directory not found"}, status=404)
                return
            dest = safe_scoped_path(
                root,
                f"{rel_dir}/{filename}" if rel_dir else filename,
                block_hidden=not allow_hidden,
            )
            existed_before = dest.exists()
            if restrict_existing and existed_before:
                self.close_connection = True
                self._send_json(
                    {"error": "File already exists; standard users cannot overwrite or update existing files"},
                    status=403,
                )
                return
            tmp_dest = dest.with_name(f".{dest.name}.uploading.{secrets.token_hex(4)}")
        except (ValueError, PermissionError) as exc:
            self.close_connection = True
            self._send_json({"error": str(exc)}, status=400)
            return

        remaining = length
        try:
            with tmp_dest.open("wb") as out:
                while remaining > 0:
                    chunk = self.rfile.read(min(CHUNK_SIZE, remaining))
                    if not chunk:
                        raise IOError("Upload interrupted before Content-Length reached")
                    out.write(chunk)
                    remaining -= len(chunk)
            if restrict_existing and dest.exists():
                tmp_dest.unlink(missing_ok=True)
                self._send_json(
                    {"error": "File already exists; standard users cannot overwrite or update existing files"},
                    status=403,
                )
                return
            tmp_dest.replace(dest)
            rel_saved = dest.relative_to(root).as_posix()
            if root == MEDIA_ROOT:
                if not existed_before and auth_user:
                    USER_DB.record_file(rel_saved, auth_user)
                VECTOR_DB.index_file(MEDIA_ROOT, dest, classify_file(dest))
                MEDIA_INDEXER.enqueue(rel_saved)
            else:
                sync_media_vector_after_write(dest)
        except Exception:
            logger.exception("Upload failed on %s", self.path)
            if tmp_dest.exists():
                tmp_dest.unlink(missing_ok=True)
            self._send_json({"error": "Upload failed"}, status=500)
            return

        self._send_json(
            {"ok": True, "name": dest.name, "path": rel_saved, "size": dest.stat().st_size},
            status=201,
        )

    def _extract_pb_proxy_admin(self) -> tuple[str | None, str, str]:
        morsel = self._parse_cookies().get(AUTH_COOKIE)
        if morsel and morsel.value:
            user = verify_session_token(morsel.value)
            if user:
                return user, morsel.value, "cookie"

        if self.command in {"GET", "HEAD"}:
            query = parse_qs(urlparse(self.path).query)
            query_token = query.get("token", [""])[0].strip()
            if query_token:
                user = verify_session_token(query_token)
                if user:
                    return user, query_token, "query"

        auth_header = self.headers.get("Authorization", "").strip()
        if auth_header.lower().startswith("bearer "):
            token = auth_header[7:].strip()
            if token:
                user = verify_session_token(token)
                if user:
                    return user, token, "bearer"

        return None, "", ""

    def _verify_pb_same_origin(self) -> bool:
        sec_fetch = self.headers.get("Sec-Fetch-Site", "").strip().lower()
        if sec_fetch == "cross-site":
            return False
        origin = self.headers.get("Origin", "").strip()
        if not origin:
            return True
        parsed_origin = urlparse(origin)
        if parsed_origin.scheme not in {"http", "https"} or not parsed_origin.netloc:
            return False
        req_host = (
            self.headers.get("X-Forwarded-Host", "").split(",")[0].strip()
            or self.headers.get("Host", "").strip()
        )
        if req_host and parsed_origin.netloc.lower() == req_host.lower():
            return True
        return origin in CORS_ORIGINS

    @staticmethod
    def _rewrite_pb_location(location: str, upstream: str) -> str:
        loc = str(location or "").strip()
        if not loc:
            return loc
        clean_up = upstream.rstrip("/")
        if clean_up and loc.startswith(clean_up):
            rest = loc[len(clean_up):] or "/"
            if rest.startswith(f"{PB_PROXY_PREFIX}/") or rest == PB_PROXY_PREFIX:
                return rest
            return f"{PB_PROXY_PREFIX}{rest if rest.startswith('/') else '/' + rest}"
        if loc.startswith("/") and not loc.startswith("//"):
            if loc == PB_PROXY_PREFIX or loc.startswith(f"{PB_PROXY_PREFIX}/"):
                return loc
            return f"{PB_PROXY_PREFIX}{loc}"
        return loc

    def _send_pb_unavailable(self, status: int, title: str, detail: str, is_page_nav: bool) -> None:
        self.close_connection = True
        if not is_page_nav:
            self._send_json(
                {"error": title, "detail": detail},
                status=status,
                extra_headers=[("Connection", "close")],
            )
            return
        safe_title = title.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        safe_detail = detail.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{safe_title} — PocketNode</title>
  <link rel="stylesheet" href="/styles.css" />
</head>
<body class="login-center">
  <div class="card auth-card auth-compact" style="max-width:460px">
    <h1 class="auth-title" style="margin-bottom:8px">{safe_title}</h1>
    <p class="home-sub" style="margin-bottom:18px">{safe_detail}</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <a class="btn primary small" href="/pb/_/">Retry</a>
      <a class="btn secondary small" href="/admin">Back to Admin Console</a>
    </div>
  </div>
</body>
</html>"""
        self._send_html(html, status=status, extra_headers=[("Connection", "close")])

    def _handle_pb_proxy(self) -> None:
        parsed = urlparse(self.path)
        route = parsed.path
        is_root_alias = route in {PB_PROXY_PREFIX, f"{PB_PROXY_PREFIX}/", f"{PB_PROXY_PREFIX}/_"}
        subpath = route[len(PB_PROXY_PREFIX):] or "/"
        accept_hdr = self.headers.get("Accept", "").lower()
        is_page_nav = self.command in {"GET", "HEAD"} and (
            is_root_alias or subpath == "/_/" or ("text/html" in accept_hdr and not subpath.startswith("/api/"))
        )

        auth_user, token, source = self._extract_pb_proxy_admin()
        if not auth_user:
            self.close_connection = True
            if is_page_nav:
                self._redirect("/admin-login", extra_headers=[("Connection", "close")])
            else:
                self._send_json(
                    {"error": "Authentication required"},
                    status=401,
                    extra_headers=[("Connection", "close")],
                )
            return
        if user_role(auth_user) != "admin":
            self.close_connection = True
            if is_page_nav:
                self._redirect("/vault", extra_headers=[("Connection", "close")])
            else:
                self._send_json(
                    {"error": "Admin access required"},
                    status=403,
                    extra_headers=[("Connection", "close")],
                )
            return

        if source == "query" and self.command == "GET":
            filtered_qs = urlencode(
                [
                    (k, v)
                    for k, vals in parse_qs(parsed.query, keep_blank_values=True).items()
                    if k != "token"
                    for v in vals
                ]
            )
            target_route = f"{PB_PROXY_PREFIX}/_/" if is_root_alias else route
            clean_loc = f"{target_route}?{filtered_qs}" if filtered_qs else target_route
            self._redirect(clean_loc, extra_headers=self._auth_cookie_headers(token))
            return

        if is_root_alias and self.command in {"GET", "HEAD"}:
            clean_loc = f"{PB_PROXY_PREFIX}/_/?{parsed.query}" if parsed.query else f"{PB_PROXY_PREFIX}/_/"
            self._redirect(clean_loc)
            return

        if self.command in {"POST", "PUT", "PATCH", "DELETE"} and not self._verify_pb_same_origin():
            self.close_connection = True
            self._send_json(
                {"error": "Cross-origin request blocked"},
                status=403,
                extra_headers=[("Connection", "close")],
            )
            return

        upstream = _pb_upstream_url()
        if not upstream:
            self._send_pb_unavailable(
                503,
                "PocketBase is not configured",
                "Set POCKETBASE_URL in your local .env (for example http://127.0.0.1:8090) and restart PocketNode.",
                is_page_nav,
            )
            return

        up = urlparse(upstream)
        if up.scheme not in {"http", "https"} or not up.hostname:
            self._send_pb_unavailable(500, "Invalid PocketBase URL", "Check POCKETBASE_URL in .env.", is_page_nav)
            return

        raw_cl = self.headers.get("Content-Length", "").strip()
        req_body_len = 0
        if raw_cl:
            try:
                req_body_len = int(raw_cl)
            except ValueError:
                self.close_connection = True
                self._send_json(
                    {"error": "Invalid Content-Length"},
                    status=400,
                    extra_headers=[("Connection", "close")],
                )
                return
            if req_body_len < 0 or req_body_len > MAX_UPLOAD_BYTES:
                self.close_connection = True
                self._send_json(
                    {"error": "Request body too large"},
                    status=413,
                    extra_headers=[("Connection", "close")],
                )
                return

        up_host = up.hostname
        up_port = up.port or (443 if up.scheme == "https" else 80)
        up_base = up.path.rstrip("/")
        target_path = f"{up_base}{subpath}" + (f"?{parsed.query}" if parsed.query else "")

        conn_cls = http.client.HTTPSConnection if up.scheme == "https" else http.client.HTTPConnection
        connect_timeout = 2.0 if up_host in {"127.0.0.1", "localhost", "::1"} else 5.0
        conn = conn_cls(up_host, up_port, timeout=connect_timeout)
        try:
            conn.connect()
            if conn.sock is not None:
                conn.sock.settimeout(30.0)
            conn.putrequest(self.command, target_path, skip_accept_encoding=True)
            conn.putheader("Accept-Encoding", "identity")
            for hdr_name, hdr_val in self.headers.items():
                if hdr_name.lower() in PB_SKIP_REQ_HEADERS:
                    continue
                conn.putheader(hdr_name, hdr_val)
            conn.endheaders()

            remaining = req_body_len
            while remaining > 0:
                chunk = self.rfile.read(min(CHUNK_SIZE, remaining))
                if not chunk:
                    break
                conn.send(chunk)
                remaining -= len(chunk)

            resp = conn.getresponse()
            resp_ct = resp.getheader("Content-Type") or ""
            is_sse = "text/event-stream" in resp_ct.lower()
            is_pb_html = (
                self.command == "GET"
                and resp.status == 200
                and subpath in {"/_", "/_/", "/_/index.html"}
                and "text/html" in resp_ct.lower()
            )

            if is_pb_html:
                raw_html = resp.read(2 * 1024 * 1024)
                text = raw_html.decode("utf-8", "replace")
                text = (
                    text.replace('href="/_/', f'href="{PB_PROXY_PREFIX}/_/')
                    .replace('src="/_/', f'src="{PB_PROXY_PREFIX}/_/')
                    .replace('content="/_/', f'content="{PB_PROXY_PREFIX}/_/')
                )
                body = text.encode("utf-8")
                self.send_response(resp.status)
                for hdr_name, hdr_val in resp.getheaders():
                    low = hdr_name.lower()
                    if low in PB_SKIP_RESP_HEADERS:
                        continue
                    if low == "location":
                        hdr_val = self._rewrite_pb_location(hdr_val, upstream)
                    self.send_header(hdr_name, hdr_val)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)
                return

            no_body_status = resp.status in {204, 304} or (100 <= resp.status < 200)
            upstream_cl = resp.getheader("Content-Length")
            stream_close = is_sse or (upstream_cl is None and self.command != "HEAD" and not no_body_status)
            if stream_close:
                self.close_connection = True

            self.send_response(resp.status)
            for hdr_name, hdr_val in resp.getheaders():
                low = hdr_name.lower()
                if low in PB_SKIP_RESP_HEADERS:
                    continue
                if low == "location":
                    hdr_val = self._rewrite_pb_location(hdr_val, upstream)
                self.send_header(hdr_name, hdr_val)

            if stream_close:
                self.send_header("Connection", "close")
            elif upstream_cl is not None and not no_body_status:
                self.send_header("Content-Length", upstream_cl)

            if is_sse:
                self.send_header("Cache-Control", "no-cache")
                self.send_header("X-Accel-Buffering", "no")
                try:
                    if conn.sock is not None:
                        conn.sock.settimeout(None)
                    self.connection.settimeout(None)
                except OSError:
                    pass

            self.end_headers()

            if self.command == "HEAD" or no_body_status:
                return

            read_fn = resp.read1 if hasattr(resp, "read1") else resp.read
            while True:
                chunk = read_fn(8192)
                if not chunk:
                    break
                self.wfile.write(chunk)
                if stream_close:
                    self.wfile.flush()
        except (ConnectionError, BrokenPipeError):
            pass
        except (OSError, http.client.HTTPException, TimeoutError):
            if not self.wfile.closed:
                try:
                    self._send_pb_unavailable(
                        502,
                        "PocketBase is unreachable",
                        "Could not connect to the PocketBase server. Make sure PocketBase is running and POCKETBASE_URL is reachable.",
                        is_page_nav,
                    )
                except Exception:
                    pass
        finally:
            try:
                conn.close()
            except Exception:
                pass

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Access-Control-Max-Age", "86400")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == PB_PROXY_PREFIX or parsed.path.startswith(f"{PB_PROXY_PREFIX}/"):
            self._handle_pb_proxy()
            return
        if parsed.path.startswith("/thumb/"):
            self._serve_thumbnail(parsed.path[len("/thumb/"):], parse_qs(parsed.query))
            return
        if parsed.path.startswith("/media/"):
            if not self._is_authenticated():
                self._send_text("Unauthorized", 401)
                return
            try:
                file_path = safe_media_path(parsed.path[len("/media/"):])
            except PermissionError:
                self._send_text("Forbidden", 403)
                return
            if (
                classify_file(file_path) != "audio"
                and user_role(self._authenticated_user()) != "admin"
                and not get_cloud_policy().get("read", True)
            ):
                self._send_text("Forbidden", 403)
                return
            self._stream_media_file(file_path)
            return
        super().do_HEAD()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        route = parsed.path
        query = parse_qs(parsed.query)

        if route == PB_PROXY_PREFIX or route.startswith(f"{PB_PROXY_PREFIX}/"):
            self._handle_pb_proxy()
            return

        if not self._check_api_rate_limit(route):
            return

        if route == "/health":
            self._send_json({"status": "ok"})
            return

        if route == "/api/status":
            if not self._is_authenticated():
                self._send_json({"status": "online"})
                return
            usage = shutil.disk_usage(MEDIA_ROOT)
            self._send_json(
                {
                    "status": "online",
                    "uptime_seconds": round(time.monotonic() - START_TIME, 1),
                    "arch": platform.machine() or "unknown",
                    "system": platform.system(),
                    "hostname": socket.gethostname(),
                    "port": PORT,
                    "storage_free_gb": round(usage.free / (1024**3), 2),
                    "version": APP_VERSION,
                    "ffmpeg": bool(shutil.which("ffmpeg")),
                }
            )
            return

        if route == "/api/auth/me":
            auth_user = self._authenticated_user()
            payload = {
                "authenticated": auth_user is not None,
                "user": auth_user,
                "role": user_role(auth_user) if auth_user else None,
                "allow_registration": ALLOW_REGISTRATION,
                "policy": effective_policy_for(auth_user),
            }
            if auth_user is not None:
                payload["registered_users"] = USER_DB.count()
                if user_role(auth_user) == "admin":
                    payload["cloud_policy"] = get_cloud_policy()
            self._send_json(payload, extra_headers=self._csrf_bootstrap_headers() or None)
            return

        if route == "/api/admin/overview":
            admin_user = self._require_admin_json()
            if not admin_user:
                return
            usage = shutil.disk_usage(MEDIA_ROOT)
            self._send_json(
                {
                    "admin_user": admin_user,
                    "primary_admin": MEDIA_USER,
                    "server": {
                        "status": "online",
                        "uptime_seconds": round(time.monotonic() - START_TIME, 1),
                        "arch": platform.machine() or "unknown",
                        "system": platform.system(),
                        "hostname": socket.gethostname(),
                        "port": PORT,
                        "version": APP_VERSION,
                        "ffmpeg": bool(shutil.which("ffmpeg")),
                        "allow_registration": ALLOW_REGISTRATION,
                        "cors_origins": CORS_ORIGINS,
                    },
                    "storage": {
                        "media_root": str(MEDIA_ROOT),
                        "admin_root": str(ADMIN_ROOT),
                        "total_bytes": usage.total,
                        "used_bytes": usage.used,
                        "free_bytes": usage.free,
                    },
                    "discovery": {
                        "tunnel_url": (BASE_DIR / ".tunnel_url").read_text(encoding="utf-8").strip()
                        if (BASE_DIR / ".tunnel_url").is_file()
                        else "",
                        "gist_id": os.environ.get("DISCOVERY_GIST_ID", "").strip(),
                        "gist_configured": bool(
                            os.environ.get("DISCOVERY_GIST_ID", "").strip()
                            and os.environ.get("GITHUB_GIST_TOKEN", "").strip()
                        ),
                        "auto_push_config": os.environ.get("AUTO_PUSH_CONFIG", "0").strip().lower()
                        not in {"0", "false", "no", "off"},
                        "auto_update": os.environ.get("AUTO_UPDATE", "1").strip().lower()
                        not in {"0", "false", "no", "off"},
                        "frontend_url": FRONTEND_URL,
                        "repo_sync_configured": bool(
                            os.environ.get("GITHUB_REPO_TOKEN", "").strip()
                            or os.environ.get("GITHUB_GIST_TOKEN", "").strip()
                        ),
                    },
                    "data_summary": {
                        "vault": summarize_media_vault(),
                        "vectors": VECTOR_DB.stats(),
                    },
                    "pocketbase": (lambda pb_up: {
                        "configured": bool(pb_up),
                        "reachable": _probe_pb_health(pb_up) if pb_up else False,
                        "active": getattr(VECTOR_DB, "backend", "sqlite") == "pocketbase"
                        or getattr(USER_DB, "backend", "sqlite") == "pocketbase",
                        "vector_backend": getattr(VECTOR_DB, "backend", "sqlite"),
                        "auth_backend": getattr(USER_DB, "backend", "sqlite"),
                        "url": sanitize_pb_url(pb_up) if pb_up else "",
                        "port": _pb_port(pb_up),
                        "direct_url": _pb_direct_url(pb_up, self.headers.get("Host", "").strip()),
                        "proxy_path": f"{PB_PROXY_PREFIX}/_/",
                    })(_pb_upstream_url()),
                    "users": USER_DB.list_users(),
                    "cloud_policy": get_cloud_policy(),
                },
                extra_headers=self._csrf_bootstrap_headers() or None,
            )
            return

        if route == "/api/admin/fs/list":
            if not self._require_admin_json():
                return
            scope = query.get("scope", ["mobile"])[0]
            rel_dir = query.get("dir", [""])[0]
            root = admin_root_for_scope(scope)
            try:
                target_dir = safe_scoped_path(root, rel_dir)
            except PermissionError:
                self._send_json({"error": "Invalid directory"}, status=403)
                return
            if not target_dir.is_dir():
                self._send_json({"error": "Directory not found"}, status=404)
                return

            folders = []
            files = []
            try:
                entries = sorted(
                    target_dir.iterdir(),
                    key=lambda p: (not p.is_dir(), p.name.lower()),
                )
            except OSError:
                logger.exception("Cannot read admin directory")
                self._send_json({"error": "Cannot read directory"}, status=403)
                return

            resolved_scope = "media" if root == MEDIA_ROOT else "mobile"
            for entry in entries:
                if ".uploading." in entry.name:
                    continue
                try:
                    rel = entry.relative_to(root).as_posix()
                    stat = entry.stat()
                    if entry.is_dir():
                        folders.append(
                            {
                                "name": entry.name,
                                "path": rel,
                                "modified": int(stat.st_mtime),
                            }
                        )
                    elif entry.is_file():
                        kind = classify_file(entry)
                        files.append(
                            {
                                "name": entry.name,
                                "path": rel,
                                "kind": kind,
                                "size": stat.st_size,
                                "modified": int(stat.st_mtime),
                                "editable": is_editable_text_file(entry, stat.st_size),
                                "url": f"/api/admin/fs/raw?scope={resolved_scope}&path={quote(rel)}",
                            }
                        )
                except OSError:
                    continue

            usage = shutil.disk_usage(root)
            current_rel = "" if target_dir == root else target_dir.relative_to(root).as_posix()
            self._send_json(
                {
                    "scope": resolved_scope,
                    "root": str(root),
                    "dir": current_rel,
                    "folders": folders,
                    "files": files,
                    "storage": {
                        "total_bytes": usage.total,
                        "used_bytes": usage.used,
                        "free_bytes": usage.free,
                    },
                },
                extra_headers=self._csrf_bootstrap_headers() or None,
            )
            return

        if route == "/api/admin/fs/read":
            if not self._require_admin_json():
                return
            scope = query.get("scope", ["mobile"])[0]
            rel_path = query.get("path", [""])[0]
            root = admin_root_for_scope(scope)
            try:
                target = safe_scoped_path(root, rel_path)
            except PermissionError:
                self._send_json({"error": "Invalid path"}, status=403)
                return
            if not target.is_file():
                self._send_json({"error": "File not found"}, status=404)
                return
            size = target.stat().st_size
            if size > MAX_EDIT_BYTES:
                self._send_json({"error": "File is too large to edit in browser (max 1 MB)"}, status=413)
                return
            try:
                content = target.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                self._send_json({"error": "Binary file cannot be edited as UTF-8 text"}, status=415)
                return
            except OSError:
                logger.exception("Cannot read admin file")
                self._send_json({"error": "Cannot read file"}, status=403)
                return
            self._send_json(
                {
                    "scope": "media" if root == MEDIA_ROOT else "mobile",
                    "path": target.relative_to(root).as_posix(),
                    "name": target.name,
                    "size": size,
                    "content": content,
                }
            )
            return

        if route == "/api/admin/fs/raw":
            if not self._require_admin_json():
                return
            scope = query.get("scope", ["mobile"])[0]
            rel_path = query.get("path", [""])[0]
            root = admin_root_for_scope(scope)
            try:
                target = safe_scoped_path(root, rel_path)
            except PermissionError:
                self._send_text("Forbidden", 403)
                return
            download = query.get("download", ["0"])[0] == "1"
            self._stream_media_file(target, download=download)
            return

        if route == "/api/photos/stats":
            if not self._require_auth_json():
                return
            auth_user = self._authenticated_user()
            stats = MEDIA_DB.stats()
            stats["favorites"] = MEDIA_DB.favorite_count(auth_user)
            stats["index"] = MEDIA_INDEXER.status()
            self._send_json(stats)
            return

        if route == "/api/photos/timeline":
            if not self._require_auth_json():
                return
            auth_user = self._authenticated_user()
            is_admin = user_role(auth_user) == "admin"
            kind = query.get("kind", ["image"])[0]
            if kind not in {"image", "video", "audio", "visual", "all"}:
                kind = "image"
            if kind != "audio" and not self._require_cloud_perm("read"):
                return
            search = query.get("q", [""])[0].strip()
            favorite_only = query.get("favorite", ["0"])[0].lower() in {"1", "true", "yes"}
            try:
                before = int(query.get("before", ["0"])[0])
            except (TypeError, ValueError):
                before = 0
            before_path = query.get("before_path", [""])[0]
            try:
                limit = int(query.get("limit", ["120"])[0])
            except (TypeError, ValueError):
                limit = 120
            items, next_cursor = MEDIA_DB.timeline(
                kind=kind,
                q=search,
                favorite_user=auth_user,
                favorite_only=favorite_only,
                before=before,
                before_path=before_path,
                limit=limit,
            )
            owned = set() if is_admin else USER_DB.owned_files(auth_user)
            db_counts = MEDIA_DB.counts()
            self._send_json(
                {
                    "items": [_asset_json(i, owned=owned, is_admin=is_admin) for i in items],
                    "next": next_cursor,
                    "counts": db_counts["counts"],
                    "favorites": MEDIA_DB.favorite_count(auth_user),
                }
            )
            return

        if route == "/api/photos/memories":
            if not self._require_auth_json():
                return
            auth_user = self._authenticated_user()
            is_admin = user_role(auth_user) == "admin"
            owned = set() if is_admin else USER_DB.owned_files(auth_user)
            items = MEDIA_DB.memories()
            self._send_json({"items": [_asset_json(i, owned=owned, is_admin=is_admin) for i in items]})
            return

        if route == "/api/photos/albums":
            if not self._require_auth_json():
                return
            auth_user = self._authenticated_user()
            is_admin = user_role(auth_user) == "admin"
            owned = set() if is_admin else USER_DB.owned_files(auth_user)
            albums = MEDIA_DB.album_list()
            for album in albums:
                cover = album.pop("cover_path", None)
                cover_asset = MEDIA_DB.get_asset(cover) if cover else None
                album["cover"] = _asset_json(cover_asset, owned=owned, is_admin=is_admin) if cover_asset else None
            self._send_json({"albums": albums})
            return

        album_match = re.fullmatch(r"/api/photos/albums/(\d+)", route)
        if album_match:
            if not self._require_auth_json():
                return
            auth_user = self._authenticated_user()
            is_admin = user_role(auth_user) == "admin"
            owned = set() if is_admin else USER_DB.owned_files(auth_user)
            album = MEDIA_DB.album_get(int(album_match.group(1)))
            if not album:
                self._send_json({"error": "Album not found"}, status=404)
                return
            album["items"] = [_asset_json(i, owned=owned, is_admin=is_admin) for i in album["items"]]
            self._send_json({"album": album})
            return

        if route == "/api/media/continue":
            if not self._require_auth_json():
                return
            auth_user = self._authenticated_user()
            is_admin = user_role(auth_user) == "admin"
            owned = set() if is_admin else USER_DB.owned_files(auth_user)
            items = MEDIA_DB.continue_watching(auth_user)
            self._send_json({"items": [_asset_json(i, owned=owned, is_admin=is_admin) for i in items]})
            return

        if route == "/api/media/detail":
            if not self._require_auth_json():
                return
            auth_user = self._authenticated_user()
            is_admin = user_role(auth_user) == "admin"
            rel = query.get("path", [""])[0]
            try:
                source = safe_media_path(rel)
            except PermissionError:
                self._send_json({"error": "Invalid path"}, status=403)
                return
            if not source.is_file():
                self._send_json({"error": "Not found"}, status=404)
                return
            rel = source.relative_to(MEDIA_ROOT).as_posix()
            asset = MEDIA_DB.get_asset(rel)
            if asset is None:
                MEDIA_INDEXER.index_file(source)
                asset = MEDIA_DB.get_asset(rel)
            if asset is None:
                self._send_json({"error": "Not indexed"}, status=404)
                return
            asset["favorite"] = MEDIA_DB.is_favorite(auth_user, rel)
            owned = set() if is_admin else USER_DB.owned_files(auth_user)
            progress = MEDIA_DB.get_progress(auth_user, rel)
            payload = _asset_json(asset, owned=owned, is_admin=is_admin)
            payload["progress"] = progress["position"] if progress else 0
            self._send_json(payload)
            return

        if route == "/api/media/subtitles":
            if not self._is_authenticated():
                self._send_text("Unauthorized", 401)
                return
            rel = query.get("path", [""])[0]
            try:
                source = safe_media_path(rel)
            except PermissionError:
                self._send_text("Forbidden", 403)
                return
            if not source.is_file() or source.suffix.lower() not in {".srt", ".vtt"}:
                self._send_text("Not found", 404)
                return
            if source.stat().st_size > 4 * 1024 * 1024:
                self._send_text("Subtitle too large", 413)
                return
            try:
                text = source.read_text(encoding="utf-8-sig", errors="replace")
            except OSError:
                self._send_text("Not found", 404)
                return
            if source.suffix.lower() == ".srt":
                text = _srt_to_vtt(text)
            body = text.encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/vtt; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "private, max-age=3600")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
            return

        if route == "/api/admin/library":
            if not self._require_admin_json():
                return
            stats = MEDIA_DB.stats()
            self._send_json(
                {
                    **stats,
                    "index": MEDIA_INDEXER.status(),
                    "media_root": str(MEDIA_ROOT),
                    "thumbs_dir": str(THUMBS_DIR),
                    "users": USER_DB.count(),
                }
            )
            return

        if route == "/api/media":
            if not self._require_auth_json():
                return
            self._handle_list_media(query)
            return

        if route == "/api/vectors/stats":
            if not self._require_admin_json():
                return
            self._send_json(VECTOR_DB.stats())
            return

        if route == "/api/vectors/list":
            if not self._require_admin_json():
                return
            kind = query.get("kind", ["all"])[0]
            try:
                limit = int(query.get("limit", ["50"])[0])
            except ValueError:
                limit = 50
            self._send_json({"items": VECTOR_DB.list_docs(kind=kind, limit=limit), "stats": VECTOR_DB.stats()})
            return

        if route.startswith("/thumb/"):
            self._serve_thumbnail(route[len("/thumb/"):], query)
            return

        if route.startswith("/media/"):
            if not self._is_authenticated():
                self._send_text("Unauthorized", 401)
                return
            try:
                file_path = safe_media_path(route[len("/media/"):])
            except PermissionError:
                self._send_text("Forbidden", 403)
                return
            if (
                classify_file(file_path) != "audio"
                and user_role(self._authenticated_user()) != "admin"
                and not get_cloud_policy().get("read", True)
            ):
                self._send_text("Forbidden", 403)
                return
            download = query.get("download", ["0"])[0] == "1"
            self._stream_media_file(file_path, download=download)
            return

        if route.startswith("/stream/"):
            if not self._is_authenticated():
                self._send_text("Unauthorized", 401)
                return
            try:
                file_path = safe_media_path(route[len("/stream/"):])
            except PermissionError:
                self._send_text("Forbidden", 403)
                return
            if (
                classify_file(file_path) != "audio"
                and user_role(self._authenticated_user()) != "admin"
                and not get_cloud_policy().get("read", True)
            ):
                self._send_text("Forbidden", 403)
                return
            self._stream_transcoded_mp4(file_path)
            return

        has_spa = (DIST_DIR / "index.html").is_file()

        if route in {"/admin-guide", "/admin-guide/"}:
            self.path = "/admin-guide.html"
            super().do_GET()
            return

        if not has_spa and route in HTML_CLEAN_ROUTES:
            self._send_text(
                "Frontend bundle not built. Run: npm --prefix frontend-react run build",
                status=503,
            )
            return

        if route in {"/", "/index.html"}:
            auth_user = self._authenticated_user()
            if auth_user:
                self._redirect("/admin" if user_role(auth_user) == "admin" else "/vault")
                return
            self.path = "/index.html"

        if route in {"/login", "/login/"}:
            if self._is_authenticated():
                self._redirect("/admin" if user_role(self._authenticated_user()) == "admin" else "/vault")
                return
            self.path = "/index.html"

        if route in {"/admin-login", "/admin-login/"}:
            auth_user = self._authenticated_user()
            if auth_user:
                self._redirect("/admin" if user_role(auth_user) == "admin" else "/vault")
                return
            self.path = "/index.html"

        if route in {"/admin", "/admin/"} or route.startswith("/admin/"):
            auth_user = self._authenticated_user()
            if not auth_user:
                self._redirect("/admin-login")
                return
            if user_role(auth_user) != "admin":
                self._redirect("/vault")
                return
            self.path = "/index.html"

        if route in {"/vault", "/vault/", "/drive", "/drive/"}:
            if not self._is_authenticated():
                self._redirect("/login")
                return
            self.path = "/index.html"

        if route in {"/music", "/music/"}:
            if not self._is_authenticated():
                self._redirect("/login")
                return
            self.path = "/index.html"

        super().do_GET()

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        route = parsed.path
        query = parse_qs(parsed.query)

        if route == PB_PROXY_PREFIX or route.startswith(f"{PB_PROXY_PREFIX}/"):
            self._handle_pb_proxy()
            return

        if not self._check_api_rate_limit(route):
            return

        if route == "/api/auth/login":
            client_ip = self._client_ip()
            ip_wait = AUTH_LIMITER.check_auth_ip(client_ip)
            if ip_wait > 0:
                self._send_json(
                    {"error": f"Too many authentication attempts. Try again in {ip_wait}s."},
                    status=429,
                    extra_headers={"Retry-After": str(ip_wait)},
                )
                return
            try:
                data = self._read_json_body()
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
                return
            user = str(data.get("username", "")).strip()
            pw = str(data.get("password", ""))
            if not user or not pw or len(pw) > 256:
                self._send_json({"error": "Invalid username or password"}, status=401)
                return
            target_wait = AUTH_LIMITER.check_login_target(client_ip, user)
            if target_wait > 0:
                self._send_json(
                    {"error": f"Too many failed attempts for this account. Try again in {target_wait}s."},
                    status=429,
                    extra_headers={"Retry-After": str(target_wait)},
                )
                return

            matched_user: str | None = None
            if hmac.compare_digest(user, MEDIA_USER) and hmac.compare_digest(pw, MEDIA_PASS):
                matched_user = MEDIA_USER
            else:
                matched_user = USER_DB.authenticate(user, pw)

            if matched_user:
                AUTH_LIMITER.clear_login_failures(client_ip, user)
                role = user_role(matched_user)
                token = make_session_token(matched_user)
                self._send_json(
                    {"ok": True, "user": matched_user, "role": role, "token": token},
                    extra_headers=self._auth_cookie_headers(token),
                )
            else:
                AUTH_LIMITER.record_login_failure(client_ip, user)
                self._send_json({"error": "Invalid username or password"}, status=401)
            return

        if route == "/api/auth/register":
            if not ALLOW_REGISTRATION:
                self._send_json({"error": "New account registration is disabled on this server"}, status=403)
                return
            client_ip = self._client_ip()
            ip_wait = AUTH_LIMITER.check_auth_ip(client_ip)
            reg_wait = AUTH_LIMITER.check_register_ip(client_ip) if ip_wait == 0 else ip_wait
            if reg_wait > 0:
                self._send_json(
                    {"error": f"Too many registration attempts. Try again in {reg_wait}s."},
                    status=429,
                    extra_headers={"Retry-After": str(reg_wait)},
                )
                return
            try:
                data = self._read_json_body()
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
                return
            user = str(data.get("username", "")).strip()
            pw = str(data.get("password", ""))
            confirm = data.get("confirm_password")
            if confirm is not None and pw != str(confirm):
                self._send_json({"error": "Passwords do not match"}, status=400)
                return
            try:
                created = USER_DB.register(user, pw, reserved_usernames={MEDIA_USER})
            except DuplicateUserError as exc:
                self._send_json({"error": str(exc)}, status=409)
                return
            except ValueError as exc:
                self._send_json({"error": str(exc)}, status=400)
                return

            token = make_session_token(created["username"])
            self._send_json(
                {"ok": True, "user": created["username"], "role": created["role"], "token": token},
                status=201,
                extra_headers=self._auth_cookie_headers(token),
            )
            return

        if route == "/api/admin/users/role":
            admin_user = self._require_admin_json()
            if not admin_user:
                return
            try:
                data = self._read_json_body()
                target_user = str(data.get("username", "")).strip()
                new_role = str(data.get("role", "")).strip().lower()
                if not target_user:
                    raise ValueError("username is required")
                if hmac.compare_digest(target_user.lower(), MEDIA_USER.lower()):
                    raise ValueError("Cannot change role of primary .env admin")
                if hmac.compare_digest(target_user.lower(), admin_user.lower()) and new_role != "admin":
                    raise ValueError("Cannot demote your own active admin session")
                updated = USER_DB.set_role(target_user, new_role)
                if not updated:
                    self._send_json({"error": "User not found"}, status=404)
                    return
                self._send_json({"ok": True, "username": target_user, "role": new_role})
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/admin/users/delete":
            admin_user = self._require_admin_json()
            if not admin_user:
                return
            try:
                data = self._read_json_body()
                target_user = str(data.get("username", "")).strip()
                if not target_user:
                    raise ValueError("username is required")
                if hmac.compare_digest(target_user.lower(), MEDIA_USER.lower()):
                    raise ValueError("Cannot delete primary .env admin")
                if hmac.compare_digest(target_user.lower(), admin_user.lower()):
                    raise ValueError("Cannot delete your own active session user")
                deleted = USER_DB.delete_user(target_user)
                if not deleted:
                    self._send_json({"error": "User not found"}, status=404)
                    return
                self._send_json({"ok": True, "username": target_user})
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/admin/publish":
            if not self._require_admin_json():
                return
            try:
                data = self._read_json_body()
                raw_url = str(data.get("backend_url") or "").strip()
                if not raw_url:
                    tunnel_file = BASE_DIR / ".tunnel_url"
                    if tunnel_file.is_file():
                        raw_url = tunnel_file.read_text(encoding="utf-8").strip()
                url = normalize_backend_url(raw_url)
                if not url:
                    raise ValueError(
                        "Enter a valid mobile server address, for example https://xxxx.trycloudflare.com"
                    )

                from supervisor import auto_push_config, update_repo_config_via_api, write_config_js

                gist_id = os.environ.get("DISCOVERY_GIST_ID", "").strip()
                gist_token = os.environ.get("GITHUB_GIST_TOKEN", "").strip()
                changed = write_config_js(url, gist_id=gist_id, config_path=PUBLIC_DIR / "config.js")

                gist_ok = False
                if gist_id and gist_token:
                    gist_ok, gist_msg = publish_discovery_url(url, gist_id=gist_id, token=gist_token)
                elif not gist_id:
                    gist_msg = "Set DISCOVERY_GIST_ID and GITHUB_GIST_TOKEN on the phone for Gist sync."
                else:
                    gist_msg = "Set GITHUB_GIST_TOKEN on the phone to enable Gist sync."

                repo_ok, repo_msg = update_repo_config_via_api(
                    url, gist_id=gist_id
                )
                pushed = False
                push_msg = "skipped (repository sync already succeeded)" if repo_ok else ""
                if not repo_ok:
                    pushed, push_detail = auto_push_config(
                        url, config_path=PUBLIC_DIR / "config.js"
                    )
                    push_msg = push_detail
                    if not pushed and push_detail not in {"unchanged", "disabled"}:
                        # Keep the phone's local copy usable even when remote sync fails.
                        write_config_js(url, gist_id=gist_id, config_path=PUBLIC_DIR / "config.js")

                request_origin = self.headers.get("Origin", "").strip().rstrip("/")
                origin_parts = urlparse(request_origin) if request_origin else None
                if not origin_parts or origin_parts.scheme not in {"http", "https"} or not origin_parts.netloc:
                    request_origin = FRONTEND_URL
                user_link = build_public_link(request_origin, backend_url=url, gist_id=gist_id if gist_ok else "")

                self._send_json(
                    {
                        "ok": True,
                        "backend_url": url,
                        "config": {
                            "path": "public/config.js",
                            "changed": changed,
                        },
                        "gist": {
                            "configured": bool(gist_id and gist_token),
                            "ok": gist_ok,
                            "id": gist_id,
                            "message": gist_msg,
                        },
                        "repo": {"ok": repo_ok, "detail": repo_msg},
                        "git": {"ok": pushed, "detail": push_msg},
                        "frontend_url": request_origin,
                        "user_link": user_link,
                        "automatic": bool(repo_ok or pushed),
                    }
                )
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            except Exception:
                logger.exception("Publish failed")
                self._send_json({"error": "Publish failed"}, status=500)
            return

        if route == "/api/admin/discovery":
            if not self._require_admin_json():
                return
            try:
                data = self._read_json_body()
                url = str(data.get("backend_url") or "").strip().rstrip("/")
                if not url:
                    tunnel_file = BASE_DIR / ".tunnel_url"
                    if tunnel_file.is_file():
                        url = tunnel_file.read_text(encoding="utf-8").strip()
                if not url:
                    raise ValueError("backend_url is required")
                ok, msg = publish_discovery_url(url)
                if not ok:
                    self._send_json({"error": msg}, status=400)
                    return
                self._send_json({"ok": True, "backend_url": msg})
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/admin/fs/mkdir":
            if not self._require_admin_json():
                return
            try:
                data = self._read_json_body()
                scope = str(data.get("scope") or "mobile")
                parent_rel = str(data.get("dir") or "")
                folder_name = sanitize_filename(str(data.get("name") or ""), allow_hidden=True)
                root = admin_root_for_scope(scope)
                parent_dir = safe_scoped_path(root, parent_rel)
                target = safe_scoped_path(root, f"{parent_rel}/{folder_name}" if parent_rel else folder_name)
                if not parent_dir.is_dir():
                    self._send_json({"error": "Parent directory not found"}, status=404)
                    return
                target.mkdir(exist_ok=True)
                self._send_json({"ok": True, "path": target.relative_to(root).as_posix()})
            except (ValueError, PermissionError, OSError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/admin/fs/write":
            if not self._require_admin_json():
                return
            try:
                data = self._read_json_body(max_bytes=2 * 1024 * 1024)
                scope = str(data.get("scope") or "mobile")
                rel_path = str(data.get("path") or "").strip()
                content = str(data.get("content") if data.get("content") is not None else "")
                if not rel_path:
                    raise ValueError("path is required")
                root = admin_root_for_scope(scope)
                target = safe_scoped_path(root, rel_path)
                if target == root or target.is_dir():
                    raise ValueError("Invalid target file path")
                sanitize_filename(target.name, allow_hidden=True)
                if not target.parent.is_dir():
                    self._send_json({"error": "Parent directory not found"}, status=404)
                    return
                tmp_dest = target.with_name(f".{target.name}.uploading.{secrets.token_hex(4)}")
                try:
                    tmp_dest.write_text(content, encoding="utf-8")
                    tmp_dest.replace(target)
                finally:
                    if tmp_dest.exists():
                        tmp_dest.unlink(missing_ok=True)
                sync_media_vector_after_write(target)
                self._send_json(
                    {
                        "ok": True,
                        "path": target.relative_to(root).as_posix(),
                        "size": target.stat().st_size,
                    }
                )
            except (ValueError, PermissionError, OSError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/admin/fs/rename":
            if not self._require_admin_json():
                return
            try:
                data = self._read_json_body()
                scope = str(data.get("scope") or "mobile")
                rel_path = str(data.get("path") or "").strip()
                new_name = sanitize_filename(str(data.get("new_name") or ""), allow_hidden=True)
                root = admin_root_for_scope(scope)
                src = safe_scoped_path(root, rel_path)
                if src == root:
                    raise ValueError("Cannot rename root directory")
                if not src.exists():
                    self._send_json({"error": "Item not found"}, status=404)
                    return
                dest = src.with_name(new_name)
                if safe_scoped_path(root, dest.relative_to(root).as_posix()) != dest:
                    raise PermissionError("Invalid target path")
                if dest.exists():
                    self._send_json({"error": "An item with that name already exists"}, status=409)
                    return
                was_dir = src.is_dir()
                src.rename(dest)
                sync_media_state_after_move(src, dest, was_dir)
                self._send_json({"ok": True, "path": dest.relative_to(root).as_posix()})
            except (ValueError, PermissionError, OSError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/admin/fs/move":
            admin_user = self._require_admin_json()
            if not admin_user:
                return
            try:
                data = self._read_json_body()
                scope = str(data.get("scope") or "mobile")
                raw_paths = data.get("paths")
                if not isinstance(raw_paths, list):
                    raw_paths = [data.get("path") or ""]
                dest_dir = str(data.get("dest_dir") or "")
                new_folder = str(data.get("new_folder") or "")
                root = admin_root_for_scope(scope)
                status, payload = _perform_move_items(
                    root,
                    raw_paths,
                    dest_dir,
                    new_folder,
                    allow_hidden=True,
                    block_hidden=False,
                    restrict_new_folder_existing=False,
                    auth_user=admin_user,
                )
                self._send_json(payload, status=status)
            except (ValueError, PermissionError, OSError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/admin/fs/delete":
            if not self._require_admin_json():
                return
            try:
                data = self._read_json_body()
                scope = str(data.get("scope") or "mobile")
                rel_path = str(data.get("path") or "").strip()
                root = admin_root_for_scope(scope)
                target = safe_scoped_path(root, rel_path)
                if target == root:
                    self._send_json({"error": "Cannot delete root directory"}, status=400)
                    return
                if not target.exists():
                    self._send_json({"error": "Not found"}, status=404)
                    return
                was_dir = target.is_dir()
                if was_dir:
                    shutil.rmtree(target)
                else:
                    target.unlink()
                sync_media_state_after_delete(target, was_dir)
                self._send_json({"ok": True})
            except (ValueError, PermissionError, OSError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/admin/fs/upload":
            if not self._require_admin_json():
                return
            self._handle_upload(
                admin_root_for_scope(query.get("scope", ["mobile"])[0]),
                query.get("dir", [""])[0],
                query.get("name", [""])[0],
                allow_hidden=True,
                restrict_existing=False,
                auth_user=self._authenticated_user(),
            )
            return

        if route == "/api/auth/logout":
            if self._is_authenticated() and not self._require_csrf_if_cookie():
                return
            active_token = self._extract_auth_token()
            if active_token:
                exp = parse_session_exp(active_token)
                if exp > 0:
                    USER_DB.revoke_token(token_digest(active_token), exp)
            self._send_json(
                {"ok": True},
                extra_headers=self._auth_cookie_headers(clear=True),
            )
            return

        if route == "/api/media/progress":
            if not self._require_auth_json():
                return
            auth_user = self._authenticated_user()
            try:
                data = self._read_json_body()
                rel = str(data.get("path") or "")
                source = safe_media_path(rel)
                if not source.is_file():
                    self._send_json({"error": "File not found"}, status=404)
                    return
                if user_role(auth_user) != "admin" and classify_file(source) == "audio":
                    self._send_json({"ok": True, "read_only": True})
                    return
                rel = source.relative_to(MEDIA_ROOT).as_posix()
                position = max(0.0, float(data.get("position") or 0))
                duration = max(0.0, float(data.get("duration") or 0))
                MEDIA_DB.set_progress(auth_user, rel, position, duration)
                self._send_json({"ok": True})
            except (ValueError, TypeError, PermissionError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/photos/favorite":
            if not self._require_auth_json():
                return
            auth_user = self._authenticated_user()
            is_admin = user_role(auth_user) == "admin"
            try:
                data = self._read_json_body()
                rel = str(data.get("path") or "")
                source = safe_media_path(rel)
                if not source.is_file():
                    self._send_json({"error": "File not found"}, status=404)
                    return
                if not is_admin:
                    if classify_file(source) == "audio":
                        self._send_json({"error": "Music library is read-only for standard users"}, status=403)
                        return
                    if not self._require_cloud_perm("update"):
                        return
                rel = source.relative_to(MEDIA_ROOT).as_posix()
                state = MEDIA_DB.toggle_favorite(auth_user, rel)
                self._send_json({"ok": True, "favorite": state})
            except (ValueError, PermissionError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/photos/albums":
            if not self._require_auth_json():
                return
            auth_user = self._authenticated_user()
            try:
                data = self._read_json_body()
                name = str(data.get("name") or "").strip()[:80]
                if not name:
                    raise ValueError("Album name is required")
                if any(a["name"].lower() == name.lower() for a in MEDIA_DB.album_list()):
                    self._send_json({"error": "An album with that name already exists"}, status=409)
                    return
                album = MEDIA_DB.album_create(name, auth_user)
                self._send_json({"ok": True, "album": album}, status=201)
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        album_action = re.fullmatch(r"/api/photos/albums/(\d+)/(update|delete|items)", route)
        if album_action:
            if not self._require_auth_json():
                return
            auth_user = self._authenticated_user()
            is_admin = user_role(auth_user) == "admin"
            album_id = int(album_action.group(1))
            action = album_action.group(2)
            album = MEDIA_DB.album_get(album_id)
            if not album:
                self._send_json({"error": "Album not found"}, status=404)
                return
            if not is_admin and album.get("created_by") != auth_user:
                self._send_json({"error": "You can only modify playlists you created"}, status=403)
                return
            try:
                data = self._read_json_body(max_bytes=512 * 1024)
                if action == "update":
                    name = str(data.get("name") or "").strip()[:80]
                    if not name:
                        raise ValueError("Album name is required")
                    MEDIA_DB.album_rename(album_id, name)
                    self._send_json({"ok": True})
                elif action == "delete":
                    MEDIA_DB.album_delete(album_id)
                    self._send_json({"ok": True})
                else:
                    raw_paths = data.get("paths")
                    if not isinstance(raw_paths, list):
                        raw_paths = []
                    paths: list[str] = []
                    for raw in raw_paths[:500]:
                        try:
                            source = safe_media_path(str(raw or ""))
                        except PermissionError:
                            continue
                        if not source.is_file():
                            continue
                        rel = source.relative_to(MEDIA_ROOT).as_posix()
                        if MEDIA_DB.get_asset(rel) is None:
                            MEDIA_INDEXER.index_file(source)
                        if MEDIA_DB.get_asset(rel) is not None:
                            paths.append(rel)
                    mode = str(data.get("action") or "add").lower()
                    if mode == "remove":
                        changed = MEDIA_DB.album_remove_items(album_id, paths)
                    else:
                        changed = MEDIA_DB.album_add_items(album_id, paths, auth_user)
                    self._send_json({"ok": True, "changed": changed})
            except (ValueError, PermissionError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/admin/policy":
            if not self._require_admin_json():
                return
            try:
                data = self._read_json_body()
                if not isinstance(data, dict):
                    raise ValueError("Invalid policy payload")
                updated = save_cloud_policy(data)
                self._send_json({"ok": True, "cloud_policy": updated})
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/admin/library/scan":
            if not self._require_admin_json():
                return
            started = MEDIA_INDEXER.request_scan()
            self._send_json({"ok": True, "started": started, "index": MEDIA_INDEXER.status()})
            return

        if route == "/api/admin/library/thumbs":
            if not self._require_admin_json():
                return
            removed = MEDIA_INDEXER.clear_thumbs()
            self._send_json({"ok": True, "removed": removed})
            return

        if route == "/api/media/mkdir":
            if not self._require_auth_json():
                return
            if not self._require_cloud_perm("write"):
                return
            auth_user = self._authenticated_user()
            try:
                data = self._read_json_body()
                parent_rel = str(data.get("dir", ""))
                folder_name = sanitize_filename(str(data.get("name", "")))
                parent_dir = safe_media_path(parent_rel)
                target = safe_media_path(f"{parent_rel}/{folder_name}" if parent_rel else folder_name)
                if not parent_dir.is_dir():
                    self._send_json({"error": "Parent directory not found"}, status=404)
                    return
                existed_before = target.exists()
                if target.is_file():
                    self._send_json({"error": "A file with that name already exists"}, status=409)
                    return
                target.mkdir(exist_ok=True)
                created_rel = target.relative_to(MEDIA_ROOT).as_posix()
                if not existed_before and auth_user:
                    USER_DB.record_folder(created_rel, auth_user)
                self._send_json({"ok": True, "path": created_rel})
            except (ValueError, PermissionError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/media/delete":
            if not self._require_auth_json():
                return
            if not self._require_cloud_perm("update"):
                return
            auth_user = self._authenticated_user()
            is_admin = user_role(auth_user) == "admin"
            try:
                data = self._read_json_body()
                rel = str(data.get("path", ""))
                target = safe_media_path(rel)
                if target == MEDIA_ROOT:
                    self._send_json({"error": "Cannot delete root directory"}, status=400)
                    return
                if not target.exists():
                    self._send_json({"error": "Not found"}, status=404)
                    return
                if not is_admin and target.is_file() and classify_file(target) == "audio":
                    self._send_json({"error": "Music library is read-only for standard users"}, status=403)
                    return
                clean_rel = target.relative_to(MEDIA_ROOT).as_posix()
                if target.is_dir():
                    if not is_admin and _folder_has_audio_items(target):
                        self._send_json(
                            {"error": "Music library is read-only for standard users"},
                            status=403,
                        )
                        return
                    shutil.rmtree(target)
                    USER_DB.delete_folder_tree(clean_rel)
                    VECTOR_DB.delete_prefix(f"file:{clean_rel}/")
                    MEDIA_DB.remove_prefix(clean_rel)
                else:
                    target.unlink()
                    USER_DB.delete_file_record(clean_rel)
                    VECTOR_DB.delete(f"file:{clean_rel}")
                    MEDIA_DB.remove_prefix(clean_rel)
                self._send_json({"ok": True})
            except (ValueError, PermissionError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/media/rename":
            if not self._require_auth_json():
                return
            if not self._require_cloud_perm("update"):
                return
            auth_user = self._authenticated_user()
            is_admin = user_role(auth_user) == "admin"
            try:
                data = self._read_json_body()
                rel_path = str(data.get("path") or "").strip()
                new_name = sanitize_filename(str(data.get("new_name") or ""), allow_hidden=False)
                src = safe_media_path(rel_path)
                if src == MEDIA_ROOT:
                    raise ValueError("Cannot rename root directory")
                if not src.exists():
                    self._send_json({"error": "Item not found"}, status=404)
                    return
                if not is_admin and src.is_file() and classify_file(src) == "audio":
                    self._send_json({"error": "Music library is read-only for standard users"}, status=403)
                    return
                was_dir = src.is_dir()
                if was_dir and not is_admin and _folder_has_audio_items(src):
                    self._send_json({"error": "Music library is read-only for standard users"}, status=403)
                    return
                dest = src.with_name(new_name)
                if safe_media_path(dest.relative_to(MEDIA_ROOT).as_posix()) != dest:
                    raise PermissionError("Invalid target path")
                if dest.exists():
                    self._send_json({"error": "An item with that name already exists"}, status=409)
                    return
                src.rename(dest)
                sync_media_state_after_move(src, dest, was_dir)
                self._send_json({"ok": True, "path": dest.relative_to(MEDIA_ROOT).as_posix()})
            except (ValueError, PermissionError, OSError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/media/move":
            if not self._require_auth_json():
                return
            if not self._require_cloud_perm("update"):
                return
            auth_user = self._authenticated_user()
            is_admin = user_role(auth_user) == "admin"
            try:
                data = self._read_json_body()
                raw_paths = data.get("paths")
                if not isinstance(raw_paths, list):
                    raw_paths = [data.get("path") or ""]
                if not is_admin:
                    for raw_item in raw_paths:
                        src = safe_media_path(str(raw_item or ""))
                        if not src.exists():
                            continue
                        if src.is_file() and classify_file(src) == "audio":
                            self._send_json(
                                {"error": "Music library is read-only for standard users"},
                                status=403,
                            )
                            return
                        if src.is_dir() and _folder_has_audio_items(src):
                            self._send_json(
                                {"error": "Music library is read-only for standard users"},
                                status=403,
                            )
                            return
                dest_dir = str(data.get("dest_dir") or "")
                new_folder = str(data.get("new_folder") or "")
                status, payload = _perform_move_items(
                    MEDIA_ROOT,
                    raw_paths,
                    dest_dir,
                    new_folder,
                    allow_hidden=False,
                    block_hidden=True,
                    restrict_new_folder_existing=False,
                    auth_user=auth_user,
                )
                self._send_json(payload, status=status)
            except (ValueError, PermissionError, OSError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/media/upload":
            if not self._require_auth_json():
                return
            if not self._require_cloud_perm("write"):
                return
            auth_user = self._authenticated_user()
            upload_name = query.get("name", [""])[0]
            if user_role(auth_user) != "admin" and classify_file(Path(upload_name)) == "audio":
                self._send_json(
                    {"error": "Music library is read-only for standard users"},
                    status=403,
                )
                return
            self._handle_upload(
                MEDIA_ROOT,
                query.get("dir", [""])[0],
                upload_name,
                allow_hidden=False,
                restrict_existing=False,
                auth_user=auth_user,
            )
            return

        if route == "/api/vectors/upsert":
            if not self._require_admin_json():
                return
            try:
                data = self._read_json_body(max_bytes=512 * 1024)
                content = data.get("content", "")
                if not content and "data" in data:
                    content = json.dumps(data["data"], ensure_ascii=False, indent=2)
                if not str(content).strip() and not str(data.get("title", "")).strip() and "vector" not in data:
                    raise ValueError("Provide content, title, data, or vector")
                item = VECTOR_DB.upsert(
                    doc_id=data.get("id"),
                    kind=str(data.get("kind") or "note"),
                    title=str(data.get("title") or ""),
                    content=str(content),
                    metadata=data.get("metadata") if isinstance(data.get("metadata"), dict) else {},
                    vector=data.get("vector"),
                )
                self._send_json({"ok": True, "item": item, "stats": VECTOR_DB.stats()}, status=201)
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/vectors/search":
            if not self._require_admin_json():
                return
            try:
                data = self._read_json_body()
                results = VECTOR_DB.search(
                    query=str(data.get("query") or ""),
                    vector=data.get("vector"),
                    kind=str(data.get("kind") or "all"),
                    limit=int(data.get("limit") or 20),
                    min_score=float(data.get("min_score") if data.get("min_score") is not None else 0.05),
                )
                self._send_json({"items": results, "stats": VECTOR_DB.stats()})
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/vectors/delete":
            if not self._require_admin_json():
                return
            try:
                data = self._read_json_body()
                doc_id = str(data.get("id") or "").strip()
                if not doc_id:
                    raise ValueError("id is required")
                deleted = VECTOR_DB.delete(doc_id)
                self._send_json({"ok": deleted, "stats": VECTOR_DB.stats()})
            except (ValueError, json.JSONDecodeError) as exc:
                self._send_json({"error": str(exc)}, status=400)
            return

        if route == "/api/vectors/reindex":
            if not self._require_admin_json():
                return
            summary = VECTOR_DB.sync_vault(MEDIA_ROOT, classify_file)
            self._send_json({"ok": True, **summary, "stats": VECTOR_DB.stats()})
            return

        self._send_json({"error": "Not found"}, status=404)

    def do_PUT(self) -> None:
        route = urlparse(self.path).path
        if route == PB_PROXY_PREFIX or route.startswith(f"{PB_PROXY_PREFIX}/"):
            self._handle_pb_proxy()
            return
        self._send_json({"error": "Method not allowed"}, status=405)

    def do_PATCH(self) -> None:
        route = urlparse(self.path).path
        if route == PB_PROXY_PREFIX or route.startswith(f"{PB_PROXY_PREFIX}/"):
            self._handle_pb_proxy()
            return
        self._send_json({"error": "Method not allowed"}, status=405)

    def do_DELETE(self) -> None:
        route = urlparse(self.path).path
        if route == PB_PROXY_PREFIX or route.startswith(f"{PB_PROXY_PREFIX}/"):
            self._handle_pb_proxy()
            return
        self._send_json({"error": "Method not allowed"}, status=405)


class SecureThreadingHTTPServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 64


def main() -> None:
    PUBLIC_DIR.mkdir(parents=True, exist_ok=True)
    if not DIST_DIR.is_dir() and not PUBLIC_DIR.is_dir():
        raise FileNotFoundError(f"Static directory missing: {DIST_DIR}")

    def _handle_sigterm(_signum, _frame):
        sys.exit(0)

    signal.signal(signal.SIGTERM, _handle_sigterm)

    MEDIA_ROOT.mkdir(parents=True, exist_ok=True)
    THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    MEDIA_INDEXER.request_scan()
    threading.Thread(
        target=VECTOR_DB.sync_vault,
        args=(MEDIA_ROOT, classify_file),
        daemon=True,
    ).start()
    server = None
    for attempt in range(4):
        try:
            server = SecureThreadingHTTPServer((HOST, PORT), MobileServerHandler)
            break
        except OSError as exc:
            if attempt < 3:
                time.sleep(1)
                continue
            print(
                f"[PocketNode] Cannot bind {HOST}:{PORT} ({exc}). "
                "Another instance may already be running — stop it with: pkill -f 'server.py|supervisor.py'",
                flush=True,
            )
            sys.exit(1)
    print(f"PocketNode ({APP_VERSION}) listening on http://{HOST}:{PORT}", flush=True)
    print(f"Static root: {DIST_DIR if DIST_DIR.is_dir() else PUBLIC_DIR}", flush=True)
    print(f"Media root:  {MEDIA_ROOT}", flush=True)
    print(f"Admin root:  {ADMIN_ROOT}", flush=True)
    vec_info = getattr(VECTOR_DB, "safe_url", None) or str(VECTOR_DB_PATH)
    auth_info = getattr(USER_DB, "safe_url", None) or str(AUTH_DB_PATH)
    print(f"Vector DB:   {getattr(VECTOR_DB, 'backend', 'sqlite')} ({vec_info})", flush=True)
    print(f"Auth DB:     {getattr(USER_DB, 'backend', 'sqlite')} ({auth_info})", flush=True)
    try:
        server.serve_forever()
    except (KeyboardInterrupt, SystemExit):
        print("\nShutting down PocketNode.", flush=True)
    finally:
        server.server_close()
        VECTOR_DB.close()
        USER_DB.close()
        MEDIA_DB.close()


if __name__ == "__main__":
    main()
