(function () {
  const BACKEND_KEY = "pn_backend_url";
  const DISCOVERY_KEY = "pn_discovered_backend_url";
  const CONFIG_SEEN_KEY = "pn_last_config_backend";
  const GIST_ID_KEY = "pn_discovery_gist_id";
  const PB_URL_KEY = "pn_pocketbase_url";
  const TOKEN_PREFIX = "pn_auth_token:";
  let lastDiscoveryAt = 0;
  let lastConfigFetchAt = 0;
  let hasExplicitQueryBackend = false;
  let preferSameOrigin = false;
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

  function getBackendUrl() {
    const manual = normalizeBackendUrl(localStorage.getItem(BACKEND_KEY) || "");
    if (manual) return manual;
    if (preferSameOrigin) return "";
    const discovered = normalizeBackendUrl(localStorage.getItem(DISCOVERY_KEY) || "");
    if (discovered) return discovered;
    return getConfiguredDefault();
  }

  function setBackendUrl(raw) {
    const normalized = normalizeBackendUrl(raw);
    if (!normalized) {
      throw new Error("Enter a valid http:// or https:// server address");
    }
    preferSameOrigin = false;
    localStorage.setItem(BACKEND_KEY, normalized);
    return normalized;
  }

  function clearBackendUrl() {
    preferSameOrigin = false;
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

    preferSameOrigin = false;
    lastDiscoveryAt = 0;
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
      const backendMatch = text.match(/"?BACKEND_URL"?\s*:\s*"([^"]*)"/);
      const gistMatch = text.match(/"?DISCOVERY_GIST_ID"?\s*:\s*"([^"]*)"/);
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
    const manual = normalizeBackendUrl(localStorage.getItem(BACKEND_KEY) || "");
    if (!hasExplicitQueryBackend && !manual && (await probeSameOriginBackend(1200))) {
      preferSameOrigin = true;
      localStorage.removeItem(DISCOVERY_KEY);
      return "";
    }
    preferSameOrigin = false;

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
    if (!forceRefresh && getBackendUrl() && now - lastDiscoveryAt < 300000) {
      return getBackendUrl();
    }
    if (forceRefresh && lastDiscoveryAt && now - lastDiscoveryAt < 10000) {
      return getBackendUrl();
    }
    if (inflightDiscovery) return inflightDiscovery;

    inflightDiscovery = (async () => {
      try {
        let parsed = null;
        try {
          const rawRes = await fetch(
            `https://gist.githubusercontent.com/raw/${encodeURIComponent(gistId)}/pocketnode.json?t=${Date.now()}`,
            { cache: "no-store" }
          );
          if (rawRes.ok) {
            parsed = await rawRes.json();
          }
        } catch {
          // Fall back to GitHub Gist API below
        }

        if (!parsed) {
          const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
            cache: "no-store",
            headers: { Accept: "application/vnd.github+json" },
          });
          if (!res.ok) return getBackendUrl();
          const data = await res.json();
          const files = data.files || {};
          const entry = files["pocketnode.json"] || Object.values(files)[0];
          if (entry && entry.content) {
            parsed = JSON.parse(entry.content);
          }
        }

        if (parsed) {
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

  function isLocalHostname(host) {
    return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\]|::1)$/i.test(
      String(host || "").trim()
    );
  }

  function normalizePocketbaseUrl(raw) {
    const val = String(raw || "").trim();
    if (!val) return "";
    const withScheme = /^https?:\/\//i.test(val)
      ? val
      : `${isLocalHostname(val.split("/")[0].split(":")[0]) ? "http" : "https"}://${val}`;
    try {
      const parsed = new URL(withScheme);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
      const cleanPath = parsed.pathname.replace(/\/+$/, "");
      if (!cleanPath || cleanPath === "/_") {
        return `${parsed.origin}/_/`;
      }
      return `${parsed.origin}${parsed.pathname}`;
    } catch {
      return "";
    }
  }

  function getPocketbaseOverride() {
    return normalizePocketbaseUrl(localStorage.getItem(PB_URL_KEY) || "");
  }

  function setPocketbaseOverride(raw) {
    const clean = String(raw || "").trim();
    if (!clean) {
      localStorage.removeItem(PB_URL_KEY);
      return "";
    }
    const normalized = normalizePocketbaseUrl(clean);
    if (!normalized) {
      throw new Error("Enter a valid PocketBase URL (e.g. http://192.168.0.3:8090/_/)");
    }
    localStorage.setItem(PB_URL_KEY, normalized);
    return normalized;
  }

  function pocketbaseUrl(pbInfo = null) {
    if (typeof pbInfo === "string") {
      const clean = pbInfo.startsWith("/") ? pbInfo : `/${pbInfo}`;
      const base = getBackendUrl();
      if (!base) return clean;
      const url = new URL(clean, base);
      const token = getToken();
      if (token && !url.searchParams.has("token")) {
        url.searchParams.set("token", token);
      }
      return url.href;
    }

    const override = getPocketbaseOverride();
    if (override) return override;

    const info = pbInfo && typeof pbInfo === "object" ? pbInfo : {};
    const pbPort = info.port || 8090;
    const activeBase = getBackendUrl() || window.location.origin;
    try {
      const activeParsed = new URL(activeBase);
      if (isLocalHostname(activeParsed.hostname)) {
        const hostFormatted = activeParsed.hostname.includes(":") && !activeParsed.hostname.startsWith("[")
          ? `[${activeParsed.hostname}]`
          : activeParsed.hostname;
        return `http://${hostFormatted}:${pbPort}/_/`;
      }
    } catch {
      // Ignore URL parse error
    }

    if (!info.reachable && info.direct_url) {
      return info.direct_url;
    }

    const proxyPath = info.proxy_path || "/pb/_/";
    const clean = proxyPath.startsWith("/") ? proxyPath : `/${proxyPath}`;
    const base = getBackendUrl();
    if (!base) return clean;
    const url = new URL(clean, base);
    const token = getToken();
    if (token && !url.searchParams.has("token")) {
      url.searchParams.set("token", token);
    }
    return url.href;
  }

  function getCsrfToken() {
    const raw = document.cookie || "";
    for (const part of raw.split(";")) {
      const idx = part.indexOf("=");
      if (idx === -1) continue;
      if (part.slice(0, idx).trim() === "pn_csrf") {
        try {
          return decodeURIComponent(part.slice(idx + 1).trim());
        } catch {
          return part.slice(idx + 1).trim();
        }
      }
    }
    return "";
  }

  function authHeaders() {
    const headers = {};
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (getBackendUrl()) {
      headers["ngrok-skip-browser-warning"] = "1";
    } else {
      const csrf = getCsrfToken();
      if (csrf) {
        headers["X-CSRF-Token"] = csrf;
      }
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

  function uploadBatch(fileList, { buildUrl, concurrency = 3, onProgress, onUnauthorized } = {}) {
    const files = Array.from(fileList || []);
    const activeXhrs = new Set();
    let canceled = false;
    let nextIdx = 0;
    let completed = 0;
    let uploaded = 0;
    const errors = [];
    const totalBytes = files.reduce((sum, f) => sum + (f.size || 0), 0);
    const loadedByIndex = new Array(files.length).fill(0);

    function emitProgress(activeName) {
      if (typeof onProgress !== "function") return;
      const loadedBytes = loadedByIndex.reduce((a, b) => a + b, 0);
      const pct = totalBytes > 0
        ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100))
        : files.length > 0
        ? Math.round((completed / files.length) * 100)
        : 100;
      onProgress({
        total: files.length,
        completed,
        uploaded,
        failed: errors.length,
        activeCount: activeXhrs.size,
        activeName: activeName || "",
        loadedBytes,
        totalBytes,
        pct,
      });
    }

    function sendOne(file, index) {
      return new Promise((resolve) => {
        if (canceled) {
          resolve();
          return;
        }
        const xhr = new XMLHttpRequest();
        activeXhrs.add(xhr);
        xhr.open("POST", buildUrl(file));
        xhr.withCredentials = !getBackendUrl();
        for (const [k, v] of Object.entries(authHeaders())) {
          xhr.setRequestHeader(k, v);
        }

        xhr.upload.addEventListener("progress", (e) => {
          if (!e.lengthComputable) return;
          loadedByIndex[index] = Math.min(file.size || e.total, e.loaded);
          emitProgress(file.name);
        });

        xhr.addEventListener("load", () => {
          activeXhrs.delete(xhr);
          if (xhr.status === 401) {
            canceled = true;
            for (const x of activeXhrs) x.abort();
            if (typeof onUnauthorized === "function") onUnauthorized();
            resolve();
            return;
          }
          if (xhr.status >= 200 && xhr.status < 300) {
            loadedByIndex[index] = file.size || loadedByIndex[index];
            uploaded += 1;
          } else {
            let msg = `HTTP ${xhr.status}`;
            try {
              const parsed = JSON.parse(xhr.responseText || "{}");
              if (parsed.error) msg = parsed.error;
            } catch {
              if (xhr.responseText) msg = xhr.responseText;
            }
            errors.push({ file: file.name, error: msg });
          }
          completed += 1;
          emitProgress(file.name);
          resolve();
        });

        xhr.addEventListener("abort", () => {
          activeXhrs.delete(xhr);
          resolve();
        });

        xhr.addEventListener("error", () => {
          activeXhrs.delete(xhr);
          errors.push({ file: file.name, error: "Network error" });
          completed += 1;
          emitProgress(file.name);
          resolve();
        });

        emitProgress(file.name);
        xhr.send(file);
      });
    }

    const promise = (async () => {
      if (!files.length) return { total: 0, uploaded: 0, failed: 0, canceled: false, errors: [] };
      const workers = Array.from({ length: Math.min(concurrency, files.length) }, async () => {
        while (!canceled) {
          const idx = nextIdx++;
          if (idx >= files.length) break;
          await sendOne(files[idx], idx);
        }
      });
      await Promise.all(workers);
      return { total: files.length, uploaded, failed: errors.length, canceled, errors };
    })();

    return {
      promise,
      cancel() {
        canceled = true;
        for (const xhr of Array.from(activeXhrs)) {
          xhr.abort();
        }
      },
    };
  }

  let deferredInstallPrompt = null;

  function syncInstallButtons() {
    const canInstall = Boolean(deferredInstallPrompt);
    document.querySelectorAll("[data-pwa-install]").forEach((btn) => {
      btn.hidden = !canInstall;
    });
  }

  async function promptInstall() {
    if (!deferredInstallPrompt) return false;
    const evt = deferredInstallPrompt;
    deferredInstallPrompt = null;
    syncInstallButtons();
    try {
      await evt.prompt();
      const choice = await evt.userChoice;
      return choice && choice.outcome === "accepted";
    } catch {
      return false;
    }
  }

  function initPwa() {
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      syncInstallButtons();
    });
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      syncInstallButtons();
    });
    document.addEventListener("DOMContentLoaded", () => {
      document.querySelectorAll("[data-pwa-install]").forEach((btn) => {
        btn.addEventListener("click", () => promptInstall());
      });
      syncInstallButtons();
    });
  }

  initPwa();

  window.PocketAPI = {
    normalizeBackendUrl,
    getBackendUrl,
    getDiscoveryGistId,
    setBackendUrl,
    clearBackendUrl,
    applyConnectionInput,
    probeBackend,
    probeSameOriginBackend,
    ensureBackendReady,
    setToken,
    clearToken,
    apiUrl,
    mediaUrl,
    transcodeUrl,
    pocketbaseUrl,
    getPocketbaseOverride,
    setPocketbaseOverride,
    apiFetch,
    uploadBatch,
    promptInstall,
  };
})();
