"""Migrate existing SQLite data (vectors.db and users.db) into PocketBase."""

from __future__ import annotations

import json
import os
from pathlib import Path
import sqlite3
import sys

from supervisor import load_dotenv
from user_db import PocketBaseUserDB
from vector_db import PocketBaseVectorDB, unpack_vector


def migrate(sqlite_path: Path, pb: PocketBaseVectorDB) -> int:
    """Copy documents from vectors.db into PocketBase."""
    if not sqlite_path.is_file():
        print(f"[Migrate] SQLite file not found: {sqlite_path}")
        return 0
    conn = sqlite3.connect(str(sqlite_path))
    conn.row_factory = sqlite3.Row
    try:
        rows = conn.execute(
            "SELECT id, kind, title, content, metadata_json, vector, dim, updated_at FROM documents"
        ).fetchall()
    finally:
        conn.close()

    migrated = 0
    for row in rows:
        vec = list(unpack_vector(row["vector"], int(row["dim"])))
        try:
            meta = json.loads(row["metadata_json"])
        except Exception:
            meta = {}
        pb.upsert(
            doc_id=str(row["id"]),
            kind=str(row["kind"]),
            title=str(row["title"]),
            content=str(row["content"]),
            metadata=meta if isinstance(meta, dict) else {},
            vector=vec,
        )
        migrated += 1
    return migrated


def migrate_users(sqlite_path: Path, pb_users: PocketBaseUserDB) -> dict[str, int]:
    """Copy users, vault_folders, vault_files, and active revoked_tokens into PocketBase."""
    counts = {"users": 0, "folders": 0, "files": 0, "revoked": 0}
    if not sqlite_path.is_file():
        print(f"[Migrate] SQLite auth file not found: {sqlite_path}")
        return counts

    conn = sqlite3.connect(str(sqlite_path))
    conn.row_factory = sqlite3.Row
    try:
        user_rows = conn.execute(
            "SELECT username, password_hash, role, token_version, created_at, last_login_at FROM users"
        ).fetchall()
        for row in user_rows:
            uname = str(row["username"]).strip()
            if not uname:
                continue
            existing = pb_users._find_user(uname, fields="id")
            payload = {
                "username": uname,
                "username_lower": uname.lower(),
                "password_hash": str(row["password_hash"]),
                "role": str(row["role"] if row["role"] in {"admin", "user"} else "user"),
                "token_version": int(row["token_version"] or 1),
                "created_at": int(row["created_at"] or 0),
                "last_login_at": int(row["last_login_at"] or 0),
            }
            if existing and existing.get("id"):
                pb_users.client.update_record(pb_users.USERS_COLLECTION, str(existing["id"]), payload)
            else:
                pb_users.client.create_record(pb_users.USERS_COLLECTION, payload)
            counts["users"] += 1

        for row in conn.execute("SELECT path, owner FROM vault_folders").fetchall():
            pb_users.record_folder(str(row["path"]), str(row["owner"]))
            counts["folders"] += 1

        for row in conn.execute("SELECT path, owner FROM vault_files").fetchall():
            pb_users.record_file(str(row["path"]), str(row["owner"]))
            counts["files"] += 1

        for row in conn.execute("SELECT token_hash, expires_at FROM revoked_tokens").fetchall():
            pb_users.revoke_token(str(row["token_hash"]), int(row["expires_at"]))
            counts["revoked"] += 1
    finally:
        conn.close()
    return counts


def main() -> None:
    base_dir = Path(__file__).resolve().parent
    load_dotenv(base_dir / ".env")

    vec_path = Path(os.environ.get("VECTOR_DB_PATH", str(base_dir / "vectors.db"))).expanduser().resolve()
    auth_path = Path(os.environ.get("AUTH_DB_PATH", str(base_dir / "users.db"))).expanduser().resolve()
    pb_url = os.environ.get("POCKETBASE_URL", "http://127.0.0.1:8090").strip()
    pb_email = os.environ.get("POCKETBASE_ADMIN_EMAIL", "").strip()
    pb_password = os.environ.get("POCKETBASE_ADMIN_PASSWORD", "")
    pb_collection = os.environ.get("POCKETBASE_COLLECTION", "documents").strip() or "documents"

    if not pb_url or not pb_email or not pb_password:
        print(
            "[Migrate] Set POCKETBASE_URL, POCKETBASE_ADMIN_EMAIL, and POCKETBASE_ADMIN_PASSWORD in .env first.",
            file=sys.stderr,
        )
        sys.exit(1)

    pb_vec = PocketBaseVectorDB(pb_url, pb_email, pb_password, collection=pb_collection)
    vec_count = migrate(vec_path, pb_vec)
    pb_users = PocketBaseUserDB(pb_url, pb_email, pb_password, client=pb_vec.client)
    user_counts = migrate_users(auth_path, pb_users)
    print(
        f"[Migrate] Migrated {vec_count} vector doc(s), {user_counts['users']} user(s), "
        f"{user_counts['folders']} folder(s), {user_counts['files']} file(s), "
        f"{user_counts['revoked']} revoked token(s) to PocketBase ({pb_vec.safe_url})."
    )


if __name__ == "__main__":
    main()
