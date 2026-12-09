"""Vector database backends for PocketNode (PocketBase HTTP API + SQLite fallback)."""

from __future__ import annotations

import hashlib
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import struct
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

VECTOR_DIM = 256
TEXT_PREVIEW_EXTS = {
    ".txt", ".md", ".markdown", ".json", ".csv", ".tsv", ".log",
    ".py", ".js", ".ts", ".jsx", ".tsx", ".css", ".html", ".htm",
    ".xml", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".sh", ".srt", ".vtt",
}
MAX_TEXT_EXTRACT_BYTES = 64 * 1024

_CAMEL_RE = re.compile(r"([a-z0-9])([A-Z])")
_TOKEN_RE = re.compile(r"[a-z0-9]+")


def _tokenize(text: str) -> list[str]:
    expanded = _CAMEL_RE.sub(r"\1 \2", text)
    return _TOKEN_RE.findall(expanded.lower())


def _hash_feature(feature: str, dim: int = VECTOR_DIM) -> tuple[int, float]:
    digest = hashlib.blake2b(feature.encode("utf-8"), digest_size=8).digest()
    val = int.from_bytes(digest, "little", signed=False)
    idx = val % dim
    sign = 1.0 if ((val >> 32) & 1) == 0 else -1.0
    return idx, sign


def embed_text(text: str, dim: int = VECTOR_DIM) -> list[float]:
    """Build a normalized dense vector using word, bigram, and character n-gram hashing."""
    vec = [0.0] * dim
    tokens = _tokenize(text)
    if not tokens:
        return vec

    for i, tok in enumerate(tokens):
        idx, sign = _hash_feature(f"w:{tok}", dim)
        vec[idx] += 2.2 * sign

        if i + 1 < len(tokens):
            b_idx, b_sign = _hash_feature(f"b:{tok}_{tokens[i + 1]}", dim)
            vec[b_idx] += 1.4 * b_sign

        if len(tok) >= 3:
            padded = f"^{tok}$"
            for n in (3, 4):
                if len(padded) >= n:
                    for j in range(len(padded) - n + 1):
                        g_idx, g_sign = _hash_feature(f"c{n}:{padded[j:j + n]}", dim)
                        vec[g_idx] += 0.65 * g_sign

    return normalize_vector(vec)


def normalize_vector(vec: list[float]) -> list[float]:
    norm = math.sqrt(sum(x * x for x in vec))
    if norm <= 1e-12:
        return [0.0] * len(vec)
    return [x / norm for x in vec]


def pack_vector(vec: list[float]) -> bytes:
    return struct.pack(f"<{len(vec)}f", *vec)


def unpack_vector(blob: bytes, dim: int) -> tuple[float, ...]:
    return struct.unpack(f"<{dim}f", blob)


def cosine_similarity(a: list[float] | tuple[float, ...], b: list[float] | tuple[float, ...]) -> float:
    if len(a) != len(b):
        return 0.0
    return sum(x * y for x, y in zip(a, b))


def _extract_file_text(path: Path) -> str:
    if path.suffix.lower() not in TEXT_PREVIEW_EXTS:
        return ""
    try:
        with path.open("rb") as fh:
            raw = fh.read(MAX_TEXT_EXTRACT_BYTES)
        return raw.decode("utf-8", errors="ignore").strip()
    except OSError:
        return ""


def _sanitize_pb_url(raw_url: str) -> str:
    parsed = urllib.parse.urlsplit(raw_url.strip().rstrip("/"))
    netloc = parsed.hostname or ""
    if parsed.port:
        netloc = f"{netloc}:{parsed.port}"
    return urllib.parse.urlunsplit((parsed.scheme, netloc, parsed.path, "", ""))


def _escape_pb_filter(value: str) -> str:
    return value.replace("\\", "\\\\").replace("'", "\\'")


class BaseVectorDB:
    """Shared embedding, query preparation, and vault synchronization logic."""

    @staticmethod
    def _prepare_document(
        *,
        doc_id: str | None = None,
        kind: str = "note",
        title: str = "",
        content: str = "",
        metadata: dict | None = None,
        vector: list[float] | None = None,
    ) -> tuple[str, str, str, str, dict, list[float], int, int]:
        clean_id = (doc_id or "").strip() or f"{kind}:{uuid.uuid4().hex[:12]}"
        clean_kind = (kind or "note").strip().lower() or "note"
        clean_title = (title or clean_id).strip()
        clean_content = str(content or "").strip()
        meta_obj = metadata if isinstance(metadata, dict) else {}

        if vector is not None:
            if not isinstance(vector, list) or not vector:
                raise ValueError("vector must be a non-empty list of numbers")
            norm_vec = normalize_vector([float(x) for x in vector])
        else:
            meta_text = json.dumps(meta_obj, ensure_ascii=False) if meta_obj else ""
            combined = "\n".join(part for part in (clean_title, clean_content, meta_text) if part)
            norm_vec = embed_text(combined, VECTOR_DIM)

        return (
            clean_id,
            clean_kind,
            clean_title,
            clean_content,
            meta_obj,
            norm_vec,
            len(norm_vec),
            int(time.time()),
        )

    @staticmethod
    def _prepare_query_vector(query: str, vector: list[float] | None) -> list[float] | None:
        if vector is not None:
            if not isinstance(vector, list) or not vector:
                raise ValueError("vector must be a non-empty list of numbers")
            return normalize_vector([float(x) for x in vector])
        q_text = query.strip()
        if not q_text:
            return None
        return embed_text(q_text, VECTOR_DIM)

    @staticmethod
    def _score_candidate(
        *,
        q_vec: list[float],
        q_lower: str,
        doc_vec: list[float] | tuple[float, ...],
        title: str,
        content: str,
        min_score: float,
    ) -> float | None:
        sim = cosine_similarity(q_vec, doc_vec)
        if q_lower and (q_lower in title.lower() or q_lower in content.lower()):
            sim = min(1.0, sim + 0.18)
        if sim < min_score:
            return None
        return sim

    def _get_existing_file_meta(self, doc_id: str) -> dict | None:
        raise NotImplementedError

    def _list_file_doc_ids(self) -> list[str]:
        raise NotImplementedError

    def upsert(
        self,
        *,
        doc_id: str | None = None,
        kind: str = "note",
        title: str = "",
        content: str = "",
        metadata: dict | None = None,
        vector: list[float] | None = None,
    ) -> dict:
        raise NotImplementedError

    def delete(self, doc_id: str) -> bool:
        raise NotImplementedError

    def index_file(self, media_root: Path, file_path: Path, file_kind: str) -> bool:
        """Index or update a single vault file if missing or modified."""
        if not file_path.is_file():
            return False
        try:
            rel = file_path.relative_to(media_root).as_posix()
            stat = file_path.stat()
        except (ValueError, OSError):
            return False

        doc_id = f"file:{rel}"
        old_meta = self._get_existing_file_meta(doc_id)
        if old_meta and old_meta.get("size") == stat.st_size and old_meta.get("modified") == int(stat.st_mtime):
            return False

        folder = file_path.parent.relative_to(media_root).as_posix()
        if folder == ".":
            folder = ""
        extracted = _extract_file_text(file_path)
        content_parts = [
            f"filename: {file_path.name}",
            f"path: {rel}",
            f"type: {file_kind}",
            f"extension: {file_path.suffix.lower() or 'none'}",
        ]
        if folder:
            content_parts.append(f"folder: {folder}")
        if extracted:
            content_parts.append(extracted)

        self.upsert(
            doc_id=doc_id,
            kind="file",
            title=file_path.name,
            content="\n".join(content_parts),
            metadata={
                "path": rel,
                "folder": folder,
                "file_kind": file_kind,
                "ext": file_path.suffix.lower(),
                "size": stat.st_size,
                "modified": int(stat.st_mtime),
            },
        )
        return True

    def sync_vault(self, media_root: Path, classify_fn) -> dict:
        """Walk MEDIA_ROOT, index new/changed files, and prune deleted file vectors."""
        seen_ids: set[str] = set()
        indexed = 0
        scanned = 0

        if media_root.is_dir():
            for entry in media_root.rglob("*"):
                try:
                    rel_parts = entry.relative_to(media_root).parts
                except ValueError:
                    continue
                if any(part.startswith(".") for part in rel_parts):
                    continue
                if not entry.is_file():
                    continue
                scanned += 1
                rel = entry.relative_to(media_root).as_posix()
                seen_ids.add(f"file:{rel}")
                try:
                    if self.index_file(media_root, entry, classify_fn(entry)):
                        indexed += 1
                except Exception as exc:
                    print(f"[VectorDB] Skipped indexing {rel}: {exc}", flush=True)

        removed = 0
        for stale_id in self._list_file_doc_ids():
            if stale_id not in seen_ids and self.delete(stale_id):
                removed += 1

        return {"scanned": scanned, "indexed": indexed, "removed": removed}


class SQLiteVectorDB(BaseVectorDB):
    """Thread-safe SQLite-backed vector database for media indexing and custom records."""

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
                CREATE TABLE IF NOT EXISTS documents (
                    id TEXT PRIMARY KEY,
                    kind TEXT NOT NULL,
                    title TEXT NOT NULL,
                    content TEXT NOT NULL,
                    metadata_json TEXT NOT NULL,
                    vector BLOB NOT NULL,
                    dim INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL
                )
                """
            )
            self._conn.execute("CREATE INDEX IF NOT EXISTS idx_documents_kind ON documents(kind)")
            self._conn.execute("CREATE INDEX IF NOT EXISTS idx_documents_updated ON documents(updated_at DESC)")
            self._conn.commit()
        if os.name == "posix" and self.db_path.exists():
            try:
                os.chmod(self.db_path, 0o600)
            except OSError:
                pass

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def upsert(
        self,
        *,
        doc_id: str | None = None,
        kind: str = "note",
        title: str = "",
        content: str = "",
        metadata: dict | None = None,
        vector: list[float] | None = None,
    ) -> dict:
        clean_id, clean_kind, clean_title, clean_content, meta_obj, norm_vec, dim, now = self._prepare_document(
            doc_id=doc_id,
            kind=kind,
            title=title,
            content=content,
            metadata=metadata,
            vector=vector,
        )
        blob = pack_vector(norm_vec)
        meta_json = json.dumps(meta_obj, ensure_ascii=False)

        with self._lock:
            self._conn.execute(
                """
                INSERT INTO documents (id, kind, title, content, metadata_json, vector, dim, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    kind = excluded.kind,
                    title = excluded.title,
                    content = excluded.content,
                    metadata_json = excluded.metadata_json,
                    vector = excluded.vector,
                    dim = excluded.dim,
                    updated_at = excluded.updated_at
                """,
                (clean_id, clean_kind, clean_title, clean_content, meta_json, blob, dim, now),
            )
            self._conn.commit()

        return {
            "id": clean_id,
            "kind": clean_kind,
            "title": clean_title,
            "content": clean_content[:400],
            "metadata": meta_obj,
            "dim": dim,
            "updated_at": now,
        }

    def delete(self, doc_id: str) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
            self._conn.commit()
            return cur.rowcount > 0

    def delete_prefix(self, id_prefix: str) -> int:
        with self._lock:
            cur = self._conn.execute("DELETE FROM documents WHERE id LIKE ?", (f"{id_prefix}%",))
            self._conn.commit()
            return cur.rowcount

    def list_docs(self, kind: str = "all", limit: int = 50) -> list[dict]:
        lim = max(1, min(500, int(limit)))
        with self._lock:
            if kind and kind != "all":
                rows = self._conn.execute(
                    """
                    SELECT id, kind, title, content, metadata_json, dim, updated_at
                    FROM documents
                    WHERE kind = ?
                    ORDER BY updated_at DESC, title ASC
                    LIMIT ?
                    """,
                    (kind, lim),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    """
                    SELECT id, kind, title, content, metadata_json, dim, updated_at
                    FROM documents
                    ORDER BY updated_at DESC, title ASC
                    LIMIT ?
                    """,
                    (lim,),
                ).fetchall()

        return [self._row_to_dict(row) for row in rows]

    def search(
        self,
        *,
        query: str = "",
        vector: list[float] | None = None,
        kind: str = "all",
        limit: int = 20,
        min_score: float = 0.05,
    ) -> list[dict]:
        lim = max(1, min(200, int(limit)))
        q_vec = self._prepare_query_vector(query, vector)
        if q_vec is None:
            return []

        q_dim = len(q_vec)
        q_lower = query.strip().lower()

        with self._lock:
            if kind and kind != "all":
                rows = self._conn.execute(
                    "SELECT id, kind, title, content, metadata_json, vector, dim, updated_at FROM documents WHERE kind = ?",
                    (kind,),
                ).fetchall()
            else:
                rows = self._conn.execute(
                    "SELECT id, kind, title, content, metadata_json, vector, dim, updated_at FROM documents"
                ).fetchall()

        scored: list[tuple[float, dict]] = []
        for row in rows:
            if row["dim"] != q_dim:
                continue
            doc_vec = unpack_vector(row["vector"], q_dim)
            sim = self._score_candidate(
                q_vec=q_vec,
                q_lower=q_lower,
                doc_vec=doc_vec,
                title=row["title"],
                content=row["content"],
                min_score=min_score,
            )
            if sim is None:
                continue
            item = self._row_to_dict(row)
            item["score"] = round(sim, 4)
            scored.append((sim, item))

        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [item for _, item in scored[:lim]]

    def stats(self) -> dict:
        with self._lock:
            total = self._conn.execute("SELECT COUNT(*) FROM documents").fetchone()[0]
            rows = self._conn.execute("SELECT kind, COUNT(*) AS cnt FROM documents GROUP BY kind").fetchall()
            by_kind = {r["kind"]: r["cnt"] for r in rows}
        db_size = self.db_path.stat().st_size if self.db_path.exists() else 0
        return {
            "backend": self.backend,
            "total": total,
            "by_kind": by_kind,
            "files": by_kind.get("file", 0),
            "notes": sum(cnt for k, cnt in by_kind.items() if k != "file"),
            "dim": VECTOR_DIM,
            "db_size_bytes": db_size,
            "db_path": str(self.db_path),
        }

    def _get_existing_file_meta(self, doc_id: str) -> dict | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT metadata_json FROM documents WHERE id = ?",
                (doc_id,),
            ).fetchone()
        if not row:
            return None
        try:
            meta = json.loads(row["metadata_json"])
            return meta if isinstance(meta, dict) else None
        except Exception:
            return None

    def _list_file_doc_ids(self) -> list[str]:
        with self._lock:
            rows = self._conn.execute("SELECT id FROM documents WHERE kind = 'file'").fetchall()
        return [str(r["id"]) for r in rows]

    @staticmethod
    def _row_to_dict(row: sqlite3.Row) -> dict:
        try:
            meta = json.loads(row["metadata_json"])
        except Exception:
            meta = {}
        return {
            "id": row["id"],
            "kind": row["kind"],
            "title": row["title"],
            "content": row["content"][:400],
            "metadata": meta,
            "dim": row["dim"],
            "updated_at": row["updated_at"],
        }


VectorDB = SQLiteVectorDB


class PocketBaseVectorDB(BaseVectorDB):
    """PocketBase HTTP API vector database backend using only Python stdlib."""

    def __init__(
        self,
        url: str,
        admin_email: str,
        admin_password: str,
        *,
        collection: str = "documents",
        timeout: float = 10.0,
    ) -> None:
        self.backend = "pocketbase"
        clean = url.strip().rstrip("/")
        if not clean:
            raise ValueError("PocketBase URL is required")
        self.safe_url = _sanitize_pb_url(clean)
        self.base_url = self.safe_url
        self.admin_email = admin_email.strip()
        self.admin_password = admin_password
        self.collection = collection.strip() or "documents"
        self.timeout = timeout
        self._auth_lock = threading.RLock()
        self._token = ""

        self._authenticate()
        self._ensure_collection()

    def close(self) -> None:
        return None

    def _http_json(
        self,
        method: str,
        path: str,
        payload: dict | None = None,
        *,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, dict]:
        url = f"{self.base_url}{path}"
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        req_headers = {
            "Accept": "application/json",
            "User-Agent": "PocketNode-VectorDB",
        }
        if data is not None:
            req_headers["Content-Type"] = "application/json"
        if headers:
            req_headers.update(headers)
        req = urllib.request.Request(url, data=data, method=method, headers=req_headers)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8")
                return resp.status, (json.loads(raw) if raw else {})
        except urllib.error.HTTPError as exc:
            raw = ""
            try:
                raw = exc.read().decode("utf-8", "replace")
            except Exception:
                pass
            try:
                parsed = json.loads(raw) if raw else {}
            except Exception:
                parsed = {"message": raw or f"HTTP {exc.code}"}
            return exc.code, parsed

    def _authenticate(self) -> None:
        if not self.admin_email or not self.admin_password:
            raise RuntimeError("POCKETBASE_ADMIN_EMAIL and POCKETBASE_ADMIN_PASSWORD are required")
        with self._auth_lock:
            payload = {"identity": self.admin_email, "password": self.admin_password}
            status, data = self._http_json(
                "POST",
                "/api/collections/_superusers/auth-with-password",
                payload,
            )
            if status == 404:
                status, data = self._http_json("POST", "/api/admins/auth-with-password", payload)
            if status not in {200, 201} or not data.get("token"):
                msg = data.get("message") or f"HTTP {status}"
                raise RuntimeError(f"PocketBase authentication failed: {msg}")
            self._token = str(data["token"])

    def _request(self, method: str, path: str, payload: dict | None = None) -> tuple[int, dict]:
        with self._auth_lock:
            token = self._token
        status, data = self._http_json(
            method,
            path,
            payload,
            headers={"Authorization": f"Bearer {token}"} if token else None,
        )
        if status in {401, 403}:
            self._authenticate()
            with self._auth_lock:
                token = self._token
            status, data = self._http_json(
                method,
                path,
                payload,
                headers={"Authorization": f"Bearer {token}"} if token else None,
            )
        return status, data

    def _ensure_collection(self) -> None:
        encoded_col = urllib.parse.quote(self.collection, safe="")
        status, existing_col = self._request("GET", f"/api/collections/{encoded_col}")
        if status == 200:
            # Ensure existing content text field allows >5000 chars for indexed text files
            field_list = existing_col.get("fields") or existing_col.get("schema") or []
            needs_patch = False
            for f in field_list:
                if isinstance(f, dict) and f.get("name") == "content" and int(f.get("max") or 0) < 100000:
                    f["max"] = 100000
                    needs_patch = True
            if needs_patch:
                key = "fields" if "fields" in existing_col else "schema"
                self._request("PATCH", f"/api/collections/{encoded_col}", {key: field_list})
            return
        if status != 404:
            raise RuntimeError(f"PocketBase collection check failed (HTTP {status})")

        fields = [
            {"name": "doc_id", "type": "text", "required": True},
            {"name": "kind", "type": "text", "required": True},
            {"name": "title", "type": "text", "required": False},
            {"name": "content", "type": "text", "required": False, "max": 100000},
            {"name": "metadata", "type": "json", "required": False},
            {"name": "vector", "type": "json", "required": True},
            {"name": "dim", "type": "number", "required": True},
            {"name": "updated_at", "type": "number", "required": True},
        ]
        # Locked rules (None = superuser only)
        v23_payload = {
            "name": self.collection,
            "type": "base",
            "listRule": None,
            "viewRule": None,
            "createRule": None,
            "updateRule": None,
            "deleteRule": None,
            "fields": fields,
            "indexes": [
                f"CREATE UNIQUE INDEX idx_{self.collection}_doc_id ON {self.collection} (doc_id)",
                f"CREATE INDEX idx_{self.collection}_kind ON {self.collection} (kind)",
            ],
        }
        status, data = self._request("POST", "/api/collections", v23_payload)
        if status in {200, 201}:
            return

        # Fallback for PocketBase <= 0.22 ("schema" instead of "fields")
        legacy_payload = {
            "name": self.collection,
            "type": "base",
            "listRule": None,
            "viewRule": None,
            "createRule": None,
            "updateRule": None,
            "deleteRule": None,
            "schema": fields,
            "indexes": v23_payload["indexes"],
        }
        status2, data2 = self._request("POST", "/api/collections", legacy_payload)
        if status2 not in {200, 201}:
            msg = data2.get("message") or data.get("message") or f"HTTP {status2}"
            raise RuntimeError(f"Could not create PocketBase collection '{self.collection}': {msg}")

    def _records_path(self, params: dict[str, str | int] | None = None) -> str:
        encoded_col = urllib.parse.quote(self.collection, safe="")
        base = f"/api/collections/{encoded_col}/records"
        if not params:
            return base
        return f"{base}?{urllib.parse.urlencode(params)}"

    def _find_by_doc_id(self, doc_id: str, fields: str = "id,doc_id,metadata") -> dict | None:
        safe_id = _escape_pb_filter(doc_id)
        path = self._records_path(
            {
                "filter": f"(doc_id='{safe_id}')",
                "perPage": 1,
                "skipTotal": 1,
                "fields": fields,
            }
        )
        status, data = self._request("GET", path)
        if status != 200:
            raise RuntimeError(data.get("message") or f"PocketBase query failed (HTTP {status})")
        items = data.get("items") or []
        return items[0] if items else None

    def _iter_records(
        self,
        *,
        kind: str = "all",
        fields: str = "",
        extra_filter: str = "",
        sort: str = "",
        per_page: int = 200,
    ) -> list[dict]:
        filters: list[str] = []
        if kind and kind != "all":
            filters.append(f"(kind='{_escape_pb_filter(kind)}')")
        if extra_filter:
            filters.append(extra_filter)
        combined_filter = " && ".join(filters)

        collected: list[dict] = []
        page = 1
        while True:
            params: dict[str, str | int] = {"page": page, "perPage": per_page}
            if combined_filter:
                params["filter"] = combined_filter
            if fields:
                params["fields"] = fields
            if sort:
                params["sort"] = sort
            status, data = self._request("GET", self._records_path(params))
            if status != 200:
                raise RuntimeError(data.get("message") or f"PocketBase list failed (HTTP {status})")
            items = data.get("items") or []
            collected.extend(items)
            total_pages = int(data.get("totalPages") or 1)
            if page >= total_pages or not items:
                break
            page += 1
        return collected

    def upsert(
        self,
        *,
        doc_id: str | None = None,
        kind: str = "note",
        title: str = "",
        content: str = "",
        metadata: dict | None = None,
        vector: list[float] | None = None,
    ) -> dict:
        clean_id, clean_kind, clean_title, clean_content, meta_obj, norm_vec, dim, now = self._prepare_document(
            doc_id=doc_id,
            kind=kind,
            title=title,
            content=content,
            metadata=metadata,
            vector=vector,
        )
        record_payload = {
            "doc_id": clean_id,
            "kind": clean_kind,
            "title": clean_title[:4900],
            "content": clean_content[:99000],
            "metadata": meta_obj,
            "vector": norm_vec,
            "dim": dim,
            "updated_at": now,
        }
        existing = self._find_by_doc_id(clean_id, fields="id")
        encoded_col = urllib.parse.quote(self.collection, safe="")
        if existing and existing.get("id"):
            pb_id = urllib.parse.quote(str(existing["id"]), safe="")
            status, data = self._request("PATCH", f"/api/collections/{encoded_col}/records/{pb_id}", record_payload)
        else:
            status, data = self._request("POST", f"/api/collections/{encoded_col}/records", record_payload)
        if status not in {200, 201}:
            raise RuntimeError(data.get("message") or f"PocketBase upsert failed (HTTP {status})")

        return {
            "id": clean_id,
            "kind": clean_kind,
            "title": clean_title,
            "content": clean_content[:400],
            "metadata": meta_obj,
            "dim": dim,
            "updated_at": now,
        }

    def delete(self, doc_id: str) -> bool:
        existing = self._find_by_doc_id(doc_id, fields="id")
        if not existing or not existing.get("id"):
            return False
        encoded_col = urllib.parse.quote(self.collection, safe="")
        pb_id = urllib.parse.quote(str(existing["id"]), safe="")
        status, _ = self._request("DELETE", f"/api/collections/{encoded_col}/records/{pb_id}")
        return status in {200, 204}

    def delete_prefix(self, id_prefix: str) -> int:
        safe_prefix = _escape_pb_filter(id_prefix)
        items = self._iter_records(
            extra_filter=f"(doc_id~'{safe_prefix}')",
            fields="id,doc_id",
        )
        encoded_col = urllib.parse.quote(self.collection, safe="")
        removed = 0
        for rec in items:
            if not str(rec.get("doc_id", "")).startswith(id_prefix):
                continue
            pb_id = urllib.parse.quote(str(rec["id"]), safe="")
            status, _ = self._request("DELETE", f"/api/collections/{encoded_col}/records/{pb_id}")
            if status in {200, 204}:
                removed += 1
        return removed

    def list_docs(self, kind: str = "all", limit: int = 50) -> list[dict]:
        lim = max(1, min(500, int(limit)))
        params: dict[str, str | int] = {
            "page": 1,
            "perPage": lim,
            "sort": "-updated_at,title",
            "fields": "id,doc_id,kind,title,content,metadata,dim,updated_at",
        }
        if kind and kind != "all":
            params["filter"] = f"(kind='{_escape_pb_filter(kind)}')"
        status, data = self._request("GET", self._records_path(params))
        if status != 200:
            raise RuntimeError(data.get("message") or f"PocketBase list failed (HTTP {status})")
        return [self._pb_to_dict(item) for item in (data.get("items") or [])]

    def search(
        self,
        *,
        query: str = "",
        vector: list[float] | None = None,
        kind: str = "all",
        limit: int = 20,
        min_score: float = 0.05,
    ) -> list[dict]:
        lim = max(1, min(200, int(limit)))
        q_vec = self._prepare_query_vector(query, vector)
        if q_vec is None:
            return []

        q_dim = len(q_vec)
        q_lower = query.strip().lower()
        rows = self._iter_records(
            kind=kind,
            fields="id,doc_id,kind,title,content,metadata,vector,dim,updated_at",
        )

        scored: list[tuple[float, dict]] = []
        for row in rows:
            if int(row.get("dim") or 0) != q_dim:
                continue
            raw_vec = row.get("vector")
            if not isinstance(raw_vec, list) or len(raw_vec) != q_dim:
                continue
            doc_vec = [float(x) for x in raw_vec]
            title = str(row.get("title") or "")
            content = str(row.get("content") or "")
            sim = self._score_candidate(
                q_vec=q_vec,
                q_lower=q_lower,
                doc_vec=doc_vec,
                title=title,
                content=content,
                min_score=min_score,
            )
            if sim is None:
                continue
            item = self._pb_to_dict(row)
            item["score"] = round(sim, 4)
            scored.append((sim, item))

        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [item for _, item in scored[:lim]]

    def stats(self) -> dict:
        rows = self._iter_records(fields="id,kind", per_page=500)
        by_kind: dict[str, int] = {}
        for row in rows:
            k = str(row.get("kind") or "note")
            by_kind[k] = by_kind.get(k, 0) + 1
        total = len(rows)
        return {
            "backend": self.backend,
            "total": total,
            "by_kind": by_kind,
            "files": by_kind.get("file", 0),
            "notes": sum(cnt for k, cnt in by_kind.items() if k != "file"),
            "dim": VECTOR_DIM,
            "collection": self.collection,
            "pb_url": self.safe_url,
        }

    def _get_existing_file_meta(self, doc_id: str) -> dict | None:
        existing = self._find_by_doc_id(doc_id, fields="id,metadata")
        if not existing:
            return None
        meta = existing.get("metadata")
        return meta if isinstance(meta, dict) else None

    def _list_file_doc_ids(self) -> list[str]:
        rows = self._iter_records(kind="file", fields="id,doc_id")
        return [str(r["doc_id"]) for r in rows if r.get("doc_id")]

    @staticmethod
    def _pb_to_dict(row: dict) -> dict:
        meta = row.get("metadata")
        if isinstance(meta, str):
            try:
                meta = json.loads(meta)
            except Exception:
                meta = {}
        if not isinstance(meta, dict):
            meta = {}
        return {
            "id": str(row.get("doc_id") or row.get("id") or ""),
            "kind": str(row.get("kind") or "note"),
            "title": str(row.get("title") or ""),
            "content": str(row.get("content") or "")[:400],
            "metadata": meta,
            "dim": int(row.get("dim") or VECTOR_DIM),
            "updated_at": int(row.get("updated_at") or 0),
        }


def create_vector_db(
    db_path: Path,
    *,
    pb_url: str = "",
    pb_email: str = "",
    pb_password: str = "",
    pb_collection: str = "documents",
    fallback_sqlite: bool = True,
    connect_retries: int = 4,
    retry_delay: float = 0.5,
) -> BaseVectorDB:
    """Create PocketBaseVectorDB when configured, with optional SQLite fallback."""
    clean_url = pb_url.strip()
    if clean_url:
        last_exc: Exception | None = None
        attempts = max(1, int(connect_retries))
        for attempt in range(attempts):
            try:
                return PocketBaseVectorDB(
                    clean_url,
                    pb_email,
                    pb_password,
                    collection=pb_collection,
                )
            except Exception as exc:
                last_exc = exc
                if attempt + 1 < attempts:
                    time.sleep(retry_delay)
        if not fallback_sqlite:
            assert last_exc is not None
            raise last_exc
        print(
            f"[VectorDB] PocketBase unavailable ({last_exc}); falling back to SQLite ({db_path})",
            flush=True,
        )
    return SQLiteVectorDB(db_path)
