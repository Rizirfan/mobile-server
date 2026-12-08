const els = {
  badge: document.getElementById("admin-badge"),
  subtitle: document.getElementById("admin-subtitle"),
  regBadge: document.getElementById("admin-reg-badge"),
  statusJson: document.getElementById("adm-status-json"),
  status: document.getElementById("adm-status"),
  uptime: document.getElementById("adm-uptime"),
  storage: document.getElementById("adm-storage"),
  arch: document.getElementById("adm-arch"),
  host: document.getElementById("adm-host"),
  port: document.getElementById("adm-port"),
  version: document.getElementById("adm-version"),
  storagePct: document.getElementById("adm-storage-pct"),
  storageBar: document.getElementById("adm-storage-bar"),
  storageDetail: document.getElementById("adm-storage-detail"),
  mediaRoot: document.getElementById("adm-media-root"),
  rootPreview: document.getElementById("adm-root-preview"),
  discoveryHint: document.getElementById("adm-discovery-hint"),
  discoveryBadge: document.getElementById("adm-discovery-badge"),
  serverForm: document.getElementById("adm-server-form"),
  serverUrlInput: document.getElementById("adm-server-url-input"),
  publishBtn: document.getElementById("adm-publish-btn"),
  copyLinkBtn: document.getElementById("adm-copy-link-btn"),
  usersCountBadge: document.getElementById("users-count-badge"),
  userList: document.getElementById("admin-user-list"),
  usersEmpty: document.getElementById("admin-users-empty"),
  refreshBtn: document.getElementById("admin-refresh"),
  logoutBtn: document.getElementById("admin-logout"),
  deleteModal: document.getElementById("user-delete-modal"),
  deleteBg: document.getElementById("user-delete-bg"),
  deleteDesc: document.getElementById("user-delete-desc"),
  deleteCancel: document.getElementById("user-delete-cancel"),
  deleteConfirm: document.getElementById("user-delete-confirm"),
  toastStack: document.getElementById("toast-stack"),
};

let pendingDeleteUsername = null;

function showToast(message, type = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  els.toastStack.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}

function formatUptime(seconds) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatTime(ts) {
  if (!ts) return "Never";
  return new Date(ts * 1000).toLocaleString();
}

function openDeleteModal(username) {
  pendingDeleteUsername = username;
  els.deleteDesc.textContent = `Account "${username}" will be permanently removed from the server database.`;
  els.deleteModal.hidden = false;
  els.deleteConfirm.focus();
}

function closeDeleteModal() {
  pendingDeleteUsername = null;
  els.deleteModal.hidden = true;
}

async function setUserRole(username, nextRole) {
  const res = await PocketAPI.apiFetch("/api/admin/users/role", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, role: nextRole }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) {
    showToast(`Updated ${username} to ${nextRole}`, "success");
    await loadAdminOverview();
  } else {
    showToast(data.error || "Could not update role", "error");
  }
}

function renderUsers(data) {
  const dbUsers = data.users || [];
  const totalCount = dbUsers.length + 1;
  els.usersCountBadge.textContent = `${totalCount} ${totalCount === 1 ? "account" : "accounts"}`;
  els.userList.innerHTML = "";
  els.usersEmpty.hidden = dbUsers.length > 0;

  const primaryRow = document.createElement("div");
  primaryRow.className = "admin-user-row";
  primaryRow.innerHTML = `
    <div class="admin-user-info">
      <div class="admin-user-top">
        <strong></strong>
        <span class="badge online">Primary Admin (.env)</span>
      </div>
      <span class="media-size">Root mobile server account configured via .env</span>
    </div>
  `;
  primaryRow.querySelector("strong").textContent = data.primary_admin;
  els.userList.appendChild(primaryRow);

  for (const user of dbUsers) {
    const row = document.createElement("div");
    row.className = "admin-user-row";

    const info = document.createElement("div");
    info.className = "admin-user-info";

    const top = document.createElement("div");
    top.className = "admin-user-top";
    const nameEl = document.createElement("strong");
    nameEl.textContent = user.username;
    const roleEl = document.createElement("span");
    roleEl.className = `badge ${user.role === "admin" ? "online" : ""}`;
    roleEl.textContent = user.role;
    top.append(nameEl, roleEl);

    const meta = document.createElement("span");
    meta.className = "media-size";
    meta.textContent = `Joined: ${formatTime(user.created_at)} · Last login: ${formatTime(user.last_login_at)}`;
    info.append(top, meta);

    const actions = document.createElement("div");
    actions.className = "admin-user-actions";

    const isSelf = user.username.toLowerCase() === String(data.admin_user || "").toLowerCase();
    const nextRole = user.role === "admin" ? "user" : "admin";
    const roleBtn = document.createElement("button");
    roleBtn.type = "button";
    roleBtn.className = "btn secondary small";
    roleBtn.textContent = user.role === "admin" ? "Make User" : "Make Admin";
    roleBtn.disabled = isSelf;
    roleBtn.addEventListener("click", () => setUserRole(user.username, nextRole));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn secondary small danger";
    delBtn.textContent = "Delete";
    delBtn.disabled = isSelf;
    delBtn.addEventListener("click", () => openDeleteModal(user.username));

    actions.append(roleBtn, delBtn);
    row.append(info, actions);
    els.userList.appendChild(row);
  }
}

async function loadAdminOverview() {
  try {
    const res = await PocketAPI.apiFetch("/api/admin/overview");
    if (res.status === 401) {
      PocketAPI.clearToken();
      window.location.replace("/admin-login.html");
      return;
    }
    if (res.status === 403) {
      window.location.replace("/vault.html");
      return;
    }
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      window.location.replace("/admin-login.html");
      return;
    }
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Failed to load admin overview", "error");
      return;
    }

    const srv = data.server || {};
    const stg = data.storage || {};

    els.badge.textContent = `Admin: ${data.admin_user}`;
    els.subtitle.textContent = `${srv.hostname || "mobile"} · ${PocketAPI.getBackendUrl() || "Same-origin"}`;
    els.regBadge.textContent = `Registration: ${srv.allow_registration ? "Open" : "Locked"}`;
    if (els.statusJson) els.statusJson.href = PocketAPI.apiUrl("/api/status");

    els.status.textContent = srv.status || "online";
    els.uptime.textContent = formatUptime(srv.uptime_seconds || 0);
    els.storage.textContent = `${(stg.free_bytes / 1024 ** 3).toFixed(2)} GB`;
    els.arch.textContent = srv.arch || "—";
    els.host.textContent = srv.hostname || "—";
    els.port.textContent = srv.port ?? "8080";
    els.version.textContent = `${srv.version || "dev"} · ${srv.ffmpeg ? "ffmpeg on" : "no ffmpeg"}`;

    const usedPct = stg.total_bytes
      ? Math.min(100, Math.round((stg.used_bytes / stg.total_bytes) * 100))
      : 0;
    els.storagePct.textContent = `${usedPct}% used`;
    els.storageBar.style.width = `${usedPct}%`;
    els.storageDetail.textContent = `${formatBytes(stg.free_bytes || 0)} free / ${formatBytes(stg.total_bytes || 0)}`;
    els.mediaRoot.textContent = stg.media_root || "—";
    if (els.rootPreview && stg.admin_root) {
      els.rootPreview.textContent = `Root folder: ${stg.admin_root} — full CRUD for files, folders, and text configs.`;
    }

    const disc = data.discovery || {};
    const activeAddr = PocketAPI.getBackendUrl() || disc.tunnel_url || "";
    if (els.serverUrlInput && !els.serverUrlInput.value) {
      els.serverUrlInput.value = activeAddr;
    }
    if (els.discoveryBadge) {
      els.discoveryBadge.textContent = disc.gist_configured ? "Auto-sync: On" : "Auto-sync: Manual";
      els.discoveryBadge.classList.toggle("online", Boolean(disc.gist_configured));
    }
    if (els.discoveryHint) {
      els.discoveryHint.textContent = disc.gist_configured
        ? `Users auto-connect via Gist (${disc.gist_id}). Publish here or restart ./start.sh to update everyone.`
        : "Set BACKEND_URL or DISCOVERY_GIST_ID in Render so users connect automatically without pasting a URL.";
    }
    if (els.publishBtn) {
      els.publishBtn.disabled = !disc.gist_configured;
    }

    renderUsers(data);
  } catch {
    showToast("Connection error while loading admin console", "error");
  }
}

els.refreshBtn.addEventListener("click", loadAdminOverview);

els.logoutBtn.addEventListener("click", async () => {
  try {
    await PocketAPI.apiFetch("/api/auth/logout", { method: "POST" });
  } catch {
    // Ignore
  }
  PocketAPI.clearToken();
  window.location.replace("/admin-login.html");
});

els.deleteBg.addEventListener("click", closeDeleteModal);
els.deleteCancel.addEventListener("click", closeDeleteModal);
els.deleteConfirm.addEventListener("click", async () => {
  if (!pendingDeleteUsername) return;
  const target = pendingDeleteUsername;
  els.deleteConfirm.disabled = true;
  try {
    const res = await PocketAPI.apiFetch("/api/admin/users/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: target }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      closeDeleteModal();
      showToast(`Deleted user "${target}"`, "success");
      await loadAdminOverview();
    } else {
      showToast(data.error || "Could not delete user", "error");
    }
  } finally {
    els.deleteConfirm.disabled = false;
  }
});

document.addEventListener("keydown", (e) => {
  if (!els.deleteModal.hidden && e.key === "Escape") closeDeleteModal();
});

if (els.serverForm) {
  els.serverForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const raw = els.serverUrlInput.value.trim();
    if (!raw) {
      PocketAPI.clearBackendUrl();
      showToast("Cleared saved server address", "info");
      return;
    }
    try {
      const normalized = PocketAPI.setBackendUrl(raw);
      els.serverUrlInput.value = normalized;
      showToast("Saved server address for this browser", "success");
      loadAdminOverview();
    } catch (err) {
      showToast(err.message || "Invalid server address", "error");
    }
  });
}

if (els.publishBtn) {
  els.publishBtn.addEventListener("click", async () => {
    const raw = els.serverUrlInput.value.trim();
    els.publishBtn.disabled = true;
    try {
      const res = await PocketAPI.apiFetch("/api/admin/discovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ backend_url: raw }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.backend_url) els.serverUrlInput.value = data.backend_url;
        showToast("Published server address to all users", "success");
      } else {
        showToast(data.error || "Could not publish server address", "error");
      }
    } finally {
      els.publishBtn.disabled = false;
    }
  });
}

if (els.copyLinkBtn) {
  els.copyLinkBtn.addEventListener("click", async () => {
    const addr = PocketAPI.normalizeBackendUrl(els.serverUrlInput.value.trim()) || PocketAPI.getBackendUrl();
    const userUrl = PocketAPI.getDiscoveryGistId()
      ? `${window.location.origin}/`
      : addr
      ? `${window.location.origin}/?backend=${encodeURIComponent(addr)}`
      : `${window.location.origin}/`;
    try {
      await navigator.clipboard.writeText(userUrl);
      showToast("Copied direct user web app link", "success");
    } catch {
      showToast(userUrl, "info");
    }
  });
}

PocketAPI.ensureBackendReady(false).then(() => loadAdminOverview());
