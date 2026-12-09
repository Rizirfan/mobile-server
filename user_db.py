"""User credential, token revocation, and vault ownership store (PocketBase + SQLite fallback)."""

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

from pb_client import PocketBaseClient, escape_pb_filter, open_pocketbase_client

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


def _validate_registration_input(
    username: str,
    password: str,
    reserved_usernames: set[str] | None = None,
) -> str:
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
    return clean_user


class SQLiteUserDB:
    """Thread-safe SQLite-backed user credential store for PocketNode."""

    def __init__(self, db_path: Path) -> None:
        self.backend = "sqlite"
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
        clean_user = _validate_registration_input(username, password, reserved_usernames)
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

    def _record_owned(self, table: str, rel_path: str, owner: str) -> None:
        clean_path = rel_path.strip("/")
        clean_owner = owner.strip()
        if not clean_path or not clean_owner:
            return
        with self._lock:
            self._conn.execute(
                f"INSERT OR IGNORE INTO {table} (path, owner, created_at) VALUES (?, ?, ?)",
                (clean_path, clean_owner, int(time.time())),
            )
            self._conn.commit()

    def _is_owner(self, table: str, rel_path: str, username: str | None) -> bool:
        clean_path = rel_path.strip("/")
        clean_user = (username or "").strip()
        if not clean_path or not clean_user:
            return False
        with self._lock:
            row = self._conn.execute(
                f"SELECT 1 FROM {table} WHERE path = ? AND owner = ?",
                (clean_path, clean_user),
            ).fetchone()
            return row is not None

    def _owned_paths(self, table: str, username: str | None) -> set[str]:
        clean_user = (username or "").strip()
        if not clean_user:
            return set()
        with self._lock:
            rows = self._conn.execute(
                f"SELECT path FROM {table} WHERE owner = ?",
                (clean_user,),
            ).fetchall()
            return {str(row["path"]) for row in rows}

    def record_folder(self, rel_path: str, owner: str) -> None:
        self._record_owned("vault_folders", rel_path, owner)

    def is_folder_owner(self, rel_path: str, username: str | None) -> bool:
        return self._is_owner("vault_folders", rel_path, username)

    def owned_folders(self, username: str | None) -> set[str]:
        return self._owned_paths("vault_folders", username)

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
        self._record_owned("vault_files", rel_path, owner)

    def is_file_owner(self, rel_path: str, username: str | None) -> bool:
        return self._is_owner("vault_files", rel_path, username)

    def owned_files(self, username: str | None) -> set[str]:
        return self._owned_paths("vault_files", username)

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

    def move_file_record(self, old_rel: str, new_rel: str) -> None:
        clean_old = old_rel.strip("/")
        clean_new = new_rel.strip("/")
        if not clean_old or not clean_new or clean_old == clean_new:
            return
        with self._lock:
            row = self._conn.execute(
                "SELECT owner, created_at FROM vault_files WHERE path = ?",
                (clean_old,),
            ).fetchone()
            if row is not None:
                self._conn.execute("DELETE FROM vault_files WHERE path = ?", (clean_new,))
                self._conn.execute(
                    "UPDATE vault_files SET path = ? WHERE path = ?",
                    (clean_new, clean_old),
                )
            self._conn.commit()

    def move_folder_tree(self, old_rel: str, new_rel: str) -> None:
        clean_old = old_rel.strip("/")
        clean_new = new_rel.strip("/")
        if not clean_old or not clean_new or clean_old == clean_new:
            return
        old_prefix = f"{clean_old}/"
        new_prefix = f"{clean_new}/"
        with self._lock:
            folder_rows = self._conn.execute(
                "SELECT path FROM vault_folders WHERE path = ? OR path LIKE ?",
                (clean_old, f"{old_prefix}%"),
            ).fetchall()
            for row in folder_rows:
                cur_path = str(row["path"])
                next_path = clean_new if cur_path == clean_old else f"{new_prefix}{cur_path[len(old_prefix):]}"
                self._conn.execute("DELETE FROM vault_folders WHERE path = ?", (next_path,))
                self._conn.execute(
                    "UPDATE vault_folders SET path = ? WHERE path = ?",
                    (next_path, cur_path),
                )

            file_rows = self._conn.execute(
                "SELECT path FROM vault_files WHERE path LIKE ?",
                (f"{old_prefix}%",),
            ).fetchall()
            for row in file_rows:
                cur_path = str(row["path"])
                next_path = f"{new_prefix}{cur_path[len(old_prefix):]}"
                self._conn.execute("DELETE FROM vault_files WHERE path = ?", (next_path,))
                self._conn.execute(
                    "UPDATE vault_files SET path = ? WHERE path = ?",
                    (next_path, cur_path),
                )
            self._conn.commit()


UserDB = SQLiteUserDB


class PocketBaseUserDB:
    """PocketBase-backed user accounts, token revocation, and vault ownership store."""

    USERS_COLLECTION = "pn_users"
    REVOKED_COLLECTION = "revoked_tokens"
    FOLDERS_COLLECTION = "vault_folders"
    FILES_COLLECTION = "vault_files"

    def __init__(
        self,
        url: str,
        admin_email: str,
        admin_password: str,
        *,
        timeout: float = 10.0,
        client: PocketBaseClient | None = None,
    ) -> None:
        self.backend = "pocketbase"
        self.client = client or PocketBaseClient(url, admin_email, admin_password, timeout=timeout)
        self.safe_url = self.client.safe_url
        self._lock = threading.RLock()
        self._ensure_collections()

    def close(self) -> None:
        return None

    def _ensure_collections(self) -> None:
        self.client.ensure_collection(
            self.USERS_COLLECTION,
            [
                {"name": "username", "type": "text", "required": True},
                {"name": "username_lower", "type": "text", "required": True},
                {"name": "password_hash", "type": "text", "required": True, "max": 500},
                {"name": "role", "type": "text", "required": True},
                {"name": "token_version", "type": "number", "required": True},
                {"name": "created_at", "type": "number", "required": True},
                {"name": "last_login_at", "type": "number", "required": False},
            ],
            indexes=[
                f"CREATE UNIQUE INDEX idx_{self.USERS_COLLECTION}_lower ON {self.USERS_COLLECTION} (username_lower)",
            ],
        )
        self.client.ensure_collection(
            self.REVOKED_COLLECTION,
            [
                {"name": "token_hash", "type": "text", "required": True},
                {"name": "expires_at", "type": "number", "required": True},
            ],
            indexes=[
                f"CREATE UNIQUE INDEX idx_{self.REVOKED_COLLECTION}_hash ON {self.REVOKED_COLLECTION} (token_hash)",
            ],
        )
        for col in (self.FOLDERS_COLLECTION, self.FILES_COLLECTION):
            self.client.ensure_collection(
                col,
                [
                    {"name": "path", "type": "text", "required": True, "max": 1000},
                    {"name": "owner", "type": "text", "required": True},
                    {"name": "owner_lower", "type": "text", "required": True},
                    {"name": "created_at", "type": "number", "required": True},
                ],
                indexes=[
                    f"CREATE UNIQUE INDEX idx_{col}_path ON {col} (path)",
                    f"CREATE INDEX idx_{col}_owner ON {col} (owner_lower)",
                ],
            )

    def _find_user(self, username: str, fields: str = "id,username,role,token_version,password_hash") -> dict | None:
        clean = username.strip()
        if not clean:
            return None
        safe = escape_pb_filter(clean.lower())
        return self.client.find_first(self.USERS_COLLECTION, f"(username_lower='{safe}')", fields=fields)

    def register(self, username: str, password: str, reserved_usernames: set[str] | None = None) -> dict:
        clean_user = _validate_registration_input(username, password, reserved_usernames)
        pw_hash = hash_password(password)
        now = int(time.time())
        with self._lock:
            if self._find_user(clean_user, fields="id"):
                raise DuplicateUserError("Username already exists")
            status, data = self.client.create_record(
                self.USERS_COLLECTION,
                {
                    "username": clean_user,
                    "username_lower": clean_user.lower(),
                    "password_hash": pw_hash,
                    "role": "user",
                    "token_version": 1,
                    "created_at": now,
                    "last_login_at": now,
                },
            )
            if status == 400:
                raise DuplicateUserError("Username already exists")
            if status not in {200, 201}:
                raise RuntimeError(data.get("message") or f"PocketBase register failed (HTTP {status})")
        return {"username": clean_user, "role": "user", "created_at": now}

    def authenticate(self, username: str, password: str) -> str | None:
        clean_user = username.strip()
        if not clean_user or not password:
            return None
        rec = self._find_user(clean_user, fields="id,username,password_hash")
        if not rec or not verify_password(password, str(rec.get("password_hash") or "")):
            return None
        self.client.update_record(
            self.USERS_COLLECTION,
            str(rec["id"]),
            {"last_login_at": int(time.time())},
        )
        return str(rec["username"])

    def exists(self, username: str) -> bool:
        return self._find_user(username, fields="id") is not None

    def count(self) -> int:
        return self.client.count_records(self.USERS_COLLECTION)

    def get_role(self, username: str) -> str:
        rec = self._find_user(username, fields="id,role")
        if rec and rec.get("role") in {"admin", "user"}:
            return str(rec["role"])
        return "user"

    def list_users(self) -> list[dict]:
        rows = self.client.iter_records(
            self.USERS_COLLECTION,
            fields="id,username,role,created_at,last_login_at",
            sort="-created_at,username",
        )
        return [
            {
                "id": row.get("id"),
                "username": str(row.get("username") or ""),
                "role": row["role"] if row.get("role") in {"admin", "user"} else "user",
                "created_at": int(row.get("created_at") or 0),
                "last_login_at": int(row.get("last_login_at") or 0),
            }
            for row in rows
        ]

    def get_token_version(self, username: str) -> int:
        rec = self._find_user(username, fields="id,token_version")
        if not rec:
            return 0
        return int(rec.get("token_version") or 1)

    def revoke_token(self, token_hash: str, expires_at: int) -> None:
        if not token_hash:
            return
        now = int(time.time())
        with self._lock:
            expired = self.client.iter_records(
                self.REVOKED_COLLECTION,
                filter_expr=f"(expires_at < {now})",
                fields="id",
            )
            for rec in expired:
                self.client.delete_record(self.REVOKED_COLLECTION, str(rec["id"]))

            safe_hash = escape_pb_filter(token_hash)
            existing = self.client.find_first(self.REVOKED_COLLECTION, f"(token_hash='{safe_hash}')", fields="id")
            payload = {"token_hash": token_hash, "expires_at": int(expires_at)}
            if existing and existing.get("id"):
                self.client.update_record(self.REVOKED_COLLECTION, str(existing["id"]), payload)
            else:
                self.client.create_record(self.REVOKED_COLLECTION, payload)

    def is_token_revoked(self, token_hash: str) -> bool:
        if not token_hash:
            return True
        now = int(time.time())
        safe_hash = escape_pb_filter(token_hash)
        rec = self.client.find_first(
            self.REVOKED_COLLECTION,
            f"(token_hash='{safe_hash}')",
            fields="id,expires_at",
        )
        return rec is not None and int(rec.get("expires_at") or 0) >= now

    def set_role(self, username: str, role: str) -> bool:
        if role not in {"admin", "user"}:
            raise ValueError("Role must be 'admin' or 'user'")
        with self._lock:
            rec = self._find_user(username, fields="id,token_version")
            if not rec or not rec.get("id"):
                return False
            next_ver = int(rec.get("token_version") or 1) + 1
            status, _ = self.client.update_record(
                self.USERS_COLLECTION,
                str(rec["id"]),
                {"role": role, "token_version": next_ver},
            )
            return status in {200, 201}

    def delete_user(self, username: str) -> bool:
        clean_user = username.strip()
        if not clean_user:
            return False
        with self._lock:
            rec = self._find_user(clean_user, fields="id")
            if not rec or not rec.get("id"):
                return False
            if not self.client.delete_record(self.USERS_COLLECTION, str(rec["id"])):
                return False
            safe_owner = escape_pb_filter(clean_user.lower())
            for col in (self.FOLDERS_COLLECTION, self.FILES_COLLECTION):
                owned = self.client.iter_records(col, filter_expr=f"(owner_lower='{safe_owner}')", fields="id")
                for item in owned:
                    self.client.delete_record(col, str(item["id"]))
            return True

    def _record_owned(self, collection: str, rel_path: str, owner: str) -> None:
        clean_path = rel_path.strip("/")
        clean_owner = owner.strip()
        if not clean_path or not clean_owner:
            return
        safe_path = escape_pb_filter(clean_path)
        with self._lock:
            if self.client.find_first(collection, f"(path='{safe_path}')", fields="id"):
                return
            self.client.create_record(
                collection,
                {
                    "path": clean_path,
                    "owner": clean_owner,
                    "owner_lower": clean_owner.lower(),
                    "created_at": int(time.time()),
                },
            )

    def _is_owner(self, collection: str, rel_path: str, username: str | None) -> bool:
        clean_path = rel_path.strip("/")
        clean_user = (username or "").strip()
        if not clean_path or not clean_user:
            return False
        safe_path = escape_pb_filter(clean_path)
        safe_owner = escape_pb_filter(clean_user.lower())
        return (
            self.client.find_first(
                collection,
                f"(path='{safe_path}' && owner_lower='{safe_owner}')",
                fields="id",
            )
            is not None
        )

    def _owned_paths(self, collection: str, username: str | None) -> set[str]:
        clean_user = (username or "").strip()
        if not clean_user:
            return set()
        safe_owner = escape_pb_filter(clean_user.lower())
        rows = self.client.iter_records(
            collection,
            filter_expr=f"(owner_lower='{safe_owner}')",
            fields="id,path",
        )
        return {str(row["path"]) for row in rows if row.get("path")}

    def record_folder(self, rel_path: str, owner: str) -> None:
        self._record_owned(self.FOLDERS_COLLECTION, rel_path, owner)

    def is_folder_owner(self, rel_path: str, username: str | None) -> bool:
        return self._is_owner(self.FOLDERS_COLLECTION, rel_path, username)

    def owned_folders(self, username: str | None) -> set[str]:
        return self._owned_paths(self.FOLDERS_COLLECTION, username)

    def delete_folder_tree(self, rel_path: str) -> None:
        clean_path = rel_path.strip("/")
        if not clean_path:
            return
        safe_exact = escape_pb_filter(clean_path)
        safe_prefix = escape_pb_filter(f"{clean_path}/")
        prefix = f"{clean_path}/"
        with self._lock:
            folder_rows = self.client.iter_records(
                self.FOLDERS_COLLECTION,
                filter_expr=f"(path='{safe_exact}' || path~'{safe_prefix}')",
                fields="id,path",
            )
            for row in folder_rows:
                p = str(row.get("path") or "")
                if p == clean_path or p.startswith(prefix):
                    self.client.delete_record(self.FOLDERS_COLLECTION, str(row["id"]))

            file_rows = self.client.iter_records(
                self.FILES_COLLECTION,
                filter_expr=f"(path~'{safe_prefix}')",
                fields="id,path",
            )
            for row in file_rows:
                p = str(row.get("path") or "")
                if p.startswith(prefix):
                    self.client.delete_record(self.FILES_COLLECTION, str(row["id"]))

    def record_file(self, rel_path: str, owner: str) -> None:
        self._record_owned(self.FILES_COLLECTION, rel_path, owner)

    def is_file_owner(self, rel_path: str, username: str | None) -> bool:
        return self._is_owner(self.FILES_COLLECTION, rel_path, username)

    def owned_files(self, username: str | None) -> set[str]:
        return self._owned_paths(self.FILES_COLLECTION, username)

    def delete_file_record(self, rel_path: str) -> None:
        clean_path = rel_path.strip("/")
        if not clean_path:
            return
        safe_path = escape_pb_filter(clean_path)
        rec = self.client.find_first(self.FILES_COLLECTION, f"(path='{safe_path}')", fields="id")
        if rec and rec.get("id"):
            self.client.delete_record(self.FILES_COLLECTION, str(rec["id"]))

    def move_file_record(self, old_rel: str, new_rel: str) -> None:
        clean_old = old_rel.strip("/")
        clean_new = new_rel.strip("/")
        if not clean_old or not clean_new or clean_old == clean_new:
            return
        safe_old = escape_pb_filter(clean_old)
        safe_new = escape_pb_filter(clean_new)
        with self._lock:
            old_rec = self.client.find_first(self.FILES_COLLECTION, f"(path='{safe_old}')", fields="id")
            if not old_rec or not old_rec.get("id"):
                return
            dup_rec = self.client.find_first(self.FILES_COLLECTION, f"(path='{safe_new}')", fields="id")
            if dup_rec and dup_rec.get("id"):
                self.client.delete_record(self.FILES_COLLECTION, str(dup_rec["id"]))
            self.client.update_record(self.FILES_COLLECTION, str(old_rec["id"]), {"path": clean_new})

    def move_folder_tree(self, old_rel: str, new_rel: str) -> None:
        clean_old = old_rel.strip("/")
        clean_new = new_rel.strip("/")
        if not clean_old or not clean_new or clean_old == clean_new:
            return
        safe_exact = escape_pb_filter(clean_old)
        safe_prefix = escape_pb_filter(f"{clean_old}/")
        old_prefix = f"{clean_old}/"
        new_prefix = f"{clean_new}/"
        with self._lock:
            folder_rows = self.client.iter_records(
                self.FOLDERS_COLLECTION,
                filter_expr=f"(path='{safe_exact}' || path~'{safe_prefix}')",
                fields="id,path",
            )
            for row in folder_rows:
                cur_path = str(row.get("path") or "")
                if cur_path != clean_old and not cur_path.startswith(old_prefix):
                    continue
                next_path = clean_new if cur_path == clean_old else f"{new_prefix}{cur_path[len(old_prefix):]}"
                dup = self.client.find_first(
                    self.FOLDERS_COLLECTION,
                    f"(path='{escape_pb_filter(next_path)}')",
                    fields="id",
                )
                if dup and dup.get("id") and dup["id"] != row["id"]:
                    self.client.delete_record(self.FOLDERS_COLLECTION, str(dup["id"]))
                self.client.update_record(self.FOLDERS_COLLECTION, str(row["id"]), {"path": next_path})

            file_rows = self.client.iter_records(
                self.FILES_COLLECTION,
                filter_expr=f"(path~'{safe_prefix}')",
                fields="id,path",
            )
            for row in file_rows:
                cur_path = str(row.get("path") or "")
                if not cur_path.startswith(old_prefix):
                    continue
                next_path = f"{new_prefix}{cur_path[len(old_prefix):]}"
                dup = self.client.find_first(
                    self.FILES_COLLECTION,
                    f"(path='{escape_pb_filter(next_path)}')",
                    fields="id",
                )
                if dup and dup.get("id") and dup["id"] != row["id"]:
                    self.client.delete_record(self.FILES_COLLECTION, str(dup["id"]))
                self.client.update_record(self.FILES_COLLECTION, str(row["id"]), {"path": next_path})


def create_user_db(
    db_path: Path,
    *,
    pb_url: str = "",
    pb_email: str = "",
    pb_password: str = "",
    fallback_sqlite: bool = True,
    connect_retries: int = 4,
    retry_delay: float = 0.5,
) -> SQLiteUserDB | PocketBaseUserDB:
    """Create PocketBaseUserDB when configured, with optional SQLite fallback."""
    clean_url = pb_url.strip()
    if clean_url:
        try:
            client = open_pocketbase_client(
                clean_url,
                pb_email,
                pb_password,
                connect_retries=connect_retries,
                retry_delay=retry_delay,
            )
            return PocketBaseUserDB(clean_url, pb_email, pb_password, client=client)
        except Exception as exc:
            if not fallback_sqlite:
                raise
            print(
                f"[UserDB] PocketBase unavailable ({exc}); falling back to SQLite ({db_path})",
                flush=True,
            )
    return SQLiteUserDB(db_path)
