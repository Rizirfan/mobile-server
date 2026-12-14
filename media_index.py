"""Media indexing + thumbnail generation for PocketNode.

Runs entirely on the phone: Pillow handles images, ffprobe/ffmpeg handle video
and audio. Everything is best-effort — unsupported files still appear with
basic metadata and the original file remains playable through /media/.
"""

from __future__ import annotations

from datetime import datetime
import hashlib
import io
import json
import os
from pathlib import Path
import queue
import re
import shutil
import struct
import subprocess
import threading
import time

try:  # Pillow is present in the dev env; keep the server usable without it.
    from PIL import Image, ImageOps
except Exception:  # pragma: no cover - optional dependency
    Image = None
    ImageOps = None


SUBTITLE_EXTS = {".srt", ".vtt", ".ass", ".ssa"}
_VIDEO_THUMB_SEM = threading.Semaphore(2)
IMAGE_DATE_RE = re.compile(r"(20\d{2})[-_.]?([01]\d)[-_.]?([0-3]\d)")


def parse_exif_datetime(exif) -> int:
    raw = exif.get(36867) or exif.get(306) or ""
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8", "ignore")
    raw = str(raw).strip().strip("\x00")
    if not raw:
        return 0
    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y:%m:%d"):
        try:
            return int(datetime.strptime(raw[: len("0000:00:00 00:00:00")], fmt).timestamp()) if fmt != "%Y:%m:%d" else int(datetime.strptime(raw[:10], fmt).timestamp())
        except ValueError:
            continue
    return 0


def date_from_name(name: str) -> int:
    match = IMAGE_DATE_RE.search(name)
    if not match:
        return 0
    year, month, day = (int(x) for x in match.groups())
    try:
        return int(datetime(year, month, day, 12, 0, 0).timestamp())
    except ValueError:
        return 0


def probe_media(path: Path) -> dict:
    """Return {width,height,duration,camera,taken_at} via ffprobe (best effort)."""
    out = {"width": 0, "height": 0, "duration": 0.0, "camera": "", "taken_at": 0}
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return out
    try:
        proc = subprocess.run(
            [ffprobe, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
            capture_output=True,
            timeout=25,
        )
        if proc.returncode != 0:
            return out
        data = json.loads(proc.stdout.decode("utf-8", "ignore") or "{}")
    except Exception:
        return out
    streams = data.get("streams") or []
    for stream in streams:
        if stream.get("codec_type") == "video" and stream.get("width"):
            out["width"] = int(stream.get("width") or 0)
            out["height"] = int(stream.get("height") or 0)
            break
    fmt = data.get("format") or {}
    try:
        out["duration"] = float(fmt.get("duration") or 0)
    except (TypeError, ValueError):
        out["duration"] = 0.0
    tags = fmt.get("tags") or {}
    created = tags.get("creation_time") or tags.get("date")
    if created:
        try:
            iso = str(created).replace("Z", "+00:00")
            out["taken_at"] = int(datetime.fromisoformat(iso).timestamp())
        except ValueError:
            pass
    out["camera"] = str(tags.get("com.apple.quicktime.model") or tags.get("model") or "")
    return out


def subtitle_siblings(path: Path) -> str:
    found = []
    for ext in SUBTITLE_EXTS:
        candidate = path.with_suffix(ext)
        if candidate.is_file():
            found.append(candidate.name)
    return json.dumps(found) if found else ""


def thumb_file(thumbs_root: Path, rel_path: str, width: int, version: str = "") -> Path:
    key = f"{rel_path}:{version}" if version else rel_path
    digest = hashlib.sha1(key.encode("utf-8")).hexdigest()
    return Path(thumbs_root) / digest[:2] / f"{digest}-{width}.jpg"


def _resize_image_to_jpeg(im, dest: Path, width: int) -> bool:
    if Image is None or ImageOps is None:
        return False
    try:
        im = ImageOps.exif_transpose(im)
        im.thumbnail((width, max(width, width * 4)), Image.Resampling.LANCZOS)
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA")
            background = Image.new("RGB", im.size, (24, 24, 27))
            background.paste(im, mask=im.split()[-1])
            im = background
        else:
            im = im.convert("RGB")
        tmp = dest.with_name(dest.name + ".tmp")
        im.save(tmp, "JPEG", quality=85, optimize=True)
        os.replace(tmp, dest)
        return True
    except Exception:
        return False


def _save_image_thumb(src: Path, dest: Path, width: int) -> bool:
    if Image is None:
        return False
    try:
        with Image.open(src) as im:
            return _resize_image_to_jpeg(im, dest, width)
    except Exception:
        return False


def _synchsafe_int(b: bytes) -> int:
    return ((b[0] & 0x7F) << 21) | ((b[1] & 0x7F) << 14) | ((b[2] & 0x7F) << 7) | (b[3] & 0x7F)


def _deunsync(data: bytes) -> bytes:
    return data.replace(b"\xff\x00", b"\xff")


def _skip_id3_text(payload: bytes, offset: int, encoding: int) -> int:
    if encoding in (1, 2):  # UTF-16 (with or without BOM), terminated by 0x00 0x00 aligned to 2 bytes
        i = offset
        while i + 1 < len(payload):
            if payload[i] == 0 and payload[i + 1] == 0:
                return i + 2
            i += 2
        return len(payload)
    end = payload.find(b"\x00", offset)
    return end + 1 if end != -1 else len(payload)


def _extract_id3_picture(src: Path) -> bytes | None:
    try:
        with src.open("rb") as f:
            header = f.read(10)
            if len(header) < 10 or header[:3] != b"ID3":
                return None
            ver_major = header[3]
            flags = header[5]
            tag_size = _synchsafe_int(header[6:10])
            if tag_size <= 0 or tag_size > 32 * 1024 * 1024:
                return None
            tag_data = f.read(tag_size)
    except OSError:
        return None

    if flags & 0x80 and ver_major <= 3:
        tag_data = _deunsync(tag_data)

    pos = 0
    if flags & 0x40 and len(tag_data) >= 4:  # extended header
        ext_size = _synchsafe_int(tag_data[:4]) if ver_major >= 4 else struct.unpack(">I", tag_data[:4])[0]
        pos += ext_size if ver_major >= 4 else ext_size + 4

    while pos < len(tag_data):
        if ver_major == 2:
            if pos + 6 > len(tag_data) or tag_data[pos] == 0:
                break
            frame_id = tag_data[pos : pos + 3]
            frame_size = int.from_bytes(tag_data[pos + 3 : pos + 6], "big")
            pos += 6
            frame_flags = 0
        else:
            if pos + 10 > len(tag_data) or tag_data[pos] == 0:
                break
            frame_id = tag_data[pos : pos + 4]
            if ver_major >= 4:
                frame_size = _synchsafe_int(tag_data[pos + 4 : pos + 8])
            else:
                frame_size = struct.unpack(">I", tag_data[pos + 4 : pos + 8])[0]
            frame_flags = struct.unpack(">H", tag_data[pos + 8 : pos + 10])[0]
            pos += 10

        if frame_size <= 0 or pos + frame_size > len(tag_data):
            break
        payload = tag_data[pos : pos + frame_size]
        pos += frame_size

        if frame_id in (b"APIC", b"PIC"):
            if ver_major >= 4 and (frame_flags & 0x0002):
                payload = _deunsync(payload)
            if ver_major >= 4 and (frame_flags & 0x0001) and len(payload) > 4:
                payload = payload[4:]
            if len(payload) < 4:
                continue
            enc = payload[0]
            if frame_id == b"PIC":
                # 3-byte image format + 1-byte pic type + encoded description
                desc_start = 5
            else:
                mime_end = payload.find(b"\x00", 1)
                if mime_end == -1 or mime_end + 2 >= len(payload):
                    continue
                mime = payload[1:mime_end].decode("latin-1", "ignore").lower()
                if mime == "-->":
                    continue
                desc_start = mime_end + 2
            img_start = _skip_id3_text(payload, desc_start, enc)
            if img_start < len(payload):
                img_bytes = payload[img_start:]
                if len(img_bytes) > 64:
                    return img_bytes
    return None


def _extract_mp4_picture(src: Path) -> bytes | None:
    def _walk(f, end_pos: int, target_path: tuple[bytes, ...], depth: int = 0) -> bytes | None:
        if depth >= len(target_path):
            return None
        want = target_path[depth]
        while f.tell() + 8 <= end_pos:
            box_start = f.tell()
            hdr = f.read(8)
            if len(hdr) < 8:
                break
            size, box_type = struct.unpack(">I4s", hdr)
            hdr_len = 8
            if size == 1:
                ext = f.read(8)
                if len(ext) < 8:
                    break
                size = struct.unpack(">Q", ext)[0]
                hdr_len = 16
            elif size == 0:
                size = end_pos - box_start
            if size < hdr_len:
                break
            box_end = min(end_pos, box_start + size)
            if box_type == want:
                if depth == len(target_path) - 1:
                    data_len = box_end - f.tell()
                    if 8 < data_len < 32 * 1024 * 1024:
                        raw = f.read(data_len)
                        return raw[8:] if len(raw) > 8 else None
                    return None
                if box_type == b"meta":
                    f.seek(4, os.SEEK_CUR)  # FullBox version + flags
                found = _walk(f, box_end, target_path, depth + 1)
                if found:
                    return found
            f.seek(box_end, os.SEEK_SET)
        return None

    try:
        file_size = src.stat().st_size
        with src.open("rb") as f:
            head = f.read(12)
            if len(head) < 12 or head[4:8] != b"ftyp":
                return None
            f.seek(0)
            return _walk(f, file_size, (b"moov", b"udta", b"meta", b"ilst", b"covr", b"data"))
    except OSError:
        return None


def _extract_flac_picture(src: Path) -> bytes | None:
    try:
        with src.open("rb") as f:
            if f.read(4) != b"fLaC":
                return None
            while True:
                hdr = f.read(4)
                if len(hdr) < 4:
                    break
                is_last = bool(hdr[0] & 0x80)
                block_type = hdr[0] & 0x7F
                block_len = int.from_bytes(hdr[1:4], "big")
                if block_len <= 0 or block_len > 32 * 1024 * 1024:
                    break
                if block_type == 6:
                    block = f.read(block_len)
                    if len(block) < 32:
                        break
                    pos = 4
                    mime_len = struct.unpack(">I", block[pos : pos + 4])[0]
                    pos += 4 + mime_len
                    if pos + 4 > len(block):
                        break
                    desc_len = struct.unpack(">I", block[pos : pos + 4])[0]
                    pos += 4 + desc_len + 16  # skip width, height, depth, colors
                    if pos + 4 > len(block):
                        break
                    data_len = struct.unpack(">I", block[pos : pos + 4])[0]
                    pos += 4
                    if data_len > 64 and pos + data_len <= len(block):
                        return block[pos : pos + data_len]
                else:
                    f.seek(block_len, os.SEEK_CUR)
                if is_last:
                    break
    except OSError:
        return None
    return None


def _extract_embedded_audio_art(src: Path) -> bytes | None:
    ext = src.suffix.lower()
    if ext == ".mp3":
        return _extract_id3_picture(src)
    if ext in (".m4a", ".mp4", ".aac"):
        return _extract_mp4_picture(src)
    if ext == ".flac":
        return _extract_flac_picture(src)
    return _extract_id3_picture(src) or _extract_mp4_picture(src) or _extract_flac_picture(src)


def _save_audio_thumb(src: Path, dest: Path, width: int) -> bool:
    img_bytes = _extract_embedded_audio_art(src)
    if img_bytes:
        if Image is not None:
            try:
                with Image.open(io.BytesIO(img_bytes)) as im:
                    if _resize_image_to_jpeg(im, dest, width):
                        return True
            except Exception:
                pass
        elif img_bytes.startswith(b"\xff\xd8\xff"):
            try:
                tmp = dest.with_name(dest.name + ".tmp")
                tmp.write_bytes(img_bytes)
                os.replace(tmp, dest)
                return True
            except OSError:
                pass

    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return False
    tmp = dest.with_name(dest.name + ".tmp.jpg")
    cmd = [
        ffmpeg, "-v", "error", "-y",
        "-i", str(src),
        "-an",
        "-frames:v", "1",
        "-vf", f"scale=w='min(iw,{width})':h=-2",
        "-q:v", "4",
        str(tmp),
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, timeout=30)
        if proc.returncode == 0 and tmp.is_file() and tmp.stat().st_size > 64:
            os.replace(tmp, dest)
            return True
    except Exception:
        pass
    tmp.unlink(missing_ok=True)
    return False


def _save_video_thumb(src: Path, dest: Path, width: int, duration: float = 0) -> bool:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return False
    seek = 1.0
    if duration and duration > 8:
        seek = min(max(duration * 0.1, 1.0), 30.0)
    tmp = dest.with_name(dest.name + ".tmp.jpg")
    cmd = [
        ffmpeg, "-v", "error", "-y",
        "-ss", f"{seek:.2f}",
        "-i", str(src),
        "-frames:v", "1",
        "-vf", f"scale=w='min(iw,{width})':h=-2",
        "-q:v", "4",
        str(tmp),
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, timeout=60)
        if proc.returncode != 0 or not tmp.is_file() or tmp.stat().st_size < 64:
            tmp.unlink(missing_ok=True)
            # Retry from the first frame (some videos fail at 10%).
            cmd[cmd.index("-ss") + 1] = "0"
            proc = subprocess.run(cmd, capture_output=True, timeout=60)
        if proc.returncode != 0 or not tmp.is_file() or tmp.stat().st_size < 64:
            tmp.unlink(missing_ok=True)
            return False
        os.replace(tmp, dest)
        return True
    except Exception:
        tmp.unlink(missing_ok=True)
        return False


def ensure_thumbnail(
    thumbs_root: Path,
    source: Path,
    rel_path: str,
    width: int,
    kind: str,
    duration: float = 0,
    version: str = "",
) -> Path | None:
    """Return a cached JPEG path, generating it if needed. None on failure."""
    width = max(64, min(int(width), 1600))
    dest = thumb_file(thumbs_root, rel_path, width, version)
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file() and dest.stat().st_size > 64:
        return dest
    fail_marker = dest.with_suffix(".fail")
    if fail_marker.is_file() and time.time() - fail_marker.stat().st_mtime < 86400:
        if kind != "audio" or fail_marker.read_text(encoding="utf-8", errors="ignore") == "audio-v2":
            return None
    ok = False
    if kind == "image":
        ok = _save_image_thumb(source, dest, width)
    elif kind == "video":
        with _VIDEO_THUMB_SEM:
            ok = _save_video_thumb(source, dest, width, duration)
    elif kind == "audio":
        ok = _save_audio_thumb(source, dest, width)
    if not ok:
        try:
            fail_marker.write_text("audio-v2" if kind == "audio" else "", encoding="utf-8")
        except OSError:
            pass
        return None
    fail_marker.unlink(missing_ok=True)
    return dest


class MediaIndexer:
    def __init__(self, root: Path, db, classify, thumbs_root: Path):
        self.root = Path(root)
        self.db = db
        self.classify = classify
        self.thumbs_root = Path(thumbs_root)
        self._scan_lock = threading.Lock()
        self._state_lock = threading.Lock()
        self._state = {
            "scanning": False,
            "started_at": 0,
            "finished_at": 0,
            "seen": 0,
            "indexed": 0,
            "skipped": 0,
            "errors": 0,
            "last_scan": 0,
        }
        self._queue: "queue.Queue[str]" = queue.Queue()
        self._worker = threading.Thread(target=self._drain_queue, name="pn-index-worker", daemon=True)
        self._worker.start()

    # ----------------------------------------------------------------- state

    def status(self) -> dict:
        with self._state_lock:
            state = dict(self._state)
        try:
            state["total"] = self.db.counts()["total"]
        except Exception:
            state["total"] = 0
        state["thumbs_bytes"] = self.thumbs_size()
        return state

    def thumbs_size(self) -> int:
        total = 0
        for base, _dirs, files in os.walk(self.thumbs_root):
            for name in files:
                try:
                    total += (Path(base) / name).stat().st_size
                except OSError:
                    pass
        return total

    # --------------------------------------------------------------- indexing

    def _rel(self, full_path: Path) -> str:
        try:
            return full_path.relative_to(self.root).as_posix()
        except ValueError:
            return ""

    def index_file(self, full_path: Path) -> bool:
        """Index a single file if its size/mtime changed (or force=True)."""
        rel = self._rel(full_path)
        if not rel:
            return False
        try:
            if any(part.startswith(".") for part in Path(rel).parts):
                return False
            if not full_path.is_file():
                self.db.remove_prefix(rel)
                return False
            stat = full_path.stat()
        except OSError:
            return False
        kind = self.classify(full_path)
        if kind == "file":
            # Documents are managed by the Drive page; the index only stores media.
            return False
        signature = (stat.st_size, int(stat.st_mtime))
        if self.db.stat_signature(rel) == signature:
            return False
        item = {
            "path": rel,
            "kind": kind,
            "mime": "",
            "size": stat.st_size,
            "modified": int(stat.st_mtime),
            "width": 0,
            "height": 0,
            "duration": 0,
            "taken_at": int(stat.st_mtime),
            "camera": "",
            "subtitles": "",
            "indexed_at": int(time.time()),
        }
        try:
            if kind == "image" and Image is not None:
                with Image.open(full_path) as im:
                    orientation = 1
                    raw_exif = None
                    try:
                        raw_exif = im.getexif()
                        orientation = int(raw_exif.get(274) or 1)
                    except Exception:
                        raw_exif = None
                    width, height = im.size
                    if orientation in (5, 6, 7, 8):
                        width, height = height, width
                    item["width"], item["height"] = width, height
                    if raw_exif is not None:
                        item["taken_at"] = parse_exif_datetime(raw_exif) or date_from_name(full_path.name) or item["taken_at"]
                        make = str(raw_exif.get(271) or "").strip()
                        model = str(raw_exif.get(272) or "").strip()
                        item["camera"] = " ".join(x for x in (make, model) if x)
            elif kind in ("video", "audio"):
                meta = probe_media(full_path)
                item.update({k: meta[k] for k in ("width", "height", "duration", "camera")})
                if meta["taken_at"]:
                    item["taken_at"] = meta["taken_at"]
                item["taken_at"] = item["taken_at"] or date_from_name(full_path.name) or item["modified"]
                if kind == "video":
                    item["subtitles"] = subtitle_siblings(full_path)
        except Exception:
            pass
        item["taken_at"] = int(item["taken_at"] or item["modified"])
        self.db.upsert_asset(item)
        return True

    def enqueue(self, rel_path: str) -> None:
        rel = (rel_path or "").strip("/")
        if rel:
            self._queue.put(rel)

    def _drain_queue(self) -> None:
        while True:
            rel = self._queue.get()
            try:
                self.index_file(self.root / rel)
            except Exception:
                pass
            finally:
                self._queue.task_done()

    def _scan_worker(self) -> None:
        started = int(time.time())
        with self._state_lock:
            self._state.update({"scanning": True, "started_at": started, "seen": 0, "indexed": 0, "skipped": 0, "errors": 0})
        seen = indexed = skipped = errors = 0
        try:
            for base, dirs, files in os.walk(self.root):
                dirs[:] = sorted(d for d in dirs if not d.startswith("."))
                for name in sorted(files):
                    if name.startswith("."):
                        continue
                    full = Path(base) / name
                    if self.classify(full) == "file":
                        continue
                    seen += 1
                    try:
                        changed = self.index_file(full)
                        if changed:
                            indexed += 1
                        else:
                            skipped += 1
                    except Exception:
                        errors += 1
                    if seen % 25 == 0:
                        with self._state_lock:
                            self._state.update({"seen": seen, "indexed": indexed, "skipped": skipped, "errors": errors})
            # Prune index entries for files deleted outside the app.
            for rel in self.db.asset_paths():
                if not (self.root / rel).is_file():
                    self.db.remove_prefix(rel)
        finally:
            with self._state_lock:
                self._state.update({
                    "scanning": False,
                    "finished_at": int(time.time()),
                    "last_scan": int(time.time()),
                    "seen": seen,
                    "indexed": indexed,
                    "skipped": skipped,
                    "errors": errors,
                })
            try:
                self._scan_lock.release()
            except RuntimeError:
                pass

    def request_scan(self) -> bool:
        if not self._scan_lock.acquire(blocking=False):
            return False
        threading.Thread(target=self._scan_worker, name="pn-index-scan", daemon=True).start()
        return True

    def clear_thumbs(self) -> int:
        removed = 0
        for base, _dirs, files in os.walk(self.thumbs_root):
            for name in files:
                try:
                    (Path(base) / name).unlink()
                    removed += 1
                except OSError:
                    pass
        return removed
