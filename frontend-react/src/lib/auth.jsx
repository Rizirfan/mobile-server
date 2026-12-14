import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

const TOKEN_KEY = "pn_token";
const BACKEND_KEY = "pn_backend_url";

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function getBackendBase() {
  const saved = (localStorage.getItem(BACKEND_KEY) || "").trim().replace(/\/+$/, "");
  if (saved) return saved;
  const cfg = typeof window !== "undefined" ? window.POCKETNODE_CONFIG : null;
  return (cfg?.BACKEND_URL || "").trim().replace(/\/+$/, "");
}

export function getCookie(name) {
  const prefix = `${name}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return "";
}

export function resolveUrl(path) {
  const base = getBackendBase();
  if (!base) return path;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function mediaUrl(relPath, { download = false } = {}) {
  const encoded = relPath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  const params = new URLSearchParams();
  if (download) params.set("download", "1");
  const token = getAuthToken();
  if (token) {
    params.set("token", token);
  }
  const qs = params.toString();
  return resolveUrl(`/media/${encoded}${qs ? `?${qs}` : ""}`);
}

export function thumbUrl(relPath, width = 480, modified = 0) {
  const encoded = relPath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  const params = new URLSearchParams({
    w: String(width),
    v: String(modified || 0),
  });
  const token = getAuthToken();
  if (token) {
    params.set("token", token);
  }
  return resolveUrl(`/thumb/${encoded}?${params.toString()}`);
}

export async function apiFetch(path, options = {}) {
  const token = getAuthToken();
  const headers = { ...(options.headers || {}) };
  const isBinaryBody =
    options.body instanceof Blob ||
    options.body instanceof ArrayBuffer ||
    ArrayBuffer.isView(options.body);

  if (options.body && typeof options.body === "string" && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  } else if (!isBinaryBody && options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  if (token && !headers["Authorization"]) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const method = (options.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    const csrf = getCookie("pn_csrf");
    if (csrf && !headers["X-CSRF-Token"]) {
      headers["X-CSRF-Token"] = csrf;
    }
  }

  const url = resolveUrl(path);
  return fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });
}

export async function apiJson(path, options = {}) {
  const res = await apiFetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

const DEFAULT_POLICY = {
  read: true,
  write: true,
  update: true,
  music_read_only: true,
};

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({
    loading: true,
    authenticated: false,
    user: null,
    role: null,
    allowRegistration: false,
    policy: DEFAULT_POLICY,
    cloudPolicy: { read: true, write: true, update: true },
  });

  const refresh = useCallback(async () => {
    try {
      const data = await apiJson("/api/auth/me");
      setState({
        loading: false,
        authenticated: Boolean(data.authenticated),
        user: data.user || null,
        role: data.role || null,
        allowRegistration: Boolean(data.allow_registration),
        policy: data.policy || DEFAULT_POLICY,
        cloudPolicy: data.cloud_policy || { read: true, write: true, update: true },
      });
      return data;
    } catch {
      setState({
        loading: false,
        authenticated: false,
        user: null,
        role: null,
        allowRegistration: false,
        policy: DEFAULT_POLICY,
        cloudPolicy: { read: true, write: true, update: true },
      });
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = useCallback(
    async (username, password) => {
      const data = await apiJson("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      if (data.token) {
        setAuthToken(data.token);
      }
      await refresh();
      return data;
    },
    [refresh]
  );

  const register = useCallback(
    async (username, password, confirmPassword) => {
      const data = await apiJson("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          username,
          password,
          confirm_password: confirmPassword,
        }),
      });
      if (data.token) {
        setAuthToken(data.token);
      }
      await refresh();
      return data;
    },
    [refresh]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST", body: "{}" });
    } catch {
      // ignore network errors on logout
    }
    setAuthToken(null);
    setState((prev) => ({
      ...prev,
      authenticated: false,
      user: null,
      role: null,
      policy: DEFAULT_POLICY,
    }));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ...state,
        isAdmin: state.role === "admin",
        login,
        register,
        logout,
        refresh,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
