const state = {
  scope: localStorage.getItem("pn_admin_fs_scope") === "media" ? "media" : "mobile",
  dir: "",
  root: "",
  filterKind: "all",
  search: "",
  sort: localStorage.getItem("pn_admin_fs_sort") || "name",
  view: localStorage.getItem("pn_admin_fs_view") === "grid" ? "grid" : "list",
  folders: [],
  files: [],
  editingPath: null,
  renamingPath: null,
  pendingDelete: null,
  uploadController: null,
  hasLoadedOnce: false,
  loadSeq: 0,
  selectMode: false,
  selectedPaths: new Set(),
  moveItems: [],
  moveBrowseDir: "",
};

const els = {
  sidebar: document.getElementById("vault-sidebar"),
  sidebarBackdrop: document.getElementById("sidebar-backdrop"),
  menuBtn: document.getElementById("menu-btn"),
  sidebarClose: document.getElementById("sidebar-close"),
  heading: document.getElementById("fs-heading"),
  itemCount: document.getElementById("fs-item-count"),
  breadcrumbs: document.getElementById("fs-breadcrumbs"),
  filterInput: document.getElementById("fs-filter-input"),
  sortSelect: document.getElementById("fs-sort-select"),
  selectToggle: document.getElementById("fs-select-toggle"),
  viewListBtn: document.getElementById("fs-view-list"),
  viewGridBtn: document.getElementById("fs-view-grid"),
  refreshBtn: document.getElementById("fs-refresh-btn"),
  dropzone: document.getElementById("fs-dropzone"),
  list: document.getElementById("fs-list"),
  empty: document.getElementById("fs-empty"),
  newFileBtn: document.getElementById("fs-new-file-btn"),
  newFolderBtn: document.getElementById("fs-new-folder-btn"),
  uploadInput: document.getElementById("fs-upload-input"),
  uploadMobile: document.getElementById("fs-upload-mobile"),
  uploadProgress: document.getElementById("fs-upload-progress"),
  uploadLabel: document.getElementById("fs-upload-label"),
  uploadPct: document.getElementById("fs-upload-pct"),
  uploadBar: document.getElementById("fs-upload-bar"),
  cancelUpload: document.getElementById("fs-cancel-upload"),
  storagePct: document.getElementById("fs-storage-pct"),
  storageBar: document.getElementById("fs-storage-bar"),
  storagePill: document.getElementById("fs-storage-pill"),
  storageCard: document.querySelector(".storage-card"),
  rootPath: document.getElementById("fs-root-path"),
  logoutBtn: document.getElementById("admin-logout"),
  editorModal: document.getElementById("fs-editor-modal"),
  editorBg: document.getElementById("fs-editor-bg"),
  editorForm: document.getElementById("fs-editor-form"),
  editorTitle: document.getElementById("fs-editor-title"),
  editorMeta: document.getElementById("fs-editor-meta"),
  editorCancel: document.getElementById("fs-editor-cancel"),
  editorName: document.getElementById("fs-editor-name"),
  editorContent: document.getElementById("fs-editor-content"),
  editorSave: document.getElementById("fs-editor-save"),
  mkdirModal: document.getElementById("fs-mkdir-modal"),
  mkdirBg: document.getElementById("fs-mkdir-bg"),
  mkdirForm: document.getElementById("fs-mkdir-form"),
  mkdirInput: document.getElementById("fs-mkdir-input"),
  mkdirCancel: document.getElementById("fs-mkdir-cancel"),
  renameModal: document.getElementById("fs-rename-modal"),
  renameBg: document.getElementById("fs-rename-bg"),
  renameForm: document.getElementById("fs-rename-form"),
  renameInput: document.getElementById("fs-rename-input"),
  renameCancel: document.getElementById("fs-rename-cancel"),
  moveModal: document.getElementById("fs-move-modal"),
  moveBg: document.getElementById("fs-move-bg"),
  moveForm: document.getElementById("fs-move-form"),
  moveTitle: document.getElementById("fs-move-title"),
  moveNewLabel: document.getElementById("fs-move-new-label"),
  moveNewInput: document.getElementById("fs-move-new-folder"),
  moveCrumbs: document.getElementById("fs-move-crumbs"),
  moveFolderList: document.getElementById("fs-move-folder-list"),
  moveCancel: document.getElementById("fs-move-cancel"),
  moveSubmit: document.getElementById("fs-move-submit"),
  bulkBar: document.getElementById("fs-bulk-bar"),
  bulkCount: document.getElementById("fs-bulk-count"),
  bulkAll: document.getElementById("fs-bulk-all"),
  bulkMove: document.getElementById("fs-bulk-move"),
  bulkCancel: document.getElementById("fs-bulk-cancel"),
  deleteModal: document.getElementById("fs-delete-modal"),
  deleteBg: document.getElementById("fs-delete-bg"),
  deleteTitle: document.getElementById("fs-delete-title"),
  deleteDesc: document.getElementById("fs-delete-desc"),
  deleteCancel: document.getElementById("fs-delete-cancel"),
  deleteConfirm: document.getElementById("fs-delete-confirm"),
  toastStack: document.getElementById("toast-stack"),
};

const FS_ICONS = {
  folder: `<svg width="24" height="24" viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M6 13a4 4 0 0 1 4-4h9.5l3.5 4H38a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V13z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"></path><path d="M6 18h36" stroke="currentColor" stroke-width="1.6" stroke-opacity="0.45"></path></svg>`,
  video: `<svg width="24" height="24" viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="5" y="10" width="38" height="28" rx="6" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="2.2"></rect><polygon points="20 18 30 24 20 30 20 18" fill="currentColor"></polygon></svg>`,
  image: `<svg width="24" height="24" viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="6" y="8" width="36" height="32" rx="6" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="2.2"></rect><circle cx="17" cy="18" r="3" fill="currentColor"></circle><path d="M8 34l10-9 7 6 6-5 9 8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"></path></svg>`,
  audio: `<svg width="24" height="24" viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle cx="24" cy="24" r="17" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="2.2"></circle><circle cx="24" cy="24" r="5" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="2"></circle></svg>`,
  file: `<svg width="24" height="24" viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M12 7h15l10 10v22a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"></path><path d="M27 7v10h10" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"></path></svg>`,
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

function formatTime(ts) {
  if (!ts) return "—";
  return new Date(ts * 1000).toLocaleString();
}

function openSidebar() {
  els.sidebar.classList.add("open");
  els.sidebarBackdrop.hidden = false;
}

function closeSidebar() {
  els.sidebar.classList.remove("open");
  // Reset transform explicitly for safety
  els.sidebar.style.transform = "";
  els.sidebarBackdrop.hidden = true;
  // Ensure backdrop is not blocking interactions
  els.sidebarBackdrop.style.display = "none";
}

function applyViewMode() {
  const isGrid = state.view === "grid";
  els.list.classList.toggle("grid-view", isGrid);
  els.list.classList.toggle("list-view", !isGrid);
  els.viewGridBtn.classList.toggle("active", isGrid);
  els.viewListBtn.classList.toggle("active", !isGrid);
}

function syncScopeButtons() {
  document.querySelectorAll("[data-scope]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.scope === state.scope);
  });
  els.heading.textContent = state.scope === "media" ? "Media Root" : "Mobile Root";
}

function renderBreadcrumbs(dir) {
  els.breadcrumbs.innerHTML = "";
  const rootBtn = document.createElement("button");
  rootBtn.type = "button";
  rootBtn.className = "crumb";
  rootBtn.textContent = state.scope === "media" ? "Media Root" : "Mobile Root";
  rootBtn.addEventListener("click", () => {
    state.dir = "";
    loadRootDirectory();
  });
  els.breadcrumbs.appendChild(rootBtn);

  if (!dir) return;
  const parts = dir.split("/").filter(Boolean);
  let acc = "";
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    const sep = document.createElement("span");
    sep.className = "crumb-sep";
    sep.textContent = "/";
    els.breadcrumbs.appendChild(sep);

    const target = acc;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "crumb";
    btn.textContent = part;
    btn.addEventListener("click", () => {
      state.dir = target;
      loadRootDirectory();
    });
    els.breadcrumbs.appendChild(btn);
  }
}

function sortItems(items, isFile) {
  const list = [...items];
  if (state.sort === "newest") {
    list.sort((a, b) => (b.modified || 0) - (a.modified || 0) || a.name.localeCompare(b.name));
  } else if (state.sort === "largest" && isFile) {
    list.sort((a, b) => (b.size || 0) - (a.size || 0) || a.name.localeCompare(b.name));
  } else {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }
  return list;
}

function updateCounts() {
  const folderCount = state.folders.length;
  const editableCount = state.files.filter((f) => f.editable).length;
  const mediaCount = state.files.filter((f) => ["video", "image", "audio"].includes(f.kind)).length;
  document.getElementById("fs-count-all").textContent = folderCount + state.files.length;
  document.getElementById("fs-count-folder").textContent = folderCount;
  document.getElementById("fs-count-editable").textContent = editableCount;
  document.getElementById("fs-count-media").textContent = mediaCount;
}

function renderFilteredList() {
  const q = state.search.trim().toLowerCase();
  let folders = q ? state.folders.filter((f) => f.name.toLowerCase().includes(q)) : state.folders;
  let files = q ? state.files.filter((f) => f.name.toLowerCase().includes(q)) : state.files;

  if (state.filterKind === "folder") {
    files = [];
  } else if (state.filterKind === "editable") {
    folders = [];
    files = files.filter((f) => f.editable);
  } else if (state.filterKind === "media") {
    folders = [];
    files = files.filter((f) => ["video", "image", "audio"].includes(f.kind));
  }

  folders = sortItems(folders, false);
  files = sortItems(files, true);

  const total = folders.length + files.length;
  els.itemCount.textContent = `${total} ${total === 1 ? "item" : "items"}`;
  els.list.innerHTML = "";
  els.empty.hidden = total > 0;

// Render folders
  for (const folder of folders) {
    const row = document.createElement("article");
    row.className = "card fs-explorer-card";
    if (state.selectedPaths.has(folder.path)) row.classList.add("is-selected");

    const check = document.createElement("span");
    check.className = "pn-select-check";
    check.setAttribute("aria-hidden", "true");
    check.textContent = "✓";

    const openFolder = () => {
      if (state.selectMode) {
        toggleSelectPath(folder.path, row);
        return;
      }
      state.dir = folder.path;
      state.search = "";
      els.filterInput.value = "";
      loadRootDirectory();
    };

    const mainBtn = document.createElement("button");
    mainBtn.type = "button";
    mainBtn.className = "fs-card-main";
    mainInnerHTML = "<span class=\"fs-card-icon folder\">" + FS_ICONS.folder + "</span>";
    mainBtn.addEventListener("click", openFolder);

    const meta = document.createElement("div");
    meta.className = "fs-card-meta";
    const nameEl = document.createElement("strong");
    nameEl.className = "media-name";
    nameEl.textContent = folder.name;
    nameEl.title = folder.name;
    const subEl = document.createElement("span");
    subEl.className = "media-size";
    subEl.textContent = "Folder · " + formatTime(folder.modified);
    meta.append(nameEl, subEl);

    const actions = document.createElement("div");
    actions.className = "fs-card-actions";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "btn secondary small";
    openBtn.textContent = "Open";
    openBtn.addEventListener("click", openFolder);

    const moveBtn = document.createElement("button");
    moveBtn.type = "button";
    moveBtn.className = "btn secondary small";
    moveBtn.textContent = "Move";
    moveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openMoveModal([{ path: folder.path, name: folder.name, isDir: true }]);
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
    delBtn.addEventListener("click", () => openDeleteModal({ path: folder.path, name: folder.name, isDir: true }));

    actions.append(openBtn, moveBtn, renameBtn, delBtn);
    row.addEventListener("click", (e) => {
      if (!state.selectMode || e.target.closest("button, a")) return;
      toggleSelectPath(folder.path, row);
    });
    row.append(check, mainBtn, actions);
    els.list.appendChild(row);
  }

  // Render files
  for (const file of files) {
    const row = document.createElement("article");
    row.className = "card fs-explorer-card";
    if (state.selectedPaths.has(file.path)) row.classList.add("is-selected");

    const check = document.createElement("span");
    check.className = "pn-select-check";
    check.setAttribute("aria-hidden", "true");
    check.textContent = "✓";

    const mainDiv = document.createElement("div");
    mainDiv.className = "fs-card-main static";
    const iconClass = file.kind === "video" ? "video" : file.kind === "audio" ? "audio" : "";
    const iconSvg = FS_ICONS[file.kind] || FS_ICONS.file;
    mainDiv.innerHTML = "<span class=\"fs-card-icon " + iconClass + "\">" + iconSvg + "</span>";

    const meta = document.createElement("div");
    meta.className = "fs-card-meta";
    const nameEl = document.createElement("strong");
    nameEl.className = "media-name";
    nameEl.textContent = file.name;
    nameEl.title = file.name;
    const subEl = document.createElement("span");
    subEl.className = "media-size";
    subEl.textContent = formatBytes(file.size) + " · " + file.kind + " · " + formatTime(file.modified);
    meta.append(nameEl, subEl);
    mainDiv.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "fs-card-actions";

    if (file.editable) {
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn primary small";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => openEditorForFile(file.path, file.name));
      actions.append(editBtn);
    }

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "btn secondary small";
    openBtn.textContent = "Open";
    openBtn.addEventListener("click", () => {
      state.dir = file.path;
      state.search = "";
      els.filterInput.value = "";
      loadRootDirectory();
    });

    const moveBtn = document.createElement("button");
    moveBtn.type = "button";
    moveBtn.className = "btn secondary small";
    moveBtn.textContent = "Move";
    moveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openMoveModal([{ path: file.path, name: file.name, isDir: false }]);
    });

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn secondary small danger";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", () =>
      openDeleteModal({ path: file.path, name: file.name, isDir: false }));

    actions.append(openBtn, moveBtn, deleteBtn);
    row.append(check, mainDiv, actions);
    els.list.appendChild(row);
  }
function updateBulkBar() {
  const count = state.selectedPaths.size;
  if (els.bulkCount) els.bulkCount.textContent = `${count} selected`;
  if (els.bulkMove) els.bulkMove.disabled = count === 0;
  if (els.bulkBar) els.bulkBar.hidden = !state.selectMode;
}

function setSelectMode(enabled) {
  state.selectMode = Boolean(enabled);
  document.body.classList.toggle("is-select-mode", state.selectMode);
  if (els.selectToggle) {
    els.selectToggle.classList.toggle("active-pill", state.selectMode);
    els.selectToggle.setAttribute("aria-pressed", String(state.selectMode));
    els.selectToggle.textContent = state.selectMode ? "Cancel" : "Select";
  }
  if (!state.selectMode) {
    state.selectedPaths.clear();
  }
  updateBulkBar();
  renderFilteredList();
}

function toggleSelectPath(relPath, cardEl) {
  if (!relPath) return;
  if (state.selectedPaths.has(relPath)) {
    state.selectedPaths.delete(relPath);
    if (cardEl) cardEl.classList.remove("is-selected");
  } else {
    state.selectedPaths.add(relPath);
    if (cardEl) cardEl.classList.add("is-selected");
  }
  updateBulkBar();
}

function syncMoveSubmitLabel() {
  if (!els.moveSubmit || !els.moveNewInput) return;
  const newName = els.moveNewInput.value.trim();
  els.moveSubmit.textContent = newName ? `Create "${newName}" & Move` : "Move Here";
}

function closeMoveModal() {
  state.moveItems = [];
  if (els.moveModal) els.moveModal.hidden = true;
}

function isMoveBlockedFolder(folderPath) {
  return state.moveItems.some(
    (item) => item.isDir && (folderPath === item.path || folderPath.startsWith(`${item.path}/`))
  );
}

async function loadMoveFolders(dir) {
  state.moveBrowseDir = dir || "";
  if (els.moveNewLabel) {
    const scopeLabel = state.scope === "media" ? "Media Root" : "Mobile Root";
    const locLabel = state.moveBrowseDir ? `"${state.moveBrowseDir}"` : scopeLabel;
    els.moveNewLabel.textContent = `Create a new folder inside ${locLabel} & move here`;
  }
  if (els.moveCrumbs) {
    els.moveCrumbs.innerHTML = "";
    const rootBtn = document.createElement("button");
    rootBtn.type = "button";
    rootBtn.className = "move-crumb-btn";
    rootBtn.textContent = state.scope === "media" ? "Media Root" : "Mobile Root";
    rootBtn.addEventListener("click", () => loadMoveFolders(""));
    els.moveCrumbs.appendChild(rootBtn);
    if (state.moveBrowseDir) {
      let acc = "";
      for (const part of state.moveBrowseDir.split("/").filter(Boolean)) {
        acc = acc ? `${acc}/${part}` : part;
        const target = acc;
        const sep = document.createElement("span");
        sep.textContent = "/";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "move-crumb-btn";
        btn.textContent = part;
        btn.addEventListener("click", () => loadMoveFolders(target));
        els.moveCrumbs.append(sep, btn);
      }
    }
  }
  if (!els.moveFolderList) return;
  els.moveFolderList.innerHTML = `<p class="move-empty-hint">Loading folders…</p>`;
  try {
    const params = new URLSearchParams({ scope: state.scope, dir: state.moveBrowseDir });
    const res = await PocketAPI.apiFetch(`/api/admin/fs/list?${params.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      els.moveFolderList.innerHTML = `<p class="move-empty-hint">Could not load folders</p>`;
      return;
    }
    const folders = (data.folders || []).filter((f) => !isMoveBlockedFolder(f.path));
    els.moveFolderList.innerHTML = "";
    if (state.moveBrowseDir) {
      const parentDir = state.moveBrowseDir.split("/").slice(0, -1).join("/");
      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "move-folder-item";
      upBtn.innerHTML = `<span class="move-folder-item-left"><span>..</span><span class="move-folder-item-name">Parent folder</span></span>`;
      upBtn.addEventListener("click", () => loadMoveFolders(parentDir));
      els.moveFolderList.appendChild(upBtn);
    }
    if (!folders.length) {
      const empty = document.createElement("p");
      empty.className = "move-empty-hint";
      empty.textContent = "No subfolders here — enter a new folder name above or click Move Here.";
      els.moveFolderList.appendChild(empty);
      return;
    }
    for (const folder of folders) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "move-folder-item";
      btn.innerHTML = `
        <span class="move-folder-item-left">
          <span class="fs-card-icon folder" style="width:28px;height:28px;border-radius:8px;">${FS_ICONS.folder}</span>
          <span class="move-folder-item-name"></span>
        </span>
        <span class="media-size">Open ›</span>
      `;
      btn.querySelector(".move-folder-item-name").textContent = folder.name;
      btn.addEventListener("click", () => loadMoveFolders(folder.path));
      els.moveFolderList.appendChild(btn);
    }
  } catch {
    els.moveFolderList.innerHTML = `<p class="move-empty-hint">Connection error loading folders</p>`;
  }
}

function openMoveModal(items) {
  const list = Array.isArray(items) ? items.filter((i) => i && i.path) : [];
  if (!list.length || !els.moveModal) return;
  state.moveItems = list;
  if (els.moveTitle) {
    els.moveTitle.textContent =
      list.length === 1 ? `Move "${list[0].name}"` : `Move ${list.length} items`;
  }
  if (els.moveNewInput) {
    els.moveNewInput.value = "";
  }
  syncMoveSubmitLabel();
  els.moveModal.hidden = false;
  loadMoveFolders(state.dir);
  if (els.moveNewInput) {
    setTimeout(() => els.moveNewInput.focus(), 40);
  }
}

  for (const folder of folders) {
    const row = document.createElement("article");
    row.className = "card fs-explorer-card";
    if (state.selectedPaths.has(folder.path)) row.classList.add("is-selected");

    const check = document.createElement("span");
    check.className = "pn-select-check";
    check.setAttribute("aria-hidden", "true");
    check.textContent = "✓";

    const openFolder = () => {
      if (state.selectMode) {
        toggleSelectPath(folder.path, row);
        return;
      }
      state.dir = folder.path;
      state.search = "";
      els.filterInput.value = "";
      loadRootDirectory();
    };

    const mainBtn = document.createElement("button");
    mainBtn.type = "button";
    mainBtn.className = "fs-card-main";
    mainBtn.innerHTML = `<span class="fs-card-icon folder">${FS_ICONS.folder}</span>`;
    mainBtn.addEventListener("click", openFolder);

    const meta = document.createElement("div");
    meta.className = "fs-card-meta";
    const nameEl = document.createElement("strong");
    nameEl.className = "media-name";
    nameEl.textContent = folder.name;
    nameEl.title = folder.name;
    const subEl = document.createElement("span");
    subEl.className = "media-size";
    subEl.textContent = `Folder · ${formatTime(folder.modified)}`;
    meta.append(nameEl, subEl);
    mainBtn.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "fs-card-actions";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "btn secondary small";
    openBtn.textContent = "Open";
    openBtn.addEventListener("click", openFolder);

    const moveBtn = document.createElement("button");
    moveBtn.type = "button";
    moveBtn.className = "btn secondary small";
    moveBtn.textContent = "Move";
    moveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openMoveModal([{ path: folder.path, name: folder.name, isDir: true }]);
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
      openDeleteModal({ path: folder.path, name: folder.name, isDir: true })
    );

    actions.append(openBtn, moveBtn, renameBtn, delBtn);
    row.addEventListener("click", (e) => {
      if (!state.selectMode || e.target.closest("button, a")) return;
      toggleSelectPath(folder.path, row);
    });
    row.append(check, mainBtn, actions);
    els.list.appendChild(row);
  }

  for (const file of files) {
    const row = document.createElement("article");
    row.className = "card fs-explorer-card";
    if (state.selectedPaths.has(file.path)) row.classList.add("is-selected");

    const check = document.createElement("span");
    check.className = "pn-select-check";
    check.setAttribute("aria-hidden", "true");
    check.textContent = "✓";

    const mainDiv = document.createElement("div");
    mainDiv.className = "fs-card-main static";
    const iconClass = file.kind === "video" ? "video" : file.kind === "audio" ? "audio" : "";
    const iconSvg = FS_ICONS[file.kind] || FS_ICONS.file;
    mainDiv.innerHTML = `<span class="fs-card-icon ${iconClass}">${iconSvg}</span>`;

    const meta = document.createElement("div");
    meta.className = "fs-card-meta";
    const nameEl = document.createElement("strong");
    nameEl.className = "media-name";
    nameEl.textContent = file.name;
    nameEl.title = file.name;
    const subEl = document.createElement("span");
    subEl.className = "media-size";
    subEl.textContent = `${formatBytes(file.size)} · ${file.kind} · ${formatTime(file.modified)}`;
    meta.append(nameEl, subEl);
    mainDiv.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "fs-card-actions";

    if (file.editable) {
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "btn primary small";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => openEditorForFile(file.path, file.name));
      actions.appendChild(editBtn);
    }

    const dlBtn = document.createElement("a");
    dlBtn.className = "btn secondary small";
    dlBtn.href = PocketAPI.mediaUrl(file.url, { download: "1" });
    dlBtn.textContent = "Download";

    const moveBtn = document.createElement("button");
    moveBtn.type = "button";
    moveBtn.className = "btn secondary small";
    moveBtn.textContent = "Move";
    moveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openMoveModal([{ path: file.path, name: file.name, isDir: false }]);
    });

    const renameBtn = document.createElement("button");
    renameBtn.type = "button";
    renameBtn.className = "btn secondary small";
    renameBtn.textContent = "Rename";
    renameBtn.addEventListener("click", () => openRenameModal(file.path, file.name));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn secondary small danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () =>
      openDeleteModal({ path: file.path, name: file.name, isDir: false })
    );

    actions.append(dlBtn, moveBtn, renameBtn, delBtn);
    row.addEventListener("click", (e) => {
      if (!state.selectMode || e.target.closest("button, a")) return;
      toggleSelectPath(file.path, row);
    });
    row.append(check, mainDiv, actions);
    els.list.appendChild(row);
  }
}

function renderRootSkeletons(count = 6) {
  if (!els.list) return;
  els.list.innerHTML = "";
  if (els.empty) els.empty.hidden = true;
  if (!state.hasLoadedOnce && els.storageCard) {
    els.storageCard.classList.add("is-loading");
  }
  for (let i = 0; i < count; i += 1) {
    const row = document.createElement("article");
    row.className = "card fs-explorer-card pn-skel-card";
    row.setAttribute("aria-hidden", "true");
    row.innerHTML = `
      <div class="fs-card-main static">
        <span class="fs-card-icon pn-skel"></span>
        <div class="fs-card-meta">
          <span class="pn-skel pn-skel-line ${i % 2 === 0 ? "w-60" : "w-75"}"></span>
          <span class="pn-skel pn-skel-line sm w-40"></span>
        </div>
      </div>
      <div class="fs-card-actions">
        <span class="pn-skel pn-skel-btn"></span>
        <span class="pn-skel pn-skel-btn"></span>
      </div>
    `;
    els.list.appendChild(row);
  }
}

async function loadRootDirectory() {
  const seq = ++state.loadSeq;
  renderRootSkeletons(6);
  const params = new URLSearchParams({ scope: state.scope, dir: state.dir });
  try {
    const res = await PocketAPI.apiFetch(`/api/admin/fs/list?${params.toString()}`);
    if (seq !== state.loadSeq) return;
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
    if (seq !== state.loadSeq) return;
    if (!res.ok) {
      if (res.status === 404 && state.dir) {
        state.dir = "";
        await loadRootDirectory();
        return;
      }
      els.list.innerHTML = "";
      showToast(data.error || "Cannot load root folder", "error");
      return;
    }

    state.root = data.root || "";
    state.folders = data.folders || [];
    state.files = data.files || [];
    state.hasLoadedOnce = true;
    if (state.selectedPaths.size) {
      const validPaths = new Set([
        ...state.folders.map((f) => f.path),
        ...state.files.map((f) => f.path),
      ]);
      for (const p of Array.from(state.selectedPaths)) {
        if (!validPaths.has(p)) state.selectedPaths.delete(p);
      }
      updateBulkBar();
    }

    const stg = data.storage || {};
    const usedPct = stg.total_bytes
      ? Math.min(100, Math.round((stg.used_bytes / stg.total_bytes) * 100))
      : 0;
    els.storagePct.textContent = `${usedPct}% used`;
    els.storageBar.style.width = `${usedPct}%`;
    els.storagePill.textContent = `${formatBytes(stg.free_bytes || 0)} free / ${formatBytes(stg.total_bytes || 0)}`;
    els.rootPath.textContent = state.root;
    els.rootPath.title = state.root;

    updateCounts();
    renderBreadcrumbs(data.dir);
    renderFilteredList();
    // Remove skeletons after data loads
    els.list.innerHTML = "";
    if (els.storageCard) els.storageCard.classList.remove("is-loading");
  } catch {
    if (seq === state.loadSeq) {
      els.list.innerHTML = "";
      showToast("Connection error while loading root folder", "error");
    }
  } finally {
    if (seq === state.loadSeq && els.storageCard) {
      els.storageCard.classList.remove("is-loading");
    }
  }
}

function updateEditorMeta() {
  const chars = els.editorContent.value.length;
  const lines = els.editorContent.value ? els.editorContent.value.split("\n").length : 1;
  els.editorMeta.textContent = `${lines} lines · ${chars} chars`;
}

function openNewFileEditor() {
  closeSidebar();
  state.editingPath = null;
  els.editorTitle.textContent = "Create New File";
  els.editorName.value = "";
  els.editorName.disabled = false;
  els.editorContent.value = "";
  updateEditorMeta();
  els.editorModal.hidden = false;
  els.editorName.focus();
}

async function openEditorForFile(relPath, fileName) {
  const params = new URLSearchParams({ scope: state.scope, path: relPath });
  const res = await PocketAPI.apiFetch(`/api/admin/fs/read?${params.toString()}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    showToast(data.error || "Cannot open file", "error");
    return;
  }
  state.editingPath = relPath;
  els.editorTitle.textContent = `Edit: ${fileName}`;
  els.editorName.value = fileName;
  els.editorName.disabled = true;
  els.editorContent.value = data.content ?? "";
  updateEditorMeta();
  els.editorModal.hidden = false;
  els.editorContent.focus();
}

function closeEditorModal() {
  state.editingPath = null;
  els.editorModal.hidden = true;
}

function openRenameModal(relPath, currentName) {
  state.renamingPath = relPath;
  els.renameInput.value = currentName;
  els.renameModal.hidden = false;
  els.renameInput.focus();
  els.renameInput.select();
}

function closeRenameModal() {
  state.renamingPath = null;
  els.renameModal.hidden = true;
}

function closeMkdirModal() {
  els.mkdirModal.hidden = true;
}

function openDeleteModal(target) {
  state.pendingDelete = target;
  els.deleteTitle.textContent = `Delete ${target.isDir ? "folder" : "file"}?`;
  els.deleteDesc.textContent = `"${target.name}" will be permanently deleted.`;
  els.deleteModal.hidden = false;
  els.deleteConfirm.focus();
}

function closeDeleteModal() {
  state.pendingDelete = null;
  els.deleteModal.hidden = true;
}

async function handleUploads(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  closeSidebar();
  if (state.uploadController) {
    showToast("An upload batch is already running", "info");
    return;
  }

  if (els.uploadProgress) {
    els.uploadProgress.hidden = false;
    els.uploadBar.style.width = "0%";
    els.uploadPct.textContent = "0%";
    els.uploadLabel.textContent = `Preparing ${files.length} ${files.length === 1 ? "file" : "files"}…`;
  }

  const controller = PocketAPI.uploadBatch(files, {
    concurrency: 3,
    buildUrl: (file) => {
      const params = new URLSearchParams({
        scope: state.scope,
        dir: state.dir,
        name: file.name,
      });
      return PocketAPI.apiUrl(`/api/admin/fs/upload?${params.toString()}`);
    },
    onUnauthorized: () => {
      PocketAPI.clearToken();
      window.location.replace("/admin-login.html");
    },
    onProgress: ({ total, completed, activeName, pct }) => {
      if (!els.uploadProgress) return;
      const currentNum = Math.min(total, completed + 1);
      els.uploadLabel.textContent = total === 1
        ? `Uploading: ${activeName}`
        : `Uploading ${currentNum}/${total} files · ${activeName}`;
      els.uploadPct.textContent = `${pct}%`;
      els.uploadBar.style.width = `${pct}%`;
    },
  });
  state.uploadController = controller;

  try {
    const res = await controller.promise;
    if (res.canceled) {
      showToast(
        res.uploaded > 0 ? `Canceled (${res.uploaded} uploaded before cancel)` : "Upload canceled",
        "info",
      );
    } else if (res.failed === 0 && res.uploaded > 0) {
      showToast(`Uploaded ${res.uploaded} ${res.uploaded === 1 ? "file" : "files"}`, "success");
    } else if (res.uploaded > 0 && res.failed > 0) {
      const firstErr = res.errors[0]?.error || "error";
      showToast(`Uploaded ${res.uploaded}/${res.total} files (${res.failed} failed: ${firstErr})`, "error");
    } else if (res.failed > 0) {
      const firstErr = res.errors[0]?.error || "Upload failed";
      showToast(`Upload failed: ${firstErr}`, "error");
    }
    await loadRootDirectory();
  } finally {
    state.uploadController = null;
    if (els.uploadProgress) {
      els.uploadProgress.hidden = true;
      els.uploadBar.style.width = "0%";
    }
    els.uploadInput.value = "";
    els.uploadMobile.value = "";
  }
}

if (els.cancelUpload) {
  els.cancelUpload.addEventListener("click", () => {
    if (state.uploadController) state.uploadController.cancel();
  });
}

els.menuBtn.addEventListener("click", openSidebar);
els.sidebarClose.addEventListener("click", closeSidebar);
els.sidebarBackdrop.addEventListener("click", closeSidebar);
els.refreshBtn.addEventListener("click", loadRootDirectory);

document.querySelectorAll("[data-scope]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.scope = btn.dataset.scope;
    localStorage.setItem("pn_admin_fs_scope", state.scope);
    state.dir = "";
    state.search = "";
    els.filterInput.value = "";
    closeSidebar();
    syncScopeButtons();
    loadRootDirectory();
  });
});

document.querySelectorAll("[data-fs-filter]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.filterKind = btn.dataset.fsFilter;
    document.querySelectorAll("[data-fs-filter]").forEach((b) => {
      b.classList.toggle("active", b.dataset.fsFilter === state.filterKind);
    });
    closeSidebar();
    renderFilteredList();
  });
});

els.filterInput.addEventListener("input", (e) => {
  state.search = e.target.value;
  renderFilteredList();
});

els.sortSelect.addEventListener("change", (e) => {
  state.sort = e.target.value;
  localStorage.setItem("pn_admin_fs_sort", state.sort);
  renderFilteredList();
});

els.viewListBtn.addEventListener("click", () => {
  state.view = "list";
  localStorage.setItem("pn_admin_fs_view", "list");
  applyViewMode();
});

els.viewGridBtn.addEventListener("click", () => {
  state.view = "grid";
  localStorage.setItem("pn_admin_fs_view", "grid");
  applyViewMode();
});

els.newFileBtn.addEventListener("click", openNewFileEditor);
els.editorContent.addEventListener("input", updateEditorMeta);
els.editorBg.addEventListener("click", closeEditorModal);
els.editorCancel.addEventListener("click", closeEditorModal);

els.editorForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fileName = els.editorName.value.trim();
  if (!fileName) return;
  const targetPath = state.editingPath || (state.dir ? `${state.dir}/${fileName}` : fileName);
  els.editorSave.disabled = true;
  try {
    const res = await PocketAPI.apiFetch("/api/admin/fs/write", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scope: state.scope,
        path: targetPath,
        content: els.editorContent.value,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      closeEditorModal();
      showToast(`Saved "${fileName}"`, "success");
      await loadRootDirectory();
    } else {
      showToast(data.error || "Save failed", "error");
    }
  } finally {
    els.editorSave.disabled = false;
  }
});

els.newFolderBtn.addEventListener("click", () => {
  closeSidebar();
  els.mkdirInput.value = "";
  els.mkdirModal.hidden = false;
  els.mkdirInput.focus();
});
els.mkdirBg.addEventListener("click", closeMkdirModal);
els.mkdirCancel.addEventListener("click", closeMkdirModal);

els.mkdirForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = els.mkdirInput.value.trim();
  if (!name) return;
  const res = await PocketAPI.apiFetch("/api/admin/fs/mkdir", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scope: state.scope, dir: state.dir, name }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) {
    closeMkdirModal();
    showToast(`Created folder "${name}"`, "success");
    await loadRootDirectory();
  } else {
    showToast(data.error || "Could not create folder", "error");
  }
});

els.renameBg.addEventListener("click", closeRenameModal);
els.renameCancel.addEventListener("click", closeRenameModal);

els.renameForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.renamingPath) return;
  const newName = els.renameInput.value.trim();
  if (!newName) return;
  const res = await PocketAPI.apiFetch("/api/admin/fs/rename", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      scope: state.scope,
      path: state.renamingPath,
      new_name: newName,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) {
    closeRenameModal();
    showToast(`Renamed to "${newName}"`, "success");
    await loadRootDirectory();
  } else {
    showToast(data.error || "Rename failed", "error");
  }
});

els.deleteBg.addEventListener("click", closeDeleteModal);
els.deleteCancel.addEventListener("click", closeDeleteModal);
els.deleteConfirm.addEventListener("click", async () => {
  if (!state.pendingDelete) return;
  const target = state.pendingDelete;
  els.deleteConfirm.disabled = true;
  try {
    const res = await PocketAPI.apiFetch("/api/admin/fs/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scope: state.scope, path: target.path }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      closeDeleteModal();
      showToast(`Deleted "${target.name}"`, "success");
      await loadRootDirectory();
    } else {
      showToast(data.error || "Delete failed", "error");
    }
  } finally {
    els.deleteConfirm.disabled = false;
  }
});

if (els.selectToggle) {
  els.selectToggle.addEventListener("click", () => setSelectMode(!state.selectMode));
}
if (els.bulkCancel) {
  els.bulkCancel.addEventListener("click", () => setSelectMode(false));
}
if (els.bulkAll) {
  els.bulkAll.addEventListener("click", () => {
    const q = state.search.trim().toLowerCase();
    let folders = q ? state.folders.filter((f) => f.name.toLowerCase().includes(q)) : state.folders;
    let files = q ? state.files.filter((f) => f.name.toLowerCase().includes(q)) : state.files;
    if (state.filterKind === "folder") {
      files = [];
    } else if (state.filterKind === "editable") {
      folders = [];
      files = files.filter((f) => f.editable);
    } else if (state.filterKind === "media") {
      folders = [];
      files = files.filter((f) => ["video", "image", "audio"].includes(f.kind));
    }
    const allPaths = [...folders.map((f) => f.path), ...files.map((f) => f.path)];
    const allSelected = allPaths.length > 0 && allPaths.every((p) => state.selectedPaths.has(p));
    state.selectedPaths.clear();
    if (!allSelected) {
      allPaths.forEach((p) => state.selectedPaths.add(p));
    }
    updateBulkBar();
    renderFilteredList();
  });
}
if (els.bulkMove) {
  els.bulkMove.addEventListener("click", () => {
    const byPath = new Map([
      ...state.folders.map((f) => [f.path, { path: f.path, name: f.name, isDir: true }]),
      ...state.files.map((f) => [f.path, { path: f.path, name: f.name, isDir: false }]),
    ]);
    const items = Array.from(state.selectedPaths).map((p) => byPath.get(p)).filter(Boolean);
    openMoveModal(items);
  });
}

if (els.moveCancel) els.moveCancel.addEventListener("click", closeMoveModal);
if (els.moveBg) els.moveBg.addEventListener("click", closeMoveModal);
if (els.moveNewInput) els.moveNewInput.addEventListener("input", syncMoveSubmitLabel);
if (els.moveForm) {
  els.moveForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.moveItems.length) return;
    const newFolder = els.moveNewInput ? els.moveNewInput.value.trim() : "";
    if (els.moveSubmit) els.moveSubmit.disabled = true;
    try {
      const res = await PocketAPI.apiFetch("/api/admin/fs/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: state.scope,
          paths: state.moveItems.map((i) => i.path),
          dest_dir: state.moveBrowseDir,
          new_folder: newFolder,
        }),
      });
      if (res.status === 401) {
        PocketAPI.clearToken();
        window.location.replace("/admin-login.html");
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const count = (data.moved || state.moveItems).length;
        const scopeLabel = state.scope === "media" ? "Media Root" : "Mobile Root";
        const targetLabel = data.dest_dir || scopeLabel;
        closeMoveModal();
        if (state.selectMode) setSelectMode(false);
        showToast(
          `Moved ${count} ${count === 1 ? "item" : "items"} to "${targetLabel}"`,
          "success"
        );
        await loadRootDirectory();
      } else {
        showToast(data.error || "Could not move item", "error");
      }
    } catch {
      showToast("Connection error while moving", "error");
    } finally {
      if (els.moveSubmit) els.moveSubmit.disabled = false;
    }
  });
}

els.uploadInput.addEventListener("change", (e) => handleUploads(e.target.files));
els.uploadMobile.addEventListener("change", (e) => handleUploads(e.target.files));

els.dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  els.dropzone.classList.add("active");
});
els.dropzone.addEventListener("dragleave", () => {
  els.dropzone.classList.remove("active");
});
els.dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  els.dropzone.classList.remove("active");
  handleUploads(e.dataTransfer.files);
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

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (els.moveModal && !els.moveModal.hidden) closeMoveModal();
  if (!els.editorModal.hidden) closeEditorModal();
  if (!els.mkdirModal.hidden) closeMkdirModal();
  if (!els.renameModal.hidden) closeRenameModal();
  if (!els.deleteModal.hidden) closeDeleteModal();
});

els.sortSelect.value = state.sort;
syncScopeButtons();
applyViewMode();
renderRootSkeletons(6);
PocketAPI.ensureBackendReady(false).then(() => loadRootDirectory());
