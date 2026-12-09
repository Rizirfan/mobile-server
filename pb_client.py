"""Shared zero-dependency PocketBase HTTP client for PocketNode."""

from __future__ import annotations

import json
import threading
import time
import urllib.error
import urllib.parse
import urllib.request


def sanitize_pb_url(raw_url: str) -> str:
    """Strip credentials, query, and fragment from a PocketBase URL."""
    parsed = urllib.parse.urlsplit(raw_url.strip().rstrip("/"))
    netloc = parsed.hostname or ""
    if parsed.port:
        netloc = f"{netloc}:{parsed.port}"
    return urllib.parse.urlunsplit((parsed.scheme, netloc, parsed.path, "", ""))


def escape_pb_filter(value: str) -> str:
    """Escape a string literal for PocketBase filter expressions."""
    return value.replace("\\", "\\\\").replace("'", "\\'")


class PocketBaseClient:
    """Thread-safe PocketBase REST client with superuser auth and collection setup."""

    def __init__(
        self,
        url: str,
        admin_email: str,
        admin_password: str,
        *,
        timeout: float = 10.0,
    ) -> None:
        clean = url.strip().rstrip("/")
        if not clean:
            raise ValueError("PocketBase URL is required")
        self.safe_url = sanitize_pb_url(clean)
        self.base_url = self.safe_url
        self.admin_email = admin_email.strip()
        self.admin_password = admin_password
        self.timeout = timeout
        self._auth_lock = threading.RLock()
        self._token = ""
        self.authenticate()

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
            "User-Agent": "PocketNode-Client",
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

    def authenticate(self) -> None:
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

    def request(self, method: str, path: str, payload: dict | None = None) -> tuple[int, dict]:
        with self._auth_lock:
            token = self._token
        status, data = self._http_json(
            method,
            path,
            payload,
            headers={"Authorization": f"Bearer {token}"} if token else None,
        )
        if status in {401, 403}:
            self.authenticate()
            with self._auth_lock:
                token = self._token
            status, data = self._http_json(
                method,
                path,
                payload,
                headers={"Authorization": f"Bearer {token}"} if token else None,
            )
        return status, data

    def ensure_collection(
        self,
        name: str,
        fields: list[dict],
        *,
        indexes: list[str] | None = None,
    ) -> None:
        encoded = urllib.parse.quote(name, safe="")
        status, existing = self.request("GET", f"/api/collections/{encoded}")
        if status == 200:
            existing_fields = existing.get("fields") or existing.get("schema") or []
            desired_max = {
                f["name"]: int(f["max"])
                for f in fields
                if isinstance(f, dict) and f.get("type") == "text" and f.get("max")
            }
            needs_patch = False
            for ef in existing_fields:
                if not isinstance(ef, dict):
                    continue
                target_max = desired_max.get(ef.get("name"), 0)
                if target_max and int(ef.get("max") or 0) < target_max:
                    ef["max"] = target_max
                    needs_patch = True
            if needs_patch:
                key = "fields" if "fields" in existing else "schema"
                self.request("PATCH", f"/api/collections/{encoded}", {key: existing_fields})
            return
        if status != 404:
            raise RuntimeError(f"PocketBase collection check failed for '{name}' (HTTP {status})")

        base_spec = {
            "name": name,
            "type": "base",
            "listRule": None,
            "viewRule": None,
            "createRule": None,
            "updateRule": None,
            "deleteRule": None,
            "indexes": indexes or [],
        }
        status, data = self.request("POST", "/api/collections", {**base_spec, "fields": fields})
        if status in {200, 201}:
            return

        status2, data2 = self.request("POST", "/api/collections", {**base_spec, "schema": fields})
        if status2 not in {200, 201}:
            msg = data2.get("message") or data.get("message") or f"HTTP {status2}"
            raise RuntimeError(f"Could not create PocketBase collection '{name}': {msg}")

    def records_path(self, collection: str, params: dict[str, str | int] | None = None) -> str:
        encoded = urllib.parse.quote(collection, safe="")
        base = f"/api/collections/{encoded}/records"
        if not params:
            return base
        return f"{base}?{urllib.parse.urlencode(params)}"

    def find_first(self, collection: str, filter_expr: str, fields: str = "") -> dict | None:
        params: dict[str, str | int] = {"filter": filter_expr, "perPage": 1, "skipTotal": 1}
        if fields:
            params["fields"] = fields
        status, data = self.request("GET", self.records_path(collection, params))
        if status != 200:
            raise RuntimeError(data.get("message") or f"PocketBase query failed (HTTP {status})")
        items = data.get("items") or []
        return items[0] if items else None

    def iter_records(
        self,
        collection: str,
        *,
        filter_expr: str = "",
        fields: str = "",
        sort: str = "",
        per_page: int = 200,
    ) -> list[dict]:
        collected: list[dict] = []
        page = 1
        while True:
            params: dict[str, str | int] = {"page": page, "perPage": per_page}
            if filter_expr:
                params["filter"] = filter_expr
            if fields:
                params["fields"] = fields
            if sort:
                params["sort"] = sort
            status, data = self.request("GET", self.records_path(collection, params))
            if status != 200:
                raise RuntimeError(data.get("message") or f"PocketBase list failed (HTTP {status})")
            items = data.get("items") or []
            collected.extend(items)
            total_pages = int(data.get("totalPages") or 1)
            if page >= total_pages or not items:
                break
            page += 1
        return collected

    def count_records(self, collection: str, filter_expr: str = "") -> int:
        params: dict[str, str | int] = {"page": 1, "perPage": 1, "fields": "id"}
        if filter_expr:
            params["filter"] = filter_expr
        status, data = self.request("GET", self.records_path(collection, params))
        if status != 200:
            raise RuntimeError(data.get("message") or f"PocketBase count failed (HTTP {status})")
        return int(data.get("totalItems") or 0)

    def create_record(self, collection: str, payload: dict) -> tuple[int, dict]:
        return self.request("POST", self.records_path(collection), payload)

    def update_record(self, collection: str, record_id: str, payload: dict) -> tuple[int, dict]:
        encoded_col = urllib.parse.quote(collection, safe="")
        encoded_id = urllib.parse.quote(str(record_id), safe="")
        return self.request("PATCH", f"/api/collections/{encoded_col}/records/{encoded_id}", payload)

    def delete_record(self, collection: str, record_id: str) -> bool:
        encoded_col = urllib.parse.quote(collection, safe="")
        encoded_id = urllib.parse.quote(str(record_id), safe="")
        status, _ = self.request("DELETE", f"/api/collections/{encoded_col}/records/{encoded_id}")
        return status in {200, 204}


def open_pocketbase_client(
    pb_url: str,
    pb_email: str,
    pb_password: str,
    *,
    connect_retries: int = 4,
    retry_delay: float = 0.5,
) -> PocketBaseClient:
    """Connect and authenticate a PocketBaseClient with startup retries."""
    last_exc: Exception | None = None
    attempts = max(1, int(connect_retries))
    for attempt in range(attempts):
        try:
            return PocketBaseClient(pb_url, pb_email, pb_password)
        except Exception as exc:
            last_exc = exc
            if attempt + 1 < attempts:
                time.sleep(retry_delay)
    assert last_exc is not None
    raise last_exc

