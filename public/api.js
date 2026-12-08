(function () {
  const BACKEND_KEY = "pn_backend_url";
  const DISCOVERY_KEY = "pn_discovered_backend_url";
  const CONFIG_SEEN_KEY = "pn_last_config_backend";
  const GIST_ID_KEY = "pn_discovery_gist_id";
  const TOKEN_PREFIX = "pn_auth_token:";
  let lastDiscoveryAt = 0;
  let lastConfigFetchAt = 0;
  let hasExplicitQueryBackend = false;
  let inflightDiscovery = null;

  function normalizeBackendUrl(raw) {
    let val = String(raw || "").trim();
    if (!val) return "";
    const schemeMatch = val.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):(.*)$/);
    if (schemeMatch && !/^https?:\/\//i.test(val) && !/^\d+$/.test(schemeMatch[2])) {
      // Reject javascript:, ftp:, mailto:, etc. but keep host:port.
      return "";
    }
    if (!/^https?:\/\//i.test(val)) {
      const isLocal = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i.test(val);
      val = `${isLocal ? "http" : "https"}://${val}`;
    }
    try {
      const parsed = new URL(val);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      if (parsed.username || parsed.password) return "";
      if (parsed.search || parsed.hash) return "";
      const cleanPath = parsed.pathname.replace(/\/+$/, "");
      return `${parsed.origin}${cleanPath}`;
    } catch {
      return "";
    }
  }

  function applyQueryOverride() {
    try {
      const params = new URLSearchParams(window.location.search);
      const rawGist = params.get("gist");
      if (rawGist !== null) {
        const cleanGist = rawGist.trim();
        if (cleanGist) localStorage.setItem(GIST_ID_KEY, cleanGist);
        else localStorage.removeItem(GIST_ID_KEY);
      }

      const raw = params.get("backend");
      if (raw === null) return;
      if (raw.trim() === "" || raw.trim().toLowerCase() === "local" || raw.trim().toLowerCase() === "reset") {
        localStorage.removeItem(BACKEND_KEY);
        localStorage.removeItem(DISCOVERY_KEY);
      } else {
        const normalized = normalizeBackendUrl(raw);
        if (normalized) {
          localStorage.setItem(BACKEND_KEY, normalized);
          hasExplicitQueryBackend = true;
        }
      }
    } catch {
      // Ignore invalid URL query
    }
  }

  function syncConfiguredDefault() {
    const freshDefault = getConfiguredDefault();
    if (!freshDefault) return;
    const prevSeen = normalizeBackendUrl(localStorage.getItem(CONFIG_SEEN_KEY) || "");
    if (freshDefault !== prevSeen) {
      localStorage.setItem(CONFIG_SEEN_KEY, freshDefault);
      if (!hasExplicitQueryBackend) {
        localStorage.removeItem(BACKEND_KEY);
      }
    }
  }

  applyQueryOverride();
  syncConfiguredDefault();

  function getConfiguredDefault() {
    const cfg = window.POCKETNODE_CONFIG || {};
    return normalizeBackendUrl(cfg.BACKEND_URL || "");
  }

  function getDiscoveryGistId() {
    const cfg = window.POCKETNODE_CONFIG || {};
    return String(localStorage.getItem(GIST_ID_KEY) || cfg.DISCOVERY_GIST_ID || "").trim();
  }

  function setDiscoveryGistId(gistId) {
    const clean = String(gistId || "").trim();
    if (clean) localStorage.setItem(GIST_ID_KEY, clean);
    else localStorage.removeItem(GIST_ID_KEY);
  }

  function getBackendUrl() {
    const manual = normalizeBackendUrl(localStorage.getItem(BACKEND_KEY) || "");
    if (manual) return manual;
    const discovered = normalizeBackendUrl(localStorage.getItem(DISCOVERY_KEY) || "");
    if (discovered) return discovered;
    return getConfiguredDefault();
  }

  function hasCustomBackendUrl() {
    return Boolean(normalizeBackendUrl(localStorage.getItem(BACKEND_KEY) || ""));
  }

  function setBackendUrl(raw) {
    const normalized = normalizeBackendUrl(raw);
    if (!normalized) {
      throw new Error("Enter a valid http:// or https:// server address");
    }
    localStorage.setItem(BACKEND_KEY, normalized);
    return normalized;
  }

  function clearBackendUrl() {
    localStorage.removeItem(BACKEND_KEY);
    localStorage.removeItem(DISCOVERY_KEY);
  }

  function extractConnection(raw) {
    const value = String(raw || "").trim();
    if (!value) return { backendUrl: "", gistId: "" };

    // A full app link such as https://site/?backend=... or https://site/?gist=...
    try {
      const parsed = new URL(value);
      const hasBackend = parsed.searchParams.has("backend");
      const hasGist = parsed.searchParams.has("gist") || parsed.searchParams.has("code");
      if (hasBackend || hasGist) {
        return {
          backendUrl: normalizeBackendUrl(parsed.searchParams.get("backend") || ""),
          gistId: String(
            parsed.searchParams.get("gist") || parsed.searchParams.get("code") || ""
          ).trim(),
        };
      }
    } catch {
      // Not a full URL; fall through to address/code handling
    }

    // A bare discovery code (GitHub Gist ID)
    if (/^[a-f0-9]{16,64}$/i.test(value)) {
      return { backendUrl: "", gistId: value };
    }

    return { backendUrl: normalizeBackendUrl(value), gistId: "" };
  }

  function applyConnectionInput(raw) {
    const { backendUrl, gistId } = extractConnection(raw);
    if (!backendUrl && !gistId) {
      throw new Error("Enter a valid server address or code");
    }

    if (gistId) {
      localStorage.setItem(GIST_ID_KEY, gistId);
    }
    if (backendUrl) {
      localStorage.setItem(BACKEND_KEY, backendUrl);
      hasExplicitQueryBackend = true;
    } else {
      // A code resolves to the live address through discovery.
      localStorage.removeItem(BACKEND_KEY);
      localStorage.removeItem(DISCOVERY_KEY);
      hasExplicitQueryBackend = false;
    }

    return { backendUrl, gistId };
  }

  async function probeBackend(raw, timeoutMs = 7000) {
    const base = normalizeBackendUrl(raw || getBackendUrl());
    if (!base) return { ok: false, error: "No server address set" };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}/api/status`, {
        cache: "no-store",
        signal: controller.signal,
        credentials: "omit",
        headers: { Accept: "application/json", "ngrok-skip-browser-warning": "1" },
      });
      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("application/json")) {
        return { ok: false, error: `Server replied with ${res.status}` };
      }
      const data = await res.json().catch(() => ({}));
      if (data.status !== "online") {
        return { ok: false, error: "Server is not reporting online" };
      }
      return { ok: true, data };
    } catch (err) {
      const timedOut = err && err.name === "AbortError";
      return { ok: false, error: timedOut ? "Connection timed out" : "Could not reach the server" };
    } finally {
      clearTimeout(timer);
    }
  }

  async function probeSameOriginBackend(timeoutMs = 2500) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`/api/status?t=${Date.now()}`, {
        cache: "no-store",
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      clearTimeout(timer);
      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("application/json")) return false;
      const data = await res.json().catch(() => ({}));
      return Boolean(data && data.status === "online");
    } catch {
      return false;
    }
  }

  async function refreshConfigScript() {
    try {
      const res = await fetch(`/config.js?t=${Date.now()}`, { cache: "no-store" });
      if (!res.ok) return;
      const text = await res.text();
      const backendMatch = text.match(/BACKEND_URL\s*:\s*"([^"]*)"/);
      const gistMatch = text.match(/DISCOVERY_GIST_ID\s*:\s*"([^"]*)"/);
      const currentCfg = window.POCKETNODE_CONFIG || {};
      window.POCKETNODE_CONFIG = {
        ...currentCfg,
        BACKEND_URL: backendMatch ? backendMatch[1] : currentCfg.BACKEND_URL || "",
        DISCOVERY_GIST_ID: gistMatch ? gistMatch[1] : currentCfg.DISCOVERY_GIST_ID || "",
      };
      lastConfigFetchAt = Date.now();
      syncConfiguredDefault();
    } catch {
      // Ignore network errors while reloading config.js
    }
  }

  async function ensureBackendReady(forceRefresh = false) {
    if (forceRefresh || !lastConfigFetchAt || !getBackendUrl() || Date.now() - lastConfigFetchAt > 15000) {
      await refreshConfigScript();
      const freshDefault = getConfiguredDefault();
      const currentManual = normalizeBackendUrl(localStorage.getItem(BACKEND_KEY) || "");
      if (forceRefresh && freshDefault && currentManual && freshDefault !== currentManual && !hasExplicitQueryBackend) {
        localStorage.removeItem(BACKEND_KEY);
      }
    }

    const gistId = getDiscoveryGistId();
    if (!gistId) return getBackendUrl();

    const now = Date.now();
    if (!forceRefresh && getBackendUrl() && now - lastDiscoveryAt < 20000) {
      return getBackendUrl();
    }
    if (inflightDiscovery) return inflightDiscovery;

    inflightDiscovery = (async () => {
      try {
        const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
          cache: "no-store",
          headers: { Accept: "application/vnd.github+json" },
        });
        if (!res.ok) return getBackendUrl();
        const data = await res.json();
        const files = data.files || {};
        const entry = files["pocketnode.json"] || Object.values(files)[0];
        if (entry && entry.content) {
          const parsed = JSON.parse(entry.content);
          const discovered = normalizeBackendUrl(parsed.backend_url || "");
          if (discovered) {
            const prevDiscovered = normalizeBackendUrl(localStorage.getItem(DISCOVERY_KEY) || "");
            localStorage.setItem(DISCOVERY_KEY, discovered);
            if (!hasExplicitQueryBackend && (forceRefresh || discovered !== prevDiscovered)) {
              localStorage.removeItem(BACKEND_KEY);
            }
            lastDiscoveryAt = Date.now();
          }
        }
      } catch {
        // Keep existing cached URL if GitHub Gist is unreachable
      } finally {
        inflightDiscovery = null;
      }
      return getBackendUrl();
    })();

    return inflightDiscovery;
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
    getDiscoveryGistId,
    setDiscoveryGistId,
    hasCustomBackendUrl,
    setBackendUrl,
    clearBackendUrl,
    extractConnection,
    applyConnectionInput,
    probeBackend,
    probeSameOriginBackend,
    ensureBackendReady,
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
