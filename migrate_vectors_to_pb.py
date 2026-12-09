"""Migrate existing vectors from SQLite (vectors.db) into PocketBase."""

from __future__ import annotations

import json
import os
from pathlib import Path
import sqlite3
import sys

from supervisor import load_dotenv
from vector_db import PocketBaseVectorDB, unpack_vector


def migrate(sqlite_path: Path, pb: PocketBaseVectorDB) -> int:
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


def main() -> None:
    base_dir = Path(__file__).resolve().parent
    load_dotenv(base_dir / ".env")

    sqlite_path = Path(os.environ.get("VECTOR_DB_PATH", str(base_dir / "vectors.db"))).expanduser().resolve()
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

    pb = PocketBaseVectorDB(pb_url, pb_email, pb_password, collection=pb_collection)
    count = migrate(sqlite_path, pb)
    print(f"[Migrate] Migrated {count} vector document(s) to PocketBase ({pb.safe_url}/{pb_collection}).")


if __name__ == "__main__":
    main()
