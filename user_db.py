"""Thread-safe SQLite user store with PBKDF2-HMAC-SHA256 password hashing."""

from __future__ import annotations

import hashlib
import hmac
import os
from pathlib import Path
import re
import secrets
import sqlite3
import threading
import time

USERNAME_RE = re.compile(r"^[a-zA-Z0-9._-]{3,32}$")
PBKDF2_ITERATIONS = 200_000


class DuplicateUserError(ValueError):
    """Raised when attempting to register a username that already exists."""


def hash_password(password: str) -> str:
    salt_hex = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(salt_hex),
        PBKDF2_ITERATIONS,
    )
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt_hex}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iters_s, salt_hex, expected_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iters = int(iters_s)
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            bytes.fromhex(salt_hex),
            iters,
        )
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


class UserDB:
    """SQLite-backed user credential store for PocketNode."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = Path(db_path).expanduser().resolve()
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL;")
            self._conn.execute("PRAGMA synchronous=NORMAL;")
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'user',
                    created_at INTEGER NOT NULL,
                    last_login_at INTEGER
                )
                """
            )
            cols = {
                row["name"]
                for row in self._conn.execute("PRAGMA table_info(users)").fetchall()
            }
            if "role" not in cols:
                self._conn.execute("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'")
            if "token_version" not in cols:
                self._conn.execute("ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1")
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS revoked_tokens (
                    token_hash TEXT PRIMARY KEY,
                    expires_at INTEGER NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS vault_folders (
                    path TEXT PRIMARY KEY,
                    owner TEXT NOT NULL COLLATE NOCASE,
                    created_at INTEGER NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS vault_files (
                    path TEXT PRIMARY KEY,
                    owner TEXT NOT NULL COLLATE NOCASE,
                    created_at INTEGER NOT NULL
                )
                """
            )
            self._conn.commit()
        if os.name == "posix" and self.db_path.exists():
            try:
                os.chmod(self.db_path, 0o600)
            except OSError:
                pass

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def register(self, username: str, password: str, reserved_usernames: set[str] | None = None) -> dict:
        clean_user = username.strip()
        if not USERNAME_RE.match(clean_user):
            raise ValueError("Username must be 3–32 characters (letters, digits, ., _, -)")
        if not password.strip() or len(password) < 8:
            raise ValueError("Password must be at least 8 non-space characters")
        if len(password) > 256:
            raise ValueError("Password is too long")

        reserved = {u.lower() for u in (reserved_usernames or set()) if u}
        if clean_user.lower() in reserved:
            raise DuplicateUserError("Username already exists")

        pw_hash = hash_password(password)
        now = int(time.time())
        try:
            with self._lock:
                self._conn.execute(
                    """
                    INSERT INTO users (username, password_hash, role, created_at, last_login_at)
                    VALUES (?, ?, 'user', ?, ?)
                    """,
                    (clean_user, pw_hash, now, now),
                )
                self._conn.commit()
        except sqlite3.IntegrityError as exc:
            raise DuplicateUserError("Username already exists") from exc

        return {"username": clean_user, "role": "user", "created_at": now}

    def authenticate(self, username: str, password: str) -> str | None:
        clean_user = username.strip()
        if not clean_user or not password:
            return None
        with self._lock:
            row = self._conn.execute(
                "SELECT id, username, password_hash FROM users WHERE username = ?",
                (clean_user,),
            ).fetchone()
            if not row:
                return None
            if not verify_password(password, row["password_hash"]):
                return None
            self._conn.execute(
                "UPDATE users SET last_login_at = ? WHERE id = ?",
                (int(time.time()), row["id"]),
            )
            self._conn.commit()
            return str(row["username"])

    def exists(self, username: str) -> bool:
        clean_user = username.strip()
        if not clean_user:
            return False
        with self._lock:
            row = self._conn.execute(
                "SELECT 1 FROM users WHERE username = ?",
                (clean_user,),
            ).fetchone()
            return row is not None

    def count(self) -> int:
        with self._lock:
            return int(self._conn.execute("SELECT COUNT(*) FROM users").fetchone()[0])

    def get_role(self, username: str) -> str:
        clean_user = username.strip()
        if not clean_user:
            return "user"
        with self._lock:
            row = self._conn.execute(
                "SELECT role FROM users WHERE username = ?",
                (clean_user,),
            ).fetchone()
            if row and row["role"] in {"admin", "user"}:
                return str(row["role"])
            return "user"

    def list_users(self) -> list[dict]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT id, username, role, created_at, last_login_at
                FROM users
                ORDER BY created_at DESC, username ASC
                """
            ).fetchall()
        return [
            {
                "id": row["id"],
                "username": row["username"],
                "role": row["role"] if row["role"] in {"admin", "user"} else "user",
                "created_at": row["created_at"],
                "last_login_at": row["last_login_at"],
            }
            for row in rows
        ]

    def get_token_version(self, username: str) -> int:
        clean_user = username.strip()
        if not clean_user:
            return 0
        with self._lock:
            row = self._conn.execute(
                "SELECT token_version FROM users WHERE username = ?",
                (clean_user,),
            ).fetchone()
            if not row:
                return 0
            return int(row["token_version"] or 1)

    def revoke_token(self, token_hash: str, expires_at: int) -> None:
        if not token_hash:
            return
        now = int(time.time())
        with self._lock:
            self._conn.execute("DELETE FROM revoked_tokens WHERE expires_at < ?", (now,))
            self._conn.execute(
                "INSERT OR REPLACE INTO revoked_tokens (token_hash, expires_at) VALUES (?, ?)",
                (token_hash, int(expires_at)),
            )
            self._conn.commit()

    def is_token_revoked(self, token_hash: str) -> bool:
        if not token_hash:
            return True
        now = int(time.time())
        with self._lock:
            row = self._conn.execute(
                "SELECT expires_at FROM revoked_tokens WHERE token_hash = ?",
                (token_hash,),
            ).fetchone()
            return row is not None and int(row["expires_at"]) >= now

    def set_role(self, username: str, role: str) -> bool:
        if role not in {"admin", "user"}:
            raise ValueError("Role must be 'admin' or 'user'")
        clean_user = username.strip()
        if not clean_user:
            return False
        with self._lock:
            cur = self._conn.execute(
                "UPDATE users SET role = ?, token_version = token_version + 1 WHERE username = ?",
                (role, clean_user),
            )
            self._conn.commit()
            return cur.rowcount > 0

    def delete_user(self, username: str) -> bool:
        clean_user = username.strip()
        if not clean_user:
            return False
        with self._lock:
            cur = self._conn.execute(
                "DELETE FROM users WHERE username = ?",
                (clean_user,),
            )
            if cur.rowcount > 0:
                self._conn.execute("DELETE FROM vault_folders WHERE owner = ?", (clean_user,))
                self._conn.execute("DELETE FROM vault_files WHERE owner = ?", (clean_user,))
            self._conn.commit()
            return cur.rowcount > 0

    def record_folder(self, rel_path: str, owner: str) -> None:
        clean_path = rel_path.strip("/")
        clean_owner = owner.strip()
        if not clean_path or not clean_owner:
            return
        with self._lock:
            self._conn.execute(
                """
                INSERT OR IGNORE INTO vault_folders (path, owner, created_at)
                VALUES (?, ?, ?)
                """,
                (clean_path, clean_owner, int(time.time())),
            )
            self._conn.commit()

    def is_folder_owner(self, rel_path: str, username: str | None) -> bool:
        clean_path = rel_path.strip("/")
        clean_user = (username or "").strip()
        if not clean_path or not clean_user:
            return False
        with self._lock:
            row = self._conn.execute(
                "SELECT 1 FROM vault_folders WHERE path = ? AND owner = ?",
                (clean_path, clean_user),
            ).fetchone()
            return row is not None

    def owned_folders(self, username: str | None) -> set[str]:
        clean_user = (username or "").strip()
        if not clean_user:
            return set()
        with self._lock:
            rows = self._conn.execute(
                "SELECT path FROM vault_folders WHERE owner = ?",
                (clean_user,),
            ).fetchall()
            return {str(row["path"]) for row in rows}

    def delete_folder_tree(self, rel_path: str) -> None:
        clean_path = rel_path.strip("/")
        if not clean_path:
            return
        with self._lock:
            self._conn.execute(
                "DELETE FROM vault_folders WHERE path = ? OR path LIKE ?",
                (clean_path, f"{clean_path}/%"),
            )
            self._conn.execute(
                "DELETE FROM vault_files WHERE path LIKE ?",
                (f"{clean_path}/%",),
            )
            self._conn.commit()

    def record_file(self, rel_path: str, owner: str) -> None:
        clean_path = rel_path.strip("/")
        clean_owner = owner.strip()
        if not clean_path or not clean_owner:
            return
        with self._lock:
            self._conn.execute(
                """
                INSERT OR IGNORE INTO vault_files (path, owner, created_at)
                VALUES (?, ?, ?)
                """,
                (clean_path, clean_owner, int(time.time())),
            )
            self._conn.commit()

    def is_file_owner(self, rel_path: str, username: str | None) -> bool:
        clean_path = rel_path.strip("/")
        clean_user = (username or "").strip()
        if not clean_path or not clean_user:
            return False
        with self._lock:
            row = self._conn.execute(
                "SELECT 1 FROM vault_files WHERE path = ? AND owner = ?",
                (clean_path, clean_user),
            ).fetchone()
            return row is not None

    def owned_files(self, username: str | None) -> set[str]:
        clean_user = (username or "").strip()
        if not clean_user:
            return set()
        with self._lock:
            rows = self._conn.execute(
                "SELECT path FROM vault_files WHERE owner = ?",
                (clean_user,),
            ).fetchall()
            return {str(row["path"]) for row in rows}

    def delete_file_record(self, rel_path: str) -> None:
        clean_path = rel_path.strip("/")
        if not clean_path:
            return
        with self._lock:
            self._conn.execute(
                "DELETE FROM vault_files WHERE path = ?",
                (clean_path,),
            )
            self._conn.commit()
