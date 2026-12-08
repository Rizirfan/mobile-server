const els = {
  badge: document.getElementById("admin-badge"),
  subtitle: document.getElementById("admin-subtitle"),
  regBadge: document.getElementById("admin-reg-badge"),
  uptime: document.getElementById("adm-uptime"),
  storage: document.getElementById("adm-storage"),
  arch: document.getElementById("adm-arch"),
  version: document.getElementById("adm-version"),
  storagePct: document.getElementById("adm-storage-pct"),
  storageBar: document.getElementById("adm-storage-bar"),
  storageDetail: document.getElementById("adm-storage-detail"),
  mediaRoot: document.getElementById("adm-media-root"),
  usersCountBadge: document.getElementById("users-count-badge"),
  userList: document.getElementById("admin-user-list"),
  usersEmpty: document.getElementById("admin-users-empty"),
  refreshBtn: document.getElementById("admin-refresh"),
  logoutBtn: document.getElementById("admin-logout"),
  deleteModal: document.getElementById("user-delete-modal"),
  deleteBg: document.getElementById("user-delete-bg"),
  deleteTitle: document.querySelector("#user-delete-modal .dialog-title"),
  deleteDesc: document.getElementById("user-delete-desc"),
  deleteCancel: document.getElementById("user-delete-cancel"),
  deleteConfirm: document.getElementById("user-delete-confirm"),
  toastStack: document.getElementById("toast-stack"),
  fsRootLabel: document.getElementById("fs-root-label"),
  fsBreadcrumbs: document.getElementById("fs-breadcrumbs"),
  fsFilterInput: document.getElementById("fs-filter-input"),
  fsNewFileBtn: document.getElementById("fs-new-file-btn"),
  fsNewFolderBtn: document.getElementById("fs-new-folder-btn"),
  fsUploadInput: document.getElementById("fs-upload-input"),
  fsList: document.getElementById("fs-list"),
  fsEmpty: document.getElementById("fs-empty"),
  fsEditorModal: document.getElementById("fs-editor-modal"),
  fsEditorBg: document.getElementById("fs-editor-bg"),
  fsEditorForm: document.getElementById("fs-editor-form"),
  fsEditorTitle: document.getElementById("fs-editor-title"),
  fsEditorCancel: document.getElementById("fs-editor-cancel"),
  fsEditorName: document.getElementById("fs-editor-name"),
  fsEditorContent: document.getElementById("fs-editor-content"),
  fsEditorSave: document.getElementById("fs-editor-save"),
  fsMkdirModal: document.getElementById("fs-mkdir-modal"),
  fsMkdirBg: document.getElementById("fs-mkdir-bg"),
  fsMkdirForm: document.getElementById("fs-mkdir-form"),
  fsMkdirInput: document.getElementById("fs-mkdir-input"),
  fsMkdirCancel: document.getElementById("fs-mkdir-cancel"),
  fsRenameModal: document.getElementById("fs-rename-modal"),
  fsRenameBg: document.getElementById("fs-rename-bg"),
  fsRenameForm: document.getElementById("fs-rename-form"),
  fsRenameInput: document.getElementById("fs-rename-input"),
  fsRenameCancel: document.getElementById("fs-rename-cancel"),
};

const fsState = {
  scope: "mobile",
  dir: "",
  root: "",
  filter: "",
  folders: [],
  files: [],
  editingPath: null,
  renamingPath: null,
};

let pendingDelete = null;

const FS_ICONS = {
  folder: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"></path></svg>`,
  video: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.8"></rect><polygon points="10 9 15 12 10 15 10 9" fill="currentColor"></polygon></svg>`,
  image: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8"></rect><circle cx="8.5" cy="9" r="1.4" fill="currentColor"></circle><path d="M4 17l5-4.5 3.5 3 3-2.5L20 17" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"></path></svg>`,
  audio: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8"></circle><circle cx="12" cy="12" r="2.2" fill="currentColor"></circle></svg>`,
  file: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 3h8l5 5v12a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V4.5A1.5 1.5 0 0 1 6.5 3z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"></path></svg>`,
};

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

function openDeleteModal(action) {
  pendingDelete = action;
  if (action.type === "user") {
    els.deleteTitle.textContent = "Delete user account?";
    els.deleteDesc.textContent = `Account "${action.username}" will be permanently removed from the server database.`;
  } else {
    els.deleteTitle.textContent = `Delete ${action.isDir ? "folder" : "file"}?`;
    els.deleteDesc.textContent = `"${action.name}" will be permanently deleted from mobile storage.`;
  }
  els.deleteModal.hidden = false;
  els.deleteConfirm.focus();
}

function closeDeleteModal() {
  pendingDelete = null;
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
    delBtn.addEventListener("click", () => openDeleteModal({ type: "user", username: user.username }));

    actions.append(roleBtn, delBtn);
    row.append(info, actions);
    els.userList.appendChild(row);
  }
}

function renderFsBreadcrumbs(dir) {
  els.fsBreadcrumbs.innerHTML = "";
  const rootBtn = document.createElement("button");
  rootBtn.type = "button";
  rootBtn.className = "crumb";
  rootBtn.textContent = fsState.scope === "media" ? "Media Root" : "Mobile Root";
  rootBtn.addEventListener("click", () => {
    fsState.dir = "";
    loadAdminFs();
  });
  els.fsBreadcrumbs.appendChild(rootBtn);

  if (!dir) return;
  const parts = dir.split("/").filter(Boolean);
  let acc = "";
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    const sep = document.createElement("span");
    sep.className = "crumb-sep";
    sep.textContent = "/";
    els.fsBreadcrumbs.appendChild(sep);

    const target = acc;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "crumb";
    btn.textContent = part;
    btn.addEventListener("click", () => {
      fsState.dir = target;
      loadAdminFs();
    });
    els.fsBreadcrumbs.appendChild(btn);
  }
}

function renderFsList() {
  const q = fsState.filter.trim().toLowerCase();
  const folders = q
    ? fsState.folders.filter((f) => f.name.toLowerCase().includes(q))
    : fsState.folders;
  const files = q
    ? fsState.files.filter((f) => f.name.toLowerCase().includes(q))
    : fsState.files;

  els.fsList.innerHTML = "";
  els.fsEmpty.hidden = folders.length > 0 || files.length > 0;

  for (const folder of folders) {
    const row = document.createElement("div");
    row.className = "fs-item-row";

    const main = document.createElement("div");
    main.className = "fs-item-main";
    main.innerHTML = `<span class="fs-item-icon folder">${FS_ICONS.folder}</span>`;

    const meta = document.createElement("div");
    meta.className = "fs-item-meta";
    const nameEl = document.createElement("strong");
    nameEl.className = "fs-item-name";
    nameEl.textContent = folder.name;
    const subEl = document.createElement("span");
    subEl.className = "media-size";
    subEl.textContent = `Folder · ${formatTime(folder.modified)}`;
    meta.append(nameEl, subEl);
    main.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "admin-user-actions";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "btn secondary small";
    openBtn.textContent = "Open";
    openBtn.addEventListener("click", () => {
      fsState.dir = folder.path;
      fsState.filter = "";
      els.fsFilterInput.value = "";
      loadAdminFs();
    });

    const renameBtn = document.createElement("button");
    renameBtn.type = "button";
    renameBtn.className = "btn secondary small";
    renameBtn.textContent = "Rename";
    renameBtn.addEventListener("click", () => openRenameModal(folder.path, folder.name));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn secondary small danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () =>
      openDeleteModal({ type: "fs", path: folder.path, name: folder.name, isDir: true })
    );

    actions.append(openBtn, renameBtn, delBtn);
    row.append(main, actions);
    els.fsList.appendChild(row);
  }

  for (const file of files) {
    const row = document.createElement("div");
    row.className = "fs-item-row";

    const main = document.createElement("div");
    main.className = "fs-item-main";
    const iconClass = file.kind === "video" ? "video" : "";
    const iconSvg = FS_ICONS[file.kind] || FS_ICONS.file;
    main.innerHTML = `<span class="fs-item-icon ${iconClass}">${iconSvg}</span>`;

    const meta = document.createElement("div");
    meta.className = "fs-item-meta";
    const nameEl = document.createElement("strong");
    nameEl.className = "fs-item-name";
    nameEl.textContent = file.name;
    const subEl = document.createElement("span");
    subEl.className = "media-size";
    subEl.textContent = `${formatBytes(file.size)} · ${file.kind} · ${formatTime(file.modified)}`;
    meta.append(nameEl, subEl);
    main.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "admin-user-actions";

    if (file.editable) {
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn secondary small";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => openEditorForFile(file.path, file.name));
      actions.appendChild(editBtn);
    }

    const dlBtn = document.createElement("a");
    dlBtn.className = "btn secondary small";
    dlBtn.href = PocketAPI.mediaUrl(file.url, { download: "1" });
    dlBtn.textContent = "Download";
    actions.appendChild(dlBtn);

    const renameBtn = document.createElement("button");
    renameBtn.type = "button";
    renameBtn.className = "btn secondary small";
    renameBtn.textContent = "Rename";
    renameBtn.addEventListener("click", () => openRenameModal(file.path, file.name));
    actions.appendChild(renameBtn);

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn secondary small danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () =>
      openDeleteModal({ type: "fs", path: file.path, name: file.name, isDir: false })
    );
    actions.appendChild(delBtn);

    row.append(main, actions);
    els.fsList.appendChild(row);
  }
}

async function loadAdminFs() {
  const params = new URLSearchParams({ scope: fsState.scope, dir: fsState.dir });
  try {
    const res = await PocketAPI.apiFetch(`/api/admin/fs/list?${params.toString()}`);
    if (res.status === 401) {
      PocketAPI.clearToken();
      window.location.replace("/admin-login.html");
      return;
    }
    if (res.status === 403) {
      window.location.replace("/vault.html");
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 404 && fsState.dir) {
        fsState.dir = "";
        await loadAdminFs();
        return;
      }
      showToast(data.error || "Cannot read root folder", "error");
      return;
    }
    fsState.root = data.root || "";
    fsState.folders = data.folders || [];
    fsState.files = data.files || [];
    els.fsRootLabel.textContent = `Root: ${fsState.root}`;
    renderFsBreadcrumbs(data.dir);
    renderFsList();
  } catch {
    showToast("Connection error while loading root folder", "error");
  }
}

function openNewFileEditor() {
  fsState.editingPath = null;
  els.fsEditorTitle.textContent = "Create New File";
  els.fsEditorName.value = "";
  els.fsEditorName.disabled = false;
  els.fsEditorContent.value = "";
  els.fsEditorModal.hidden = false;
  els.fsEditorName.focus();
}

async function openEditorForFile(relPath, fileName) {
  const params = new URLSearchParams({ scope: fsState.scope, path: relPath });
  const res = await PocketAPI.apiFetch(`/api/admin/fs/read?${params.toString()}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    showToast(data.error || "Cannot open file for editing", "error");
    return;
  }
  fsState.editingPath = relPath;
  els.fsEditorTitle.textContent = `Edit: ${fileName}`;
  els.fsEditorName.value = fileName;
  els.fsEditorName.disabled = true;
  els.fsEditorContent.value = data.content ?? "";
  els.fsEditorModal.hidden = false;
  els.fsEditorContent.focus();
}

function closeEditorModal() {
  els.fsEditorModal.hidden = true;
  fsState.editingPath = null;
}

function openRenameModal(relPath, currentName) {
  fsState.renamingPath = relPath;
  els.fsRenameInput.value = currentName;
  els.fsRenameModal.hidden = false;
  els.fsRenameInput.focus();
  els.fsRenameInput.select();
}

function closeRenameModal() {
  fsState.renamingPath = null;
  els.fsRenameModal.hidden = true;
}

function closeMkdirModal() {
  els.fsMkdirModal.hidden = true;
}

function uploadAdminFile(file) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const params = new URLSearchParams({
      scope: fsState.scope,
      dir: fsState.dir,
      name: file.name,
    });
    xhr.open("POST", PocketAPI.apiUrl(`/api/admin/fs/upload?${params.toString()}`));
    xhr.withCredentials = !PocketAPI.getBackendUrl();
    for (const [k, v] of Object.entries(PocketAPI.authHeaders())) {
      xhr.setRequestHeader(k, v);
    }
    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        let msg = `HTTP ${xhr.status}`;
        try {
          const parsed = JSON.parse(xhr.responseText || "{}");
          if (parsed.error) msg = parsed.error;
        } catch {
          // ignore
        }
        reject(new Error(msg));
      }
    });
    xhr.addEventListener("error", () => reject(new Error("Upload network error")));
    xhr.send(file);
  });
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

    els.uptime.textContent = formatUptime(srv.uptime_seconds || 0);
    els.storage.textContent = `${formatBytes(stg.free_bytes || 0)} free`;
    els.arch.textContent = `${srv.arch || "—"} · ${srv.system || "—"}`;
    els.version.textContent = `${srv.version || "dev"} · ${srv.ffmpeg ? "ffmpeg on" : "no ffmpeg"}`;

    const usedPct = stg.total_bytes
      ? Math.min(100, Math.round((stg.used_bytes / stg.total_bytes) * 100))
      : 0;
    els.storagePct.textContent = `${usedPct}% used`;
    els.storageBar.style.width = `${usedPct}%`;
    els.storageDetail.textContent = `${formatBytes(stg.free_bytes || 0)} free / ${formatBytes(stg.total_bytes || 0)}`;
    els.mediaRoot.textContent = stg.admin_root || stg.media_root || "—";

    renderUsers(data);
  } catch {
    showToast("Connection error while loading admin console", "error");
  }
}

document.querySelectorAll("[data-scope]").forEach((btn) => {
  btn.addEventListener("click", () => {
    fsState.scope = btn.dataset.scope;
    fsState.dir = "";
    fsState.filter = "";
    els.fsFilterInput.value = "";
    document.querySelectorAll("[data-scope]").forEach((b) => {
      b.classList.toggle("active", b.dataset.scope === fsState.scope);
    });
    loadAdminFs();
  });
});

els.fsFilterInput.addEventListener("input", (e) => {
  fsState.filter = e.target.value;
  renderFsList();
});

els.fsNewFileBtn.addEventListener("click", openNewFileEditor);
els.fsEditorBg.addEventListener("click", closeEditorModal);
els.fsEditorCancel.addEventListener("click", closeEditorModal);

els.fsEditorForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fileName = els.fsEditorName.value.trim();
  if (!fileName) return;
  const targetPath =
    fsState.editingPath || (fsState.dir ? `${fsState.dir}/${fileName}` : fileName);

  els.fsEditorSave.disabled = true;
  try {
    const res = await PocketAPI.apiFetch("/api/admin/fs/write", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scope: fsState.scope,
        path: targetPath,
        content: els.fsEditorContent.value,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      closeEditorModal();
      showToast(`Saved "${fileName}"`, "success");
      await loadAdminFs();
    } else {
      showToast(data.error || "Could not save file", "error");
    }
  } finally {
    els.fsEditorSave.disabled = false;
  }
});

els.fsNewFolderBtn.addEventListener("click", () => {
  els.fsMkdirInput.value = "";
  els.fsMkdirModal.hidden = false;
  els.fsMkdirInput.focus();
});
els.fsMkdirBg.addEventListener("click", closeMkdirModal);
els.fsMkdirCancel.addEventListener("click", closeMkdirModal);

els.fsMkdirForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = els.fsMkdirInput.value.trim();
  if (!name) return;
  const res = await PocketAPI.apiFetch("/api/admin/fs/mkdir", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scope: fsState.scope, dir: fsState.dir, name }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) {
    closeMkdirModal();
    showToast(`Created folder "${name}"`, "success");
    await loadAdminFs();
  } else {
    showToast(data.error || "Could not create folder", "error");
  }
});

els.fsRenameBg.addEventListener("click", closeRenameModal);
els.fsRenameCancel.addEventListener("click", closeRenameModal);

els.fsRenameForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!fsState.renamingPath) return;
  const newName = els.fsRenameInput.value.trim();
  if (!newName) return;
  const res = await PocketAPI.apiFetch("/api/admin/fs/rename", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      scope: fsState.scope,
      path: fsState.renamingPath,
      new_name: newName,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) {
    closeRenameModal();
    showToast(`Renamed to "${newName}"`, "success");
    await loadAdminFs();
  } else {
    showToast(data.error || "Rename failed", "error");
  }
});

els.fsUploadInput.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  try {
    for (const file of files) {
      await uploadAdminFile(file);
    }
    showToast(`Uploaded ${files.length} ${files.length === 1 ? "file" : "files"}`, "success");
    await loadAdminFs();
  } catch (err) {
    showToast(`Upload failed: ${err.message}`, "error");
  } finally {
    els.fsUploadInput.value = "";
  }
});

els.refreshBtn.addEventListener("click", () => {
  loadAdminOverview();
  loadAdminFs();
});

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
  if (!pendingDelete) return;
  const action = pendingDelete;
  els.deleteConfirm.disabled = true;
  try {
    const endpoint = action.type === "user" ? "/api/admin/users/delete" : "/api/admin/fs/delete";
    const body =
      action.type === "user"
        ? { username: action.username }
        : { scope: fsState.scope, path: action.path };
    const res = await PocketAPI.apiFetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      closeDeleteModal();
      showToast(
        action.type === "user" ? `Deleted user "${action.username}"` : `Deleted "${action.name}"`,
        "success"
      );
      if (action.type === "user") {
        await loadAdminOverview();
      } else {
        await loadAdminFs();
      }
    } else {
      showToast(data.error || "Delete failed", "error");
    }
  } finally {
    els.deleteConfirm.disabled = false;
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!els.deleteModal.hidden) closeDeleteModal();
  if (!els.fsEditorModal.hidden) closeEditorModal();
  if (!els.fsMkdirModal.hidden) closeMkdirModal();
  if (!els.fsRenameModal.hidden) closeRenameModal();
});

loadAdminOverview();
loadAdminFs();
