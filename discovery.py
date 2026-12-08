"""Optional GitHub Gist discovery helper so Render users auto-find the active mobile server."""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request


def publish_discovery_url(backend_url: str, gist_id: str = "", token: str = "") -> tuple[bool, str]:
    """Update pocketnode.json in a public GitHub Gist with the current backend_url."""
    clean_url = backend_url.strip().rstrip("/")
    gid = (gist_id or os.environ.get("DISCOVERY_GIST_ID", "")).strip()
    tok = (token or os.environ.get("GITHUB_GIST_TOKEN", "")).strip()
    if not clean_url:
        return False, "Backend URL is empty"
    if not gid or not tok:
        return False, "DISCOVERY_GIST_ID or GITHUB_GIST_TOKEN not set"

    payload = json.dumps(
        {
            "files": {
                "pocketnode.json": {
                    "content": json.dumps(
                        {
                            "backend_url": clean_url,
                            "updated_at": int(time.time()),
                        },
                        indent=2,
                    )
                }
            }
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        f"https://api.github.com/gists/{gid}",
        data=payload,
        method="PATCH",
        headers={
            "Authorization": f"Bearer {tok}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "PocketNode-Supervisor",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            if 200 <= resp.status < 300:
                return True, clean_url
            return False, f"GitHub API HTTP {resp.status}"
    except urllib.error.HTTPError as exc:
        return False, f"GitHub API HTTP {exc.code}"
    except Exception as exc:
        return False, str(exc)
