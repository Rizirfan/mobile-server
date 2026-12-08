(function () {
  const BACKEND_KEY = "pn_backend_url";
  const TOKEN_PREFIX = "pn_auth_token:";

  function normalizeBackendUrl(raw) {
    let val = String(raw || "").trim();
    if (!val) return "";
    if (!/^https?:\/\//i.test(val)) {
      const isLocal = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i.test(val);
      val = `${isLocal ? "http" : "https"}://${val}`;
    }
    try {
      const parsed = new URL(val);
      const cleanPath = parsed.pathname.replace(/\/+$/, "");
      return `${parsed.origin}${cleanPath}`;
    } catch {
      return "";
    }
  }

  function applyQueryOverride() {
    try {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get("backend");
      if (raw === null) return;
      if (raw.trim() === "" || raw.trim().toLowerCase() === "local" || raw.trim().toLowerCase() === "reset") {
        localStorage.removeItem(BACKEND_KEY);
      } else {
        const normalized = normalizeBackendUrl(raw);
        if (normalized) localStorage.setItem(BACKEND_KEY, normalized);
      }
    } catch {
      // Ignore invalid URL query
    }
  }

  applyQueryOverride();

  function getConfiguredDefault() {
    const cfg = window.POCKETNODE_CONFIG || {};
    return normalizeBackendUrl(cfg.BACKEND_URL || "");
  }

  function getBackendUrl() {
    const stored = normalizeBackendUrl(localStorage.getItem(BACKEND_KEY) || "");
    return stored || getConfiguredDefault();
  }

  function hasCustomBackendUrl() {
    return Boolean(normalizeBackendUrl(localStorage.getItem(BACKEND_KEY) || ""));
  }

  function setBackendUrl(raw) {
    const normalized = normalizeBackendUrl(raw);
    if (!normalized) {
      throw new Error("Enter a valid http:// or https:// backend URL");
    }
    localStorage.setItem(BACKEND_KEY, normalized);
    return normalized;
  }

  function clearBackendUrl() {
    localStorage.removeItem(BACKEND_KEY);
  }

  function tokenStorageKey() {
    return `${TOKEN_PREFIX}${getBackendUrl() || "local"}`;
  }

  function getToken() {
    return localStorage.getItem(tokenStorageKey()) || "";
  }

  function setToken(token) {
    if (token) {
      localStorage.setItem(tokenStorageKey(), token);
    }
  }

  function clearToken() {
    localStorage.removeItem(tokenStorageKey());
  }

  function apiUrl(path) {
    const base = getBackendUrl();
    const clean = path.startsWith("/") ? path : `/${path}`;
    return base ? `${base}${clean}` : clean;
  }

  function mediaUrl(path, extraParams = {}) {
    const base = getBackendUrl() || window.location.origin;
    const url = new URL(path, base);
    const token = getToken();
    if (token && !url.searchParams.has("token")) {
      url.searchParams.set("token", token);
    }
    for (const [k, v] of Object.entries(extraParams)) {
      if (v !== undefined && v !== null) {
        url.searchParams.set(k, String(v));
      }
    }
    return getBackendUrl() ? url.href : `${url.pathname}${url.search}`;
  }

  function transcodeUrl(urlOrPath) {
    const base = getBackendUrl() || window.location.origin;
    const url = new URL(urlOrPath, base);
    url.pathname = url.pathname.replace(/^\/media\//, "/stream/");
    const token = getToken();
    if (token && !url.searchParams.has("token")) {
      url.searchParams.set("token", token);
    }
    return getBackendUrl() ? url.href : `${url.pathname}${url.search}`;
  }

  function authHeaders() {
    const headers = {};
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (getBackendUrl()) {
      headers["ngrok-skip-browser-warning"] = "1";
    }
    return headers;
  }

  function apiFetch(path, options = {}) {
    const headers = {
      ...authHeaders(),
      ...(options.headers || {}),
    };
    const isCrossOrigin = Boolean(getBackendUrl());
    return fetch(apiUrl(path), {
      ...options,
      headers,
      cache: options.cache || "no-store",
      credentials: options.credentials || (isCrossOrigin ? "omit" : "same-origin"),
    });
  }

  window.PocketAPI = {
    normalizeBackendUrl,
    getBackendUrl,
    getConfiguredDefault,
    hasCustomBackendUrl,
    setBackendUrl,
    clearBackendUrl,
    getToken,
    setToken,
    clearToken,
    apiUrl,
    mediaUrl,
    transcodeUrl,
    authHeaders,
    apiFetch,
  };
})();
