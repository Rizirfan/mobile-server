const els = {
  badge: document.getElementById("admin-badge"),
  subtitle: document.getElementById("admin-subtitle"),
  crumb: document.getElementById("admin-crumb"),
  liveBadge: document.getElementById("adm-live-badge"),
  updatedAt: document.getElementById("adm-updated-at"),
  regBadge: document.getElementById("admin-reg-badge"),
  autoBadge: document.getElementById("adm-auto-badge"),
  vaultFiles: document.getElementById("adm-vault-files"),
  vaultBreakdown: document.getElementById("adm-vault-breakdown"),
  vectorTotal: document.getElementById("adm-vector-total"),
  usersTotal: document.getElementById("adm-users-total"),
  tunnelUrl: document.getElementById("adm-tunnel-url"),
  autoState: document.getElementById("adm-auto-state"),
  statusJson: document.getElementById("adm-status-json"),
  status: document.getElementById("adm-status"),
  uptime: document.getElementById("adm-uptime"),
  storage: document.getElementById("adm-storage"),
  arch: document.getElementById("adm-arch"),
  host: document.getElementById("adm-host"),
  port: document.getElementById("adm-port"),
  version: document.getElementById("adm-version"),
  storageBar: document.getElementById("adm-storage-bar"),
  storageDetail: document.getElementById("adm-storage-detail"),
  mediaRoot: document.getElementById("adm-media-root"),
  discoveryHint: document.getElementById("adm-discovery-hint"),
  discoveryBadge: document.getElementById("adm-discovery-badge"),
  serverForm: document.getElementById("adm-server-form"),
  serverUrlInput: document.getElementById("adm-server-url-input"),
  publishBtn: document.getElementById("adm-publish-btn"),
  publishResult: document.getElementById("adm-publish-result"),
  copyLinkBtn: document.getElementById("adm-copy-link-btn"),
  copyAddressBtn: document.getElementById("adm-copy-address-btn"),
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
  sidebar: document.getElementById("admin-sidebar"),
  sidebarBackdrop: document.getElementById("admin-sidebar-backdrop"),
  menuBtn: document.getElementById("admin-menu-btn"),
  sidebarClose: document.getElementById("admin-sidebar-close"),
  storageRing: document.getElementById("adm-storage-ring"),
  storageRingPct: document.getElementById("adm-storage-ring-pct"),
  storageBadge: document.getElementById("adm-storage-badge"),
  storageKpiSub: document.getElementById("adm-storage-kpi-sub"),
  kpiStorageBar: document.getElementById("adm-kpi-storage-bar"),
  kpiAccountsBar: document.getElementById("adm-kpi-accounts-bar"),
  legendUsed: document.getElementById("adm-legend-used"),
  legendFree: document.getElementById("adm-legend-free"),
  legendFiles: document.getElementById("adm-legend-files"),
  usersAdmins: document.getElementById("adm-users-admins"),
  accountSearch: document.getElementById("account-search"),
  deskBtn: document.getElementById("adm-desk-btn"),
  deskFsBtn: document.getElementById("adm-fs-btn"),
  pbNav: document.getElementById("adm-pb-nav"),
  pbTopBtn: document.getElementById("adm-pb-top-btn"),
  pbProxyBtn: document.getElementById("adm-pb-proxy-btn"),
  pbOpenBtn: document.getElementById("adm-pb-open-btn"),
  pbState: document.getElementById("adm-pb-state"),
};

let pendingDeleteUsername = null;
let monitorTimer = null;
let monitorInFlight = false;
let hasLoadedOverview = false;
let lastPublishLink = "";
let lastPublishGistId = "";
let lastFrontendBase = "";
let latestPocketbaseInfo = null;

function renderUserSkeletons(count = 4) {
  if (!els.userList) return;
  els.userList.innerHTML = "";
  if (els.usersEmpty) els.usersEmpty.hidden = true;
  for (let i = 0; i < count; i += 1) {
    const row = document.createElement("div");
    row.className = "admin-user-row pn-skel-row";
    row.setAttribute("aria-hidden", "true");
    row.innerHTML = `
      <div class="admin-user-info">
        <div class="admin-user-top">
          <span class="pn-skel pn-skel-line ${i % 2 === 0 ? "w-40" : "w-55"}"></span>
          <span class="pn-skel pn-skel-pill"></span>
        </div>
        <span class="pn-skel pn-skel-line sm w-75"></span>
      </div>
      <div class="admin-user-actions">
        <span class="pn-skel pn-skel-btn"></span>
        <span class="pn-skel pn-skel-btn"></span>
      </div>
    `;
    els.userList.appendChild(row);
  }
}

const PAGE_TITLES = {
  overview: "Dashboard",
  accounts: "Accounts",
};

function setPage(page, { updateHash = true, scroll = true } = {}) {
  const next = PAGE_TITLES[page] ? page : "overview";
  document.querySelectorAll(".admin-page").forEach((section) => {
    section.hidden = section.dataset.page !== next;
  });
  document.querySelectorAll(".nav-item[data-page]").forEach((item) => {
    item.classList.toggle("active", item.dataset.page === next);
  });
  if (els.crumb) els.crumb.textContent = PAGE_TITLES[next];
  if (updateHash && location.hash !== `#${next}`) {
    history.replaceState(null, "", `#${next}`);
  }
  if (scroll) window.scrollTo({ top: 0, behavior: "auto" });
}

function setDeskMode(enabled, { persist = true } = {}) {
  const active = Boolean(enabled);
  document.body.classList.toggle("admin-desk-mode", active);
  if (active) {
    setPage("overview", { updateHash: true, scroll: true });
    closeSidebar();
  }
  if (els.deskBtn) {
    els.deskBtn.classList.toggle("active-pill", active);
    els.deskBtn.setAttribute("aria-pressed", String(active));
    const label = els.deskBtn.querySelector("span");
    if (label) label.textContent = active ? "Exit Desk" : "Desk Panel";
  }
  if (els.deskFsBtn) {
    els.deskFsBtn.hidden = !active;
  }
  if (persist) {
    localStorage.setItem("pn_admin_desk_mode", active ? "1" : "0");
  }
}

function currentPageFromHash() {
  return location.hash.replace(/^#/, "").trim() || "overview";
}

function openSidebar() {
  if (!els.sidebar) return;
  els.sidebar.classList.add("open");
  if (els.sidebarBackdrop) els.sidebarBackdrop.hidden = false;
}

function closeSidebar() {
  if (!els.sidebar) return;
  els.sidebar.classList.remove("open");
  if (els.sidebarBackdrop) els.sidebarBackdrop.hidden = true;
}

function applyAccountFilter() {
  if (!els.userList || !els.accountSearch) return;
  const q = els.accountSearch.value.trim().toLowerCase();
  let visible = 0;
  els.userList.querySelectorAll(".admin-user-row").forEach((row) => {
    const match = !q || row.textContent.toLowerCase().includes(q);
    row.hidden = !match;
    if (match) visible += 1;
  });
  if (els.usersEmpty) {
    els.usersEmpty.textContent = q ? "No matching accounts." : "No registered user accounts yet.";
    els.usersEmpty.hidden = q ? visible > 0 : els.userList.children.length > 1;
  }
}

function buildUserLink(backendUrl, gistId, baseOverride = "") {
  const origin = (baseOverride || window.location.origin || "").replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(origin)) return backendUrl || "";
  if (gistId) return `${origin}/?gist=${encodeURIComponent(gistId)}`;
  if (backendUrl) return `${origin}/?backend=${encodeURIComponent(backendUrl)}`;
  return `${origin}/`;
}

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

function distinctDbUsers(data) {
  const primaryLower = String(data?.primary_admin || "").trim().toLowerCase();
  const seen = new Set();
  const raw = Array.isArray(data?.users) ? data.users : [];
  return raw.filter((u) => {
    const key = String(u?.username || "").trim().toLowerCase();
    if (!key || key === primaryLower || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function renderUsers(data) {
  const dbUsers = distinctDbUsers(data);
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
        <span class="badge online">Primary Admin</span>
      </div>
      <span class="media-size">Configured via .env</span>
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

  applyAccountFilter();
}

async function loadAdminOverview({ silent = false } = {}) {
  if (monitorInFlight) return;
  monitorInFlight = true;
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
      if (!silent) showToast(data.error || "Failed to load admin overview", "error");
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
    els.storageBar.style.width = `${usedPct}%`;
    els.storageDetail.textContent = `${formatBytes(stg.free_bytes || 0)} free / ${formatBytes(stg.total_bytes || 0)}`;
    els.mediaRoot.textContent = stg.media_root || "—";

    if (els.storageRing) els.storageRing.style.setProperty("--pct", String(usedPct));
    if (els.storageRingPct) els.storageRingPct.textContent = `${usedPct}%`;
    if (els.storageBadge) {
      els.storageBadge.textContent = `${usedPct}% used`;
      els.storageBadge.classList.toggle("online", usedPct >= 90);
    }
    if (els.storageKpiSub) {
      els.storageKpiSub.textContent = `${usedPct}% of ${formatBytes(stg.total_bytes || 0)} used`;
    }
    if (els.kpiStorageBar) els.kpiStorageBar.style.width = `${usedPct}%`;
    if (els.legendUsed) els.legendUsed.textContent = formatBytes(stg.used_bytes || 0);
    if (els.legendFree) els.legendFree.textContent = formatBytes(stg.free_bytes || 0);

    const disc = data.discovery || {};
    lastFrontendBase = (disc.frontend_url || "").replace(/\/+$/, "");
    const activeAddr = PocketAPI.getBackendUrl() || disc.tunnel_url || "";
    if (
      els.serverUrlInput &&
      document.activeElement !== els.serverUrlInput &&
      !els.serverUrlInput.value
    ) {
      els.serverUrlInput.value = activeAddr;
    }
    const autoPushOn = Boolean(disc.auto_push_config);
    const gistOn = Boolean(disc.gist_configured);
    const autoUpdateOn = Boolean(disc.auto_update);
    const syncModes = [];
    if (autoPushOn) syncModes.push("Git Auto-Push");
    if (gistOn) syncModes.push("Gist Sync");
    const autoLabel = syncModes.length ? syncModes.join(" + ") : "Manual";

    if (els.discoveryBadge) {
      els.discoveryBadge.textContent = `Auto-sync: ${autoLabel}`;
      els.discoveryBadge.classList.toggle("online", autoPushOn || gistOn);
    }

    const summary = data.data_summary || {};
    const vault = summary.vault || {};
    const vectors = summary.vectors || {};
    const usersList = distinctDbUsers(data);
    const adminCount = usersList.filter((u) => u.role === "admin").length;

    if (els.vaultFiles) {
      els.vaultFiles.textContent = `${vault.files ?? 0} files (${formatBytes(vault.total_bytes || 0)})`;
    }
    if (els.vaultBreakdown) {
      els.vaultBreakdown.textContent = `${vault.video ?? 0} vid · ${vault.image ?? 0} img · ${vault.audio ?? 0} aud · ${vault.folders ?? 0} dir`;
    }
    if (els.vectorTotal) {
      els.vectorTotal.textContent = `${vectors.total ?? 0} docs (${formatBytes(vectors.db_size_bytes || 0)})`;
    }
    if (els.usersTotal) {
      const accountTotal = usersList.length + 1;
      const adminTotal = adminCount + 1;
      els.usersTotal.textContent = String(accountTotal);
      if (els.usersAdmins) {
        els.usersAdmins.textContent = `${adminTotal} admin${adminTotal === 1 ? "" : "s"} · ${
          Math.max(0, accountTotal - adminTotal)
        } standard`;
      }
      if (els.kpiAccountsBar) {
        els.kpiAccountsBar.style.width = `${
          accountTotal ? Math.round((adminTotal / accountTotal) * 100) : 0
        }%`;
      }
    }
    if (els.legendFiles) {
      els.legendFiles.textContent = `${vault.files ?? 0} files · ${formatBytes(vault.total_bytes || 0)}`;
    }
    if (els.tunnelUrl) {
      const displayTunnel = disc.tunnel_url || activeAddr || "Local network only";
      els.tunnelUrl.textContent = displayTunnel.replace(/^https?:\/\//, "");
      els.tunnelUrl.title = displayTunnel;
    }
    if (els.autoState) {
      els.autoState.textContent = `${autoLabel} · Update ${autoUpdateOn ? "On" : "Off"}`;
    }
    if (els.autoBadge) {
      els.autoBadge.textContent = autoPushOn || gistOn ? "Automation: Active" : "Automation: Local";
      els.autoBadge.classList.toggle("online", autoPushOn || gistOn);
    }
    const pb = data.pocketbase || {};
    latestPocketbaseInfo = pb;
    const pbHref = PocketAPI.pocketbaseUrl(pb);
    [els.pbNav, els.pbTopBtn, els.pbOpenBtn].forEach((link) => {
      if (!link) return;
      link.href = pbHref;
      link.title = `Open PocketBase (${pbHref})`;
    });
    if (els.pbProxyBtn) {
      const proxyHref = PocketAPI.pocketbaseProxyUrl(pb);
      const isDirectLocal = /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i.test(pbHref);
      els.pbProxyBtn.hidden = !pb.reachable || isDirectLocal;
      if (pb.reachable) {
        els.pbProxyBtn.href = proxyHref;
        els.pbProxyBtn.title = "Open PocketBase via encrypted PocketNode proxy";
      }
    }
    if (els.pbState) {
      const targetDisplay = (pbHref || pb.direct_url || "").replace(/^https?:\/\//, "").replace(/\/_\/$/, "");
      if (pb.reachable) {
        const parts = [];
        if (pb.auth_backend === "pocketbase") parts.push("Auth");
        if (pb.vector_backend === "pocketbase") parts.push("Vector");
        els.pbState.textContent = `Online · ${targetDisplay || (parts.length ? parts.join(" + ") : "Ready")}`;
      } else {
        els.pbState.textContent = targetDisplay || "192.168.0.3:8090";
      }
      els.pbState.title = pbHref || pb.direct_url || "http://192.168.0.3:8090/_/";
    }
    if (els.updatedAt) {
      const now = new Date();
      els.updatedAt.textContent = `Updated ${now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
    }
    if (els.liveBadge) {
      els.liveBadge.textContent = "Live · 5s";
      els.liveBadge.classList.add("online");
    }
    if (els.discoveryHint) {
      if (disc.gist_configured) {
        els.discoveryHint.textContent = `Users auto-connect through Gist ${disc.gist_id} and public/config.js. Publish updates both instantly.`;
      } else if (disc.repo_sync_configured) {
        els.discoveryHint.textContent =
          "Publish updates public/config.js in GitHub so the static site redeploys automatically. A Gist ID also enables instant URL changes.";
      } else if (disc.auto_push_config) {
        els.discoveryHint.textContent =
          "Publish saves the address and pushes public/config.js to Git so Render redeploys. If the push fails, share the user link.";
      } else {
        els.discoveryHint.textContent =
          "Publish saves the address on the phone. Use Copy User Link to connect users directly.";
      }
    }
    if (els.publishBtn) {
      els.publishBtn.disabled = false;
    }

    renderUsers(data);
    hasLoadedOverview = true;
  } catch {
    if (els.liveBadge) {
      els.liveBadge.textContent = "Reconnecting…";
      els.liveBadge.classList.remove("online");
    }
    if (!hasLoadedOverview && els.userList) {
      els.userList.innerHTML = "";
    }
    if (!silent) {
      showToast("Connection error while loading admin console", "error");
    }
  } finally {
    document.body.classList.remove("is-admin-loading");
    monitorInFlight = false;
  }
}

els.refreshBtn.addEventListener("click", () => loadAdminOverview());

const initialPbHref = PocketAPI.pocketbaseUrl(latestPocketbaseInfo);
[els.pbNav, els.pbTopBtn, els.pbOpenBtn].forEach((link) => {
  if (!link) return;
  link.href = initialPbHref;
  link.title = `Open PocketBase (${initialPbHref})`;
  link.addEventListener("click", () => {
    link.href = PocketAPI.pocketbaseUrl(latestPocketbaseInfo);
    if (window.matchMedia("(max-width: 920px)").matches) closeSidebar();
  });
});

if (els.pbProxyBtn) {
  els.pbProxyBtn.addEventListener("click", () => {
    els.pbProxyBtn.href = PocketAPI.pocketbaseProxyUrl(latestPocketbaseInfo);
  });
}

if (els.menuBtn) els.menuBtn.addEventListener("click", openSidebar);
if (els.sidebarClose) els.sidebarClose.addEventListener("click", closeSidebar);
if (els.sidebarBackdrop) els.sidebarBackdrop.addEventListener("click", closeSidebar);
document.querySelectorAll("a[data-page]").forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    setPage(link.dataset.page);
    if (window.matchMedia("(max-width: 920px)").matches) closeSidebar();
  });
});

window.addEventListener("hashchange", () => {
  setPage(currentPageFromHash(), { updateHash: false });
});

setPage(currentPageFromHash(), { updateHash: false, scroll: false });

if (els.accountSearch) {
  els.accountSearch.addEventListener("input", applyAccountFilter);
}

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
  if (
    e.key.toLowerCase() === "d" &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !(e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName))
  ) {
    setDeskMode(!document.body.classList.contains("admin-desk-mode"));
  }
});

if (els.deskBtn) {
  els.deskBtn.addEventListener("click", () => {
    setDeskMode(!document.body.classList.contains("admin-desk-mode"));
  });
}

if (els.deskFsBtn) {
  els.deskFsBtn.addEventListener("click", () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  });
}

setDeskMode(localStorage.getItem("pn_admin_desk_mode") === "1", { persist: false });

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
    if (!raw) {
      showToast("Enter the mobile server address first", "error");
      els.serverUrlInput.focus();
      return;
    }
    els.publishBtn.disabled = true;
    els.publishBtn.textContent = "Publishing…";
    if (els.publishResult) {
      els.publishResult.hidden = true;
      els.publishResult.textContent = "";
    }
    try {
      const res = await PocketAPI.apiFetch("/api/admin/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ backend_url: raw }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.backend_url) els.serverUrlInput.value = data.backend_url;
        lastPublishGistId = data.gist && data.gist.ok ? data.gist.id : "";
        lastPublishLink = buildUserLink(
          data.backend_url || raw,
          lastPublishGistId,
          data.frontend_url || lastFrontendBase
        ) || data.user_link || "";
        const parts = [];
        if (data.repo && data.repo.ok) {
          parts.push("GitHub config updated — the site redeploys automatically.");
        }
        if (data.git && data.git.ok) parts.push("public/config.js pushed to Git.");
        if (data.gist && data.gist.ok) {
          parts.push("Gist discovery updated for instant URL changes.");
          if (!(data.repo && data.repo.ok) && !(data.git && data.git.ok)) {
            parts.push("Share the copied link once so browsers learn the Gist ID.");
          }
        }
        if (!parts.length) {
          parts.push(
            "Saved on the phone. Share the server address so users can paste it under Connect to a server, or use Copy User Link."
          );
        }
        if (els.publishResult) {
          els.publishResult.hidden = false;
          els.publishResult.textContent = parts.join(" ");
        }
        showToast(
          data.automatic
            ? "Published — users auto-connect"
            : data.gist && data.gist.ok
            ? "Discovery updated — share the link once"
            : "Saved address — share the user link",
          "success"
        );
        loadAdminOverview({ silent: true });
      } else {
        showToast(data.error || "Could not publish server address", "error");
      }
    } catch {
      showToast("Could not reach the mobile server to publish", "error");
    } finally {
      els.publishBtn.disabled = false;
      els.publishBtn.textContent = "Publish to Users";
    }
  });
}

if (els.copyLinkBtn) {
  els.copyLinkBtn.addEventListener("click", async () => {
    const addr =
      PocketAPI.normalizeBackendUrl(els.serverUrlInput.value.trim()) || PocketAPI.getBackendUrl();
    const gistId = PocketAPI.getDiscoveryGistId();
    const userUrl =
      lastPublishLink ||
      buildUserLink(addr, gistId, lastFrontendBase);
    try {
      await navigator.clipboard.writeText(userUrl);
      showToast("Copied user connection link", "success");
    } catch {
      window.prompt("Copy this user connection link:", userUrl);
    }
  });
}

if (els.copyAddressBtn) {
  els.copyAddressBtn.addEventListener("click", async () => {
    const addr =
      PocketAPI.normalizeBackendUrl(els.serverUrlInput.value.trim()) || PocketAPI.getBackendUrl();
    if (!addr) {
      showToast("Enter or detect the mobile server address first", "error");
      els.serverUrlInput.focus();
      return;
    }
    try {
      await navigator.clipboard.writeText(addr);
      showToast("Copied server address — users can paste it under Connect to a server", "success");
    } catch {
      window.prompt("Copy this server address:", addr);
    }
  });
}

function startLiveMonitor() {
  if (monitorTimer) clearInterval(monitorTimer);
  monitorTimer = setInterval(() => {
    if (!document.hidden) {
      loadAdminOverview({ silent: true });
    }
  }, 5000);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    loadAdminOverview({ silent: true });
  }
});

renderUserSkeletons(4);

PocketAPI.ensureBackendReady(false).then(async () => {
  await loadAdminOverview();
  startLiveMonitor();
});
