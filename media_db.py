"""SQLite-backed media index for PocketNode.

The index is derived from the media folder (dimensions, EXIF dates, durations,
subtitles) plus real user data (favourites, albums, playback progress). It can
be rebuilt from disk at any time; albums/favourites/progress are backed up with
the rest of the small PocketNode databases.
"""

from __future__ import annotations

import os
from pathlib import Path
import sqlite3
import threading
import time


SCHEMA = """
CREATE TABLE IF NOT EXISTS assets (
    path TEXT PRIMARY KEY,
    kind TEXT NOT NULL DEFAULT 'file',
    mime TEXT NOT NULL DEFAULT '',
    size INTEGER NOT NULL DEFAULT 0,
    modified INTEGER NOT NULL DEFAULT 0,
    width INTEGER NOT NULL DEFAULT 0,
    height INTEGER NOT NULL DEFAULT 0,
    duration REAL NOT NULL DEFAULT 0,
    taken_at INTEGER NOT NULL DEFAULT 0,
    camera TEXT NOT NULL DEFAULT '',
    subtitles TEXT NOT NULL DEFAULT '',
    indexed_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_assets_kind_taken ON assets(kind, taken_at DESC, path DESC);
CREATE INDEX IF NOT EXISTS idx_assets_taken ON assets(taken_at DESC, path DESC);

CREATE TABLE IF NOT EXISTS albums (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS album_items (
    album_id INTEGER NOT NULL,
    path TEXT NOT NULL,
    added_by TEXT NOT NULL DEFAULT '',
    added_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (album_id, path)
);
CREATE INDEX IF NOT EXISTS idx_album_items_path ON album_items(path);

CREATE TABLE IF NOT EXISTS favorites (
    username TEXT NOT NULL,
    path TEXT NOT NULL,
    created_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (username, path)
);
CREATE INDEX IF NOT EXISTS idx_favorites_path ON favorites(path);

CREATE TABLE IF NOT EXISTS progress (
    username TEXT NOT NULL,
    path TEXT NOT NULL,
    position REAL NOT NULL DEFAULT 0,
    duration REAL NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (username, path)
);
CREATE INDEX IF NOT EXISTS idx_progress_recent ON progress(username, updated_at DESC);
"""


def _now() -> int:
    return int(time.time())


class MediaDB:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(self.path), check_same_thread=False, timeout=30)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.execute("PRAGMA synchronous=NORMAL")
            self._conn.execute("PRAGMA busy_timeout=30000")
            self._conn.executescript(SCHEMA)
            self._conn.commit()

    # ---------------------------------------------------------------- assets

    def upsert_asset(self, item: dict) -> None:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO assets (path, kind, mime, size, modified, width, height,
                                    duration, taken_at, camera, subtitles, indexed_at)
                VALUES (:path, :kind, :mime, :size, :modified, :width, :height,
                        :duration, :taken_at, :camera, :subtitles, :indexed_at)
                ON CONFLICT(path) DO UPDATE SET
                    kind=excluded.kind, mime=excluded.mime, size=excluded.size,
                    modified=excluded.modified, width=excluded.width,
                    height=excluded.height, duration=excluded.duration,
                    taken_at=excluded.taken_at, camera=excluded.camera,
                    subtitles=excluded.subtitles, indexed_at=excluded.indexed_at
                """,
                {
                    "path": item["path"],
                    "kind": item.get("kind") or "file",
                    "mime": item.get("mime") or "",
                    "size": int(item.get("size") or 0),
                    "modified": int(item.get("modified") or 0),
                    "width": int(item.get("width") or 0),
                    "height": int(item.get("height") or 0),
                    "duration": float(item.get("duration") or 0),
                    "taken_at": int(item.get("taken_at") or 0),
                    "camera": item.get("camera") or "",
                    "subtitles": item.get("subtitles") or "",
                    "indexed_at": int(item.get("indexed_at") or _now()),
                },
            )
            self._conn.commit()

    def get_asset(self, rel_path: str) -> dict | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM assets WHERE path = ?", (rel_path,)).fetchone()
        return dict(row) if row else None

    def stat_signature(self, rel_path: str) -> tuple[int, int] | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT size, modified FROM assets WHERE path = ?", (rel_path,)
            ).fetchone()
        return (row["size"], row["modified"]) if row else None

    def asset_paths(self) -> list[str]:
        with self._lock:
            rows = self._conn.execute("SELECT path FROM assets").fetchall()
        return [r["path"] for r in rows]

    def remove_prefix(self, rel_path: str) -> None:
        rel = (rel_path or "").strip("/")
        if not rel:
            return
        prefix_end = len(rel) + 1
        prefix = rel + "/"
        with self._lock:
            for table in ("album_items", "favorites", "progress", "assets"):
                self._conn.execute(
                    f"DELETE FROM {table} WHERE path = ? OR substr(path, 1, ?) = ?",
                    (rel, prefix_end, prefix),
                )
            self._conn.commit()

    def move_prefix(self, old_rel: str, new_rel: str) -> None:
        old = (old_rel or "").strip("/")
        new = (new_rel or "").strip("/")
        if not old or not new or old == new:
            return
        suffix_start = len(old) + 1
        prefix_end = len(old) + 1
        prefix = old + "/"
        with self._lock:
            for table in ("assets", "album_items", "favorites", "progress"):
                self._conn.execute(
                    f"UPDATE OR IGNORE {table} SET path = ? || substr(path, ?) "
                    f"WHERE path = ? OR substr(path, 1, ?) = ?",
                    (new, suffix_start, old, prefix_end, prefix),
                )
            self._conn.commit()

    def timeline(
        self,
        *,
        kind: str = "image",
        q: str = "",
        favorite_user: str | None = None,
        favorite_only: bool = False,
        before: int = 0,
        before_path: str = "",
        limit: int = 120,
    ) -> tuple[list[dict], dict | None]:
        """Return items newest first and a cursor for the next page."""
        where = []
        params: list = []
        if kind == "visual":
            where.append("a.kind IN ('image', 'video')")
        elif kind and kind != "all":
            where.append("a.kind = ?")
            params.append(kind)
        if q:
            where.append("lower(a.path) LIKE ?")
            params.append(f"%{q.lower()}%")
        if favorite_only and favorite_user:
            where.append("f.username IS NOT NULL")
        if before:
            where.append("(a.taken_at < ? OR (a.taken_at = ? AND a.path < ?))")
            params.extend([before, before, before_path or ""])
        join_fav = ""
        fav_select = "0 AS favorite"
        if favorite_user:
            join_fav = (
                "LEFT JOIN favorites f ON f.path = a.path AND f.username = ?"
            )
            fav_select = "CASE WHEN f.username IS NULL THEN 0 ELSE 1 END AS favorite"
            params.insert(0, favorite_user)
        sql = (
            f"SELECT a.*, {fav_select} "
            f"FROM assets a {join_fav} "
            + ("WHERE " + " AND ".join(where) if where else "")
            + " ORDER BY a.taken_at DESC, a.path DESC LIMIT ?"
        )
        params.append(max(1, min(limit, 500)))
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
        items = [dict(r) for r in rows]
        next_cursor = None
        if len(items) >= limit and items:
            last = items[-1]
            next_cursor = {"before": last["taken_at"], "beforePath": last["path"]}
        return items, next_cursor

    def fills_after(self, rel_paths: list[str], username: str | None = None) -> dict[str, bool]:
        """Return {path: favorite} for the given paths/user (favorites only)."""
        if not rel_paths or not username:
            return {}
        out: dict[str, bool] = {}
        with self._lock:
            chunks = [rel_paths[i:i + 400] for i in range(0, len(rel_paths), 400)]
            for chunk in chunks:
                placeholders = ",".join("?" for _ in chunk)
                rows = self._conn.execute(
                    f"SELECT path FROM favorites WHERE username = ? AND path IN ({placeholders})",
                    [username, *chunk],
                ).fetchall()
                for r in rows:
                    out[r["path"]] = True
        return out

    def counts(self) -> dict:
        with self._lock:
            rows = self._conn.execute("SELECT kind, COUNT(*) AS n FROM assets GROUP BY kind").fetchall()
            favs = self._conn.execute("SELECT COUNT(*) AS n FROM favorites").fetchone()["n"]
            albums = self._conn.execute("SELECT COUNT(*) AS n FROM albums").fetchone()["n"]
            total = self._conn.execute("SELECT COUNT(*) AS n FROM assets").fetchone()["n"]
        counts = {"image": 0, "video": 0, "audio": 0, "file": 0}
        for row in rows:
            counts[row["kind"]] = row["n"]
        return {
            "counts": counts,
            "total": total,
            "favorites": favs,
            "albums": albums,
        }

    # --------------------------------------------------------------- albums

    def album_list(self) -> list[dict]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT al.*,
                       (SELECT COUNT(*) FROM album_items ai WHERE ai.album_id = al.id) AS item_count,
                       (SELECT ai.path FROM album_items ai WHERE ai.album_id = al.id
                        ORDER BY ai.added_at DESC, ai.path DESC LIMIT 1) AS cover_path
                FROM albums al
                ORDER BY al.created_at DESC, al.id DESC
                """
            ).fetchall()
        return [dict(r) for r in rows]

    def album_get(self, album_id: int) -> dict | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM albums WHERE id = ?", (album_id,)).fetchone()
            if not row:
                return None
            items = self._conn.execute(
                """
                SELECT a.*, ai.added_at AS album_added_at
                FROM album_items ai JOIN assets a ON a.path = ai.path
                WHERE ai.album_id = ?
                ORDER BY ai.added_at DESC, ai.path DESC
                """,
                (album_id,),
            ).fetchall()
        album = dict(row)
        album["items"] = [dict(i) for i in items]
        return album

    def album_create(self, name: str, created_by: str) -> dict:
        with self._lock:
            cur = self._conn.execute(
                "INSERT INTO albums (name, created_by, created_at) VALUES (?, ?, ?)",
                (name, created_by, _now()),
            )
            self._conn.commit()
            album_id = cur.lastrowid
        return {"id": album_id, "name": name, "created_by": created_by, "item_count": 0, "cover_path": None}

    def album_rename(self, album_id: int, name: str) -> bool:
        with self._lock:
            cur = self._conn.execute("UPDATE albums SET name = ? WHERE id = ?", (name, album_id))
            self._conn.commit()
        return cur.rowcount > 0

    def album_delete(self, album_id: int) -> bool:
        with self._lock:
            self._conn.execute("DELETE FROM album_items WHERE album_id = ?", (album_id,))
            cur = self._conn.execute("DELETE FROM albums WHERE id = ?", (album_id,))
            self._conn.commit()
        return cur.rowcount > 0

    def album_add_items(self, album_id: int, paths: list[str], added_by: str) -> int:
        now = _now()
        added = 0
        with self._lock:
            for rel in paths:
                cur = self._conn.execute(
                    "INSERT OR IGNORE INTO album_items (album_id, path, added_by, added_at) VALUES (?, ?, ?, ?)",
                    (album_id, rel, added_by, now),
                )
                added += cur.rowcount
            self._conn.commit()
        return added

    def album_remove_items(self, album_id: int, paths: list[str]) -> int:
        removed = 0
        with self._lock:
            for rel in paths:
                cur = self._conn.execute(
                    "DELETE FROM album_items WHERE album_id = ? AND path = ?", (album_id, rel)
                )
                removed += cur.rowcount
            self._conn.commit()
        return removed

    # ------------------------------------------------------------ favorites

    def toggle_favorite(self, username: str, rel_path: str) -> bool:
        with self._lock:
            row = self._conn.execute(
                "SELECT 1 FROM favorites WHERE username = ? AND path = ?", (username, rel_path)
            ).fetchone()
            if row:
                self._conn.execute(
                    "DELETE FROM favorites WHERE username = ? AND path = ?", (username, rel_path)
                )
                state = False
            else:
                self._conn.execute(
                    "INSERT INTO favorites (username, path, created_at) VALUES (?, ?, ?)",
                    (username, rel_path, _now()),
                )
                state = True
            self._conn.commit()
        return state

    def is_favorite(self, username: str, rel_path: str) -> bool:
        with self._lock:
            row = self._conn.execute(
                "SELECT 1 FROM favorites WHERE username = ? AND path = ?", (username, rel_path)
            ).fetchone()
        return bool(row)

    def favorite_count(self, username: str) -> int:
        with self._lock:
            row = self._conn.execute(
                "SELECT COUNT(*) AS n FROM favorites WHERE username = ?", (username,)
            ).fetchone()
        return int(row["n"] or 0)

    # ------------------------------------------------------------- progress

    def set_progress(self, username: str, rel_path: str, position: float, duration: float) -> None:
        with self._lock:
            if duration > 0 and position >= duration * 0.95:
                self._conn.execute(
                    "DELETE FROM progress WHERE username = ? AND path = ?", (username, rel_path)
                )
            elif position >= 1:
                self._conn.execute(
                    """
                    INSERT INTO progress (username, path, position, duration, updated_at)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(username, path) DO UPDATE SET
                        position=excluded.position, duration=excluded.duration,
                        updated_at=excluded.updated_at
                    """,
                    (username, rel_path, position, duration, _now()),
                )
            else:
                self._conn.execute(
                    "DELETE FROM progress WHERE username = ? AND path = ?", (username, rel_path)
                )
            self._conn.commit()

    def get_progress(self, username: str, rel_path: str) -> dict | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM progress WHERE username = ? AND path = ?", (username, rel_path)
            ).fetchone()
        return dict(row) if row else None

    def continue_watching(self, username: str, limit: int = 20) -> list[dict]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT a.*, p.position, p.duration AS progress_duration, p.updated_at AS progress_at
                FROM progress p JOIN assets a ON a.path = p.path
                WHERE p.username = ?
                  AND p.position >= 1
                  AND (p.duration <= 0 OR p.position < p.duration * 0.95)
                ORDER BY p.updated_at DESC
                LIMIT ?
                """,
                (username, max(1, min(limit, 100))),
            ).fetchall()
        return [dict(r) for r in rows]

    # -------------------------------------------------------------- memories

    def memories(self, limit: int = 24) -> list[dict]:
        """Photos from this day in previous years, with a recent fallback."""
        now = time.localtime()
        md = time.strftime("%m-%d", now)
        year = now.tm_year
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT * FROM assets
                WHERE kind = 'image'
                  AND strftime('%m-%d', taken_at, 'unixepoch', 'localtime') = ?
                  AND strftime('%Y', taken_at, 'unixepoch', 'localtime') < ?
                ORDER BY taken_at DESC LIMIT ?
                """,
                (md, str(year), limit),
            ).fetchall()
            if not rows:
                rows = self._conn.execute(
                    """
                    SELECT * FROM assets
                    WHERE kind = 'image' AND taken_at >= ?
                    ORDER BY taken_at DESC LIMIT ?
                    """,
                    (_now() - 30 * 86400, min(limit, 12)),
                ).fetchall()
        return [dict(r) for r in rows]

    # ---------------------------------------------------------------- stats

    def stats(self) -> dict:
        info = self.counts()
        try:
            db_bytes = os.path.getsize(self.path)
        except OSError:
            db_bytes = 0
        with self._lock:
            last_index = self._conn.execute("SELECT MAX(indexed_at) AS t FROM assets").fetchone()["t"]
        return {**info, "db_bytes": db_bytes, "last_indexed": int(last_index or 0)}

    def clear(self) -> None:
        with self._lock:
            self._conn.execute("DELETE FROM assets")
            self._conn.commit()

    def close(self) -> None:
        with self._lock:
            self._conn.close()


def create_media_db(path: Path) -> MediaDB:
    return MediaDB(path)
