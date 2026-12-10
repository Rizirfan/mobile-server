function readDirFromHash() {
  const hash = location.hash.replace(/^#/, "");
  const params = new URLSearchParams(hash);
  return params.get("dir") || "";
}

const KIND_TITLES = {
  all: "All",
  video: "Movies",
  image: "Photos",
  audio: "Audio",
  file: "Files",
};

const state = {
  dir: readDirFromHash(),
  kind: "all",
  role: "user",
  onlyOwned: false,
  search: "",
  sort: localStorage.getItem("pn_vault_sort") || "name",
  view: localStorage.getItem("pn_vault_view") === "list" ? "list" : "grid",
  mediaRoot: "",
  folders: [],
  files: [],
  visibleFiles: [],
  previewIndex: -1,
  uploadController: null,
  pendingDelete: null,
  activePlayer: null,
  capabilities: { ffmpeg: false },
  hasLoadedOnce: false,
  loadSeq: 0,
  selectMode: false,
  selectedPaths: new Set(),
  moveItems: [],
  moveBrowseDir: "",
  renamingFolder: null,
  dotMenuFolder: null,
};

const els = {
  sidebar: document.getElementById("vault-sidebar"),
  sidebarBackdrop: document.getElementById("sidebar-backdrop"),
  menuBtn: document.getElementById("menu-btn"),
  sidebarClose: document.getElementById("sidebar-close"),
  logoutBtn: document.getElementById("logout-btn"),
  logoutBtnMobile: document.getElementById("logout-btn-mobile"),
  mobileBottomNav: document.getElementById("mobile-bottom-nav"),
  tubelightIndicator: document.getElementById("tubelight-indicator"),
  vaultHeading: document.getElementById("vault-heading"),
  itemCount: document.getElementById("item-count"),
  storagePath: document.getElementById("storage-path"),
  storagePill: document.getElementById("storage-pill"),
  storagePct: document.getElementById("storage-pct"),
  storageBar: document.getElementById("storage-bar"),
  storageCard: document.querySelector(".storage-card"),
  breadcrumbs: document.getElementById("breadcrumbs"),
  mediaGrid: document.getElementById("media-grid"),
  emptyState: document.getElementById("empty-state"),
  fileInput: document.getElementById("file-input"),
  fileInputMobile: document.getElementById("file-input-mobile"),
  dropzone: document.getElementById("dropzone"),
  refreshBtn: document.getElementById("refresh-btn"),
  mkdirBtn: document.getElementById("mkdir-btn"),
  mkdirBtnMobile: document.getElementById("mkdir-btn-mobile"),
  searchInput: document.getElementById("search-input"),
  sortSelect: document.getElementById("sort-select"),
  selectToggle: document.getElementById("vault-select-toggle"),
  myCreatedBtn: document.getElementById("my-created-toggle"),
  viewGridBtn: document.getElementById("view-grid"),
  viewListBtn: document.getElementById("view-list"),
  uploadProgress: document.getElementById("upload-progress"),
  uploadLabel: document.getElementById("upload-label"),
  uploadPct: document.getElementById("upload-pct"),
  uploadBar: document.getElementById("upload-bar"),
  cancelUpload: document.getElementById("cancel-upload"),
  modal: document.getElementById("preview-modal"),
  modalTitle: document.getElementById("modal-title"),
  modalBody: document.getElementById("modal-body"),
  modalDownload: document.getElementById("modal-download"),
  modalPrev: document.getElementById("modal-prev"),
  modalNext: document.getElementById("modal-next"),
  modalClose: document.getElementById("modal-close"),
  modalCloseBg: document.getElementById("modal-close-bg"),
  mkdirModal: document.getElementById("mkdir-modal"),
  mkdirForm: document.getElementById("mkdir-form"),
  mkdirInput: document.getElementById("mkdir-input"),
  mkdirCancel: document.getElementById("mkdir-cancel"),
  mkdirCancelBg: document.getElementById("mkdir-cancel-bg"),
  moveModal: document.getElementById("move-modal"),
  moveCancelBg: document.getElementById("move-cancel-bg"),
  moveForm: document.getElementById("move-form"),
  moveTitle: document.getElementById("move-title"),
  moveNewLabel: document.getElementById("move-new-label"),
  moveNewInput: document.getElementById("move-new-folder-input"),
  moveCrumbs: document.getElementById("move-crumbs"),
  moveFolderList: document.getElementById("move-folder-list"),
  moveCancel: document.getElementById("move-cancel"),
  moveSubmit: document.getElementById("move-submit"),
  bulkBar: document.getElementById("vault-bulk-bar"),
  bulkCount: document.getElementById("vault-bulk-count"),
  bulkAll: document.getElementById("vault-bulk-all"),
  bulkMove: document.getElementById("vault-bulk-move"),
  bulkCancel: document.getElementById("vault-bulk-cancel"),
  deleteModal: document.getElementById("delete-modal"),
  deleteDesc: document.getElementById("delete-desc"),
  deleteCancel: document.getElementById("delete-cancel"),
  deleteCancelBg: document.getElementById("delete-cancel-bg"),
  deleteConfirm: document.getElementById("delete-confirm"),
  renameModal: document.getElementById("rename-modal"),
  renameCancelBg: document.getElementById("rename-cancel-bg"),
  renameForm: document.getElementById("rename-form"),
  renameInput: document.getElementById("rename-input"),
  renameCancel: document.getElementById("rename-cancel"),
  folderDotMenu: document.getElementById("folder-dot-menu"),
  folderMenuRename: document.getElementById("folder-menu-rename"),
  folderMenuMove: document.getElementById("folder-menu-move"),
  folderMenuDelete: document.getElementById("folder-menu-delete"),
  sidebarUserRow: document.getElementById("sidebar-user-row"),
  vaultUserBadge: document.getElementById("vault-user-badge"),
  adminPanelLink: document.getElementById("admin-panel-link"),
  adminPanelLinkMobile: document.getElementById("admin-panel-link-mobile"),
  toastStack: document.getElementById("toast-stack"),
  quickAccess: document.getElementById("quick-access"),
  quickFolders: document.getElementById("quick-folders"),
  quickAccessCount: document.getElementById("quick-access-count"),
};

const ICONS = {
  folder: `<svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <path d="M6 13a4 4 0 0 1 4-4h9.5l3.5 4H38a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V13z" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path>
    <path d="M6 18h36" stroke="currentColor" stroke-width="1.6" stroke-opacity="0.5"></path>
    <rect x="11" y="23" width="14" height="3" rx="1.5" fill="currentColor" fill-opacity="0.45"></rect>
  </svg>`,
  video: `<svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <rect x="5" y="10" width="38" height="28" rx="6" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="2"></rect>
    <rect x="9" y="14" width="4" height="4" rx="1" fill="currentColor" fill-opacity="0.45"></rect>
    <rect x="9" y="22" width="4" height="4" rx="1" fill="currentColor" fill-opacity="0.45"></rect>
    <rect x="9" y="30" width="4" height="4" rx="1" fill="currentColor" fill-opacity="0.45"></rect>
    <rect x="35" y="14" width="4" height="4" rx="1" fill="currentColor" fill-opacity="0.45"></rect>
    <rect x="35" y="22" width="4" height="4" rx="1" fill="currentColor" fill-opacity="0.45"></rect>
    <rect x="35" y="30" width="4" height="4" rx="1" fill="currentColor" fill-opacity="0.45"></rect>
    <polygon points="20 18 30 24 20 30 20 18" fill="currentColor" fill-opacity="0.9"></polygon>
  </svg>`,
  audio: `<svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <circle cx="24" cy="24" r="17" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="2"></circle>
    <circle cx="24" cy="24" r="6" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.8"></circle>
    <circle cx="24" cy="24" r="2" fill="currentColor"></circle>
    <path d="M13 15a14 14 0 0 1 11-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-opacity="0.65"></path>
  </svg>`,
  file: `<svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <path d="M12 7h15l10 10v22a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3V10a3 3 0 0 1 3-3z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path>
    <path d="M27 7v10h10" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path>
    <line x1="15" y1="24" x2="31" y2="24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-opacity="0.7"></line>
    <line x1="15" y1="30" x2="26" y2="30" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-opacity="0.5"></line>
  </svg>`,
};

const MINI_ICONS = {
  folder: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4.5l2 2H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"></path></svg>`,
  video: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="15" rx="3" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7"></rect><polygon points="10 9 16 12 10 15 10 9" fill="currentColor"></polygon></svg>`,
  image: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7"></rect><circle cx="8.5" cy="9" r="1.5" fill="currentColor"></circle><path d="M4 17l5-4.5 3.5 3 3-2.5L20 17" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path></svg>`,
  audio: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9 17.5V6l10-2v11.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path><circle cx="6.5" cy="17.5" r="2.5" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7"></circle><circle cx="16.5" cy="15.5" r="2.5" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7"></circle></svg>`,
  file: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 3h8l5 5v12a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V4.5A1.5 1.5 0 0 1 6.5 3z" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"></path><path d="M14 3v5h5" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"></path></svg>`,
};

function showToast(message, type = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = message;
  els.toastStack.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function formatBytes(bytes) {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}

function openSidebar() {
  els.sidebar.classList.add("open");
  els.sidebarBackdrop.hidden = false;
  document.body.classList.add("drawer-open");
}

function closeSidebar() {
  els.sidebar.classList.remove("open");
  els.sidebarBackdrop.hidden = true;
  document.body.classList.remove("drawer-open");
}

function triggerVaultEnter() {
  if (!els.mediaGrid) return;
  els.mediaGrid.classList.remove("pn-view-enter");
  void els.mediaGrid.offsetWidth;
  els.mediaGrid.classList.add("pn-view-enter");
}

function setDir(dir, pushHash = true) {
  state.dir = dir;
  if (state.selectedPaths.size) {
    state.selectedPaths.clear();
    updateBulkBar();
  }
  if (pushHash) {
    const nextHash = dir ? `#dir=${encodeURIComponent(dir)}` : "";
    if (location.hash !== nextHash) {
      history.pushState(null, "", nextHash || location.pathname);
    }
  }
}

function updateTubelightIndicator(instant = false) {
  const nav = els.mobileBottomNav;
  const indicator = els.tubelightIndicator;
  if (!nav || !indicator) return;
  const activeBtn = nav.querySelector(".mobile-nav-btn.active") || nav.querySelector(".mobile-nav-btn");
  if (!activeBtn) return;
  if (instant) {
    indicator.classList.add("no-anim");
  }
  const width = activeBtn.offsetWidth;
  const x = activeBtn.offsetLeft;
  if (width > 0) {
    indicator.style.width = `${width}px`;
    indicator.style.transform = `translate3d(${x}px, 0, 0)`;
  }
  if (instant) {
    void indicator.offsetWidth;
    indicator.classList.remove("no-anim");
  }
}

function setKind(kind) {
  state.kind = kind;
  els.vaultHeading.textContent = KIND_TITLES[kind] || "All Media";
  document.querySelectorAll("[data-kind]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.kind === kind);
  });
  updateTubelightIndicator(false);
  closeSidebar();
  loadDirectory();
}

function applyViewMode() {
  const isList = state.view === "list";
  els.mediaGrid.classList.toggle("list-view", isList);
  els.viewGridBtn.classList.toggle("active", !isList);
  els.viewListBtn.classList.toggle("active", isList);
  triggerVaultEnter();
}

function renderVaultSkeletons(count = 8) {
  if (els.emptyState) els.emptyState.hidden = true;
  if (!state.hasLoadedOnce && els.storageCard) {
    els.storageCard.classList.add("is-loading");
  }
  if (!state.hasLoadedOnce && els.quickAccess && els.quickFolders && !state.dir) {
    els.quickAccess.hidden = false;
    els.quickFolders.innerHTML = "";
    if (els.quickAccessCount) els.quickAccessCount.textContent = "";
    for (let i = 0; i < 3; i += 1) {
      const chip = document.createElement("div");
      chip.className = "quick-folder pn-skel-card";
      chip.setAttribute("aria-hidden", "true");
      chip.innerHTML = `
        <div class="quick-folder-top">
          <span class="quick-folder-icon pn-skel" style="border-radius:8px;width:24px;height:24px;"></span>
        </div>
        <span class="pn-skel pn-skel-line w-75"></span>
        <span class="pn-skel pn-skel-line sm w-45"></span>
      `;
      els.quickFolders.appendChild(chip);
    }
  }
  if (!els.mediaGrid) return;
  els.mediaGrid.innerHTML = "";
  for (let i = 0; i < count; i += 1) {
    const card = document.createElement("article");
    card.className = "card media-card pn-skel-card";
    card.setAttribute("aria-hidden", "true");
    card.innerHTML = `
      <div class="media-thumb pn-skel"></div>
      <div class="media-meta">
        <span class="pn-skel pn-skel-line ${i % 2 === 0 ? "w-75" : "w-60"}"></span>
        <span class="pn-skel pn-skel-line sm w-45"></span>
      </div>
      <div class="media-actions">
        <span class="pn-skel pn-skel-btn"></span>
        <span class="pn-skel pn-skel-btn"></span>
      </div>
    `;
    els.mediaGrid.appendChild(card);
  }
}

async function loadDirectory() {
  const seq = ++state.loadSeq;
  renderVaultSkeletons(8);
  const params = new URLSearchParams({ dir: state.dir, kind: state.kind });
  try {
    const res = await PocketAPI.apiFetch(`/api/media?${params.toString()}`);
    if (seq !== state.loadSeq) return;
    if (res.status === 401) {
      PocketAPI.clearToken();
      window.location.replace("/login.html");
      return;
    }
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      window.location.replace("/login.html");
      return;
    }
    const data = await res.json();
    if (seq !== state.loadSeq) return;
    if (!res.ok) {
      if (res.status === 404 && state.dir) {
        setDir("");
        await loadDirectory();
        return;
      }
      els.mediaGrid.innerHTML = "";
      if (els.quickAccess) els.quickAccess.hidden = true;
      showToast(data.error || "Failed to load folder", "error");
      return;
    }

    state.mediaRoot = data.media_root;
    state.role = data.role === "admin" ? "admin" : "user";
    state.folders = data.folders || [];
    state.files = data.files || [];
    state.capabilities = data.capabilities || { ffmpeg: false };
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

    const counts = data.counts || {};
    for (const key of ["all", "video", "image", "audio", "file"]) {
      const badge = document.getElementById(`count-${key}`);
      if (badge) badge.textContent = counts[key] ?? 0;
    }

    if (data.user && els.sidebarUserRow) {
      els.sidebarUserRow.hidden = false;
      els.vaultUserBadge.textContent = `${data.user} · ${state.role === "admin" ? "admin" : "read/write"}`;
      els.adminPanelLink.hidden = state.role !== "admin";
    }
    if (els.adminPanelLinkMobile) {
      els.adminPanelLinkMobile.hidden = state.role !== "admin";
    }
    if (els.myCreatedBtn) {
      els.myCreatedBtn.hidden = state.role === "admin";
      if (state.role === "admin") state.onlyOwned = false;
    }

    const free = formatBytes(data.storage.free_bytes);
    const total = formatBytes(data.storage.total_bytes);
    const usedPct = data.storage.total_bytes
      ? Math.min(100, Math.round((data.storage.used_bytes / data.storage.total_bytes) * 100))
      : 0;

    els.storagePill.textContent = `${free} free / ${total}`;
    els.storagePct.textContent = `${usedPct}% used`;
    els.storageBar.style.width = `${usedPct}%`;
    els.storagePath.textContent = data.media_root;
    els.storagePath.title = data.media_root;

    renderBreadcrumbs(data.dir);
    renderFilteredGrid();
  } catch {
    if (seq === state.loadSeq) {
      els.mediaGrid.innerHTML = "";
      if (els.quickAccess) els.quickAccess.hidden = true;
      showToast("Connection error while loading folder", "error");
    }
  } finally {
    if (seq === state.loadSeq && els.storageCard) {
      els.storageCard.classList.remove("is-loading");
    }
  }
}

function renderBreadcrumbs(dir) {
  els.breadcrumbs.innerHTML = "";
  const rootBtn = document.createElement("button");
  rootBtn.type = "button";
  rootBtn.className = "crumb";
  rootBtn.textContent = "Root";
  rootBtn.addEventListener("click", () => {
    setDir("");
    loadDirectory();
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
      setDir(target);
      loadDirectory();
    });
    els.breadcrumbs.appendChild(btn);
  }
  els.breadcrumbs.scrollLeft = els.breadcrumbs.scrollWidth;
}

const TYPE_ORDER = { video: 0, image: 1, audio: 2, file: 3 };

function sortFiles(files) {
  const list = [...files];
  if (state.sort === "newest") {
    list.sort((a, b) => b.modified - a.modified || a.name.localeCompare(b.name));
  } else if (state.sort === "largest") {
    list.sort((a, b) => b.size - a.size || a.name.localeCompare(b.name));
  } else if (state.sort === "type") {
    list.sort(
      (a, b) =>
        (TYPE_ORDER[a.kind] ?? 9) - (TYPE_ORDER[b.kind] ?? 9) || a.name.localeCompare(b.name)
    );
  } else {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }
  return list;
}

function renderFilteredGrid() {
  const q = state.search.trim().toLowerCase();
  let folders = q
    ? state.folders.filter((f) => f.name.toLowerCase().includes(q))
    : state.folders;
  let filteredFiles = q
    ? state.files.filter((f) => f.name.toLowerCase().includes(q))
    : state.files;
  if (state.onlyOwned) {
    folders = folders.filter((f) => f.owned || f.can_delete);
    filteredFiles = filteredFiles.filter((f) => f.owned || f.can_delete);
  }
  const files = sortFiles(filteredFiles);

  state.visibleFiles = files;
  const totalCount = folders.length + files.length;
  els.itemCount.textContent = `${totalCount} ${totalCount === 1 ? "item" : "items"}`;

  renderGrid(folders, files);
  triggerVaultEnter();
}

function updateBulkBar() {
  const count = state.selectedPaths.size;
  if (els.bulkCount) {
    els.bulkCount.textContent = `${count} selected`;
  }
  if (els.bulkMove) {
    els.bulkMove.disabled = count === 0;
  }
  if (els.bulkBar) {
    els.bulkBar.hidden = !state.selectMode;
  }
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
  renderFilteredGrid();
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

const DOT_MENU_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8"></circle><circle cx="12" cy="12" r="1.8"></circle><circle cx="12" cy="19" r="1.8"></circle></svg>`;

function closeFolderDotMenu() {
  state.dotMenuFolder = null;
  if (els.folderDotMenu) els.folderDotMenu.hidden = true;
}

function openFolderDotMenu(anchorEl, folder, coords = null) {
  if (!els.folderDotMenu || !folder) return;
  if (!coords && state.dotMenuFolder && state.dotMenuFolder.path === folder.path && !els.folderDotMenu.hidden) {
    closeFolderDotMenu();
    return;
  }
  state.dotMenuFolder = folder;
  const canManage = state.role === "admin" || Boolean(folder.can_delete);
  if (els.folderMenuRename) els.folderMenuRename.hidden = !canManage;
  if (els.folderMenuDelete) els.folderMenuDelete.hidden = !canManage;

  els.folderDotMenu.hidden = false;
  const menuRect = els.folderDotMenu.getBoundingClientRect();
  const margin = 8;
  let left = 0;
  let top = 0;
  if (coords) {
    left = coords.x;
    top = coords.y;
  } else if (anchorEl) {
    const rect = anchorEl.getBoundingClientRect();
    left = rect.right - menuRect.width;
    top = rect.bottom + 6;
  }
  left = Math.max(margin, Math.min(left, window.innerWidth - menuRect.width - margin));
  top = Math.max(margin, Math.min(top, window.innerHeight - menuRect.height - margin));
  els.folderDotMenu.style.left = `${left}px`;
  els.folderDotMenu.style.top = `${top}px`;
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
    const locLabel = state.moveBrowseDir ? `"${state.moveBrowseDir}"` : "Root";
    els.moveNewLabel.textContent = `Create a new folder inside ${locLabel} & move here`;
  }
  if (els.moveCrumbs) {
    els.moveCrumbs.innerHTML = "";
    const rootBtn = document.createElement("button");
    rootBtn.type = "button";
    rootBtn.className = "move-crumb-btn";
    rootBtn.textContent = "Root";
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
    const params = new URLSearchParams({ dir: state.moveBrowseDir, kind: "all" });
    const res = await PocketAPI.apiFetch(`/api/media?${params.toString()}`);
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
          <span class="quick-folder-icon" style="width:26px;height:26px;border-radius:7px;">${MINI_ICONS.folder}</span>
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

function createQuickFolder(folder, openFolder) {
  const card = document.createElement("div");
  card.className = "quick-folder";
  if (state.selectedPaths.has(folder.path)) card.classList.add("is-selected");
  card.setAttribute("role", "button");
  card.tabIndex = 0;
  card.title = folder.name;

  const check = document.createElement("span");
  check.className = "pn-select-check";
  check.setAttribute("aria-hidden", "true");
  check.textContent = "✓";

  const top = document.createElement("span");
  top.className = "quick-folder-top";
  const icon = document.createElement("span");
  icon.className = "quick-folder-icon";
  icon.innerHTML = MINI_ICONS.folder;

  const dotBtn = document.createElement("button");
  dotBtn.type = "button";
  dotBtn.className = "dot-menu-btn";
  dotBtn.title = "Folder actions";
  dotBtn.setAttribute("aria-label", `Actions for folder ${folder.name}`);
  dotBtn.innerHTML = DOT_MENU_ICON;
  dotBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openFolderDotMenu(dotBtn, folder);
  });

  top.append(icon, dotBtn);

  const name = document.createElement("span");
  name.className = "quick-folder-name";
  name.textContent = folder.name;

  const meta = document.createElement("span");
  meta.className = "quick-folder-meta";
  meta.textContent = "Folder";

  card.append(check, top, name, meta);
  const activate = () => {
    if (state.selectMode) {
      toggleSelectPath(folder.path, card);
      return;
    }
    openFolder();
  };
  card.addEventListener("click", activate);
  card.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    openFolderDotMenu(dotBtn, folder, { x: e.clientX, y: e.clientY });
  });
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      activate();
    }
  });
  return card;
}

function renderGrid(folders, files) {
  els.mediaGrid.innerHTML = "";
  const useQuick = Boolean(els.quickFolders) && !state.search.trim();
  if (els.quickFolders) els.quickFolders.innerHTML = "";
  if (els.quickAccess) {
    els.quickAccess.hidden = !(useQuick && folders.length > 0);
  }
  if (els.quickAccessCount) {
    els.quickAccessCount.textContent = folders.length
      ? `${folders.length} ${folders.length === 1 ? "folder" : "folders"}`
      : "";
  }

  const hasItems = folders.length > 0 || files.length > 0;
  els.emptyState.hidden = hasItems;

  for (const folder of folders) {
    const openFolder = () => {
      setDir(folder.path);
      state.search = "";
      els.searchInput.value = "";
      loadDirectory();
    };

    if (useQuick) {
      els.quickFolders.appendChild(createQuickFolder(folder, openFolder));
      continue;
    }

    const card = document.createElement("article");
    card.className = "card media-card";
    if (state.selectedPaths.has(folder.path)) card.classList.add("is-selected");

    const check = document.createElement("span");
    check.className = "pn-select-check";
    check.setAttribute("aria-hidden", "true");
    check.textContent = "✓";

    const thumb = document.createElement("button");
    thumb.type = "button";
    thumb.className = "media-thumb";
    thumb.innerHTML = `<div class="thumb-type folder">${ICONS.folder}<span class="icon-badge">Folder</span></div>`;
    thumb.addEventListener("click", () => {
      if (state.selectMode) {
        toggleSelectPath(folder.path, card);
        return;
      }
      openFolder();
    });

    const meta = document.createElement("div");
    meta.className = "media-meta";
    const title = document.createElement("strong");
    title.className = "media-name";
    title.textContent = folder.name;
    title.title = folder.name;
    const kind = document.createElement("span");
    kind.className = "media-size";
    kind.textContent = "Folder";
    meta.append(title, kind);

    const actions = document.createElement("div");
    actions.className = "media-actions";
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
    actions.append(openBtn, moveBtn);

    if (state.role === "admin" || folder.can_delete) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn secondary small danger";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => requestDelete(folder.path, folder.name));
      actions.append(delBtn);
    }

    // Dot menu button for folder actions
    const dotMenuBtn = document.createElement("button");
    dotMenuBtn.type = "button";
    dotMenuBtn.className = "dot-menu-btn";
    dotMenuBtn.setAttribute("aria-label", `Actions for folder ${folder.name}`);
    dotMenuBtn.innerHTML = DOT_MENU_ICON;
    dotMenuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openFolderDotMenu(dotMenuBtn, folder);
    });
    actions.append(dotMenuBtn);

    card.addEventListener("click", (e) => {
      if (!state.selectMode || e.target.closest("button, a")) return;
      toggleSelectPath(folder.path, card);
    });
    card.append(check, thumb, meta, actions);
    els.mediaGrid.appendChild(card);

    card.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openFolderDotMenu(dotMenuBtn, folder, { x: e.clientX, y: e.clientY });
    });
  }

  files.forEach((file, idx) => {
    const card = document.createElement("article");
    card.className = "card media-card";
    if (state.selectedPaths.has(file.path)) card.classList.add("is-selected");

    const check = document.createElement("span");
    check.className = "pn-select-check";
    check.setAttribute("aria-hidden", "true");
    check.textContent = "✓";

    const thumb = document.createElement("button");
    thumb.type = "button";
    thumb.className = "media-thumb";
    if (file.kind === "image") {
      const img = document.createElement("img");
      img.src = PocketAPI.mediaUrl(file.url);
      img.alt = file.name;
      img.loading = "lazy";
      thumb.appendChild(img);
    } else if (file.kind === "video") {
      thumb.innerHTML = `<div class="thumb-type video">${ICONS.video}<span class="icon-badge">Movie</span></div>`;
    } else if (file.kind === "audio") {
      thumb.innerHTML = `<div class="thumb-type audio">${ICONS.audio}<span class="icon-badge">Audio</span></div>`;
    } else {
      thumb.innerHTML = `<div class="thumb-type">${ICONS.file}<span class="icon-badge">File</span></div>`;
    }
    thumb.addEventListener("click", () => {
      if (state.selectMode) {
        toggleSelectPath(file.path, card);
        return;
      }
      openPreviewAt(idx);
    });

    const meta = document.createElement("div");
    meta.className = "media-meta";
    const title = document.createElement("strong");
    title.className = "media-name";
    title.textContent = file.name;
    title.title = file.name;
    const size = document.createElement("span");
    size.className = "media-size";
    size.textContent = `${formatBytes(file.size)} · ${file.kind}`;
    meta.append(title, size);

    const actions = document.createElement("div");
    actions.className = "media-actions";

    const dl = document.createElement("a");
    dl.className = "btn secondary small";
    dl.href = PocketAPI.mediaUrl(file.url, { download: "1" });
    dl.textContent = "Save";

    const moveBtn = document.createElement("button");
    moveBtn.type = "button";
    moveBtn.className = "btn secondary small";
    moveBtn.textContent = "Move";
    moveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openMoveModal([{ path: file.path, name: file.name, isDir: false }]);
    });
    actions.append(dl, moveBtn);

    if (state.role === "admin" || file.can_delete) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn secondary small danger";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => requestDelete(file.path, file.name));
      actions.append(delBtn);
    }
    card.addEventListener("click", (e) => {
      if (!state.selectMode || e.target.closest("button, a")) return;
      toggleSelectPath(file.path, card);
    });
    card.append(check, thumb, meta, actions);
    els.mediaGrid.appendChild(card);
  });
}

function stopActiveMedia() {
  if (state.activePlayer) {
    state.activePlayer.destroy();
    state.activePlayer = null;
  }
  els.modalBody.querySelectorAll("video, audio").forEach((media) => {
    media.pause();
    media.removeAttribute("src");
    media.load();
  });
}

function playNextPlayable(currentIndex, expectedKind) {
  for (let i = currentIndex + 1; i < state.visibleFiles.length; i++) {
    const candidate = state.visibleFiles[i];
    if (candidate && candidate.kind === expectedKind) {
      openPreviewAt(i);
      return;
    }
  }
}

function openPreviewAt(index) {
  if (index < 0 || index >= state.visibleFiles.length) return;
  stopActiveMedia();
  state.previewIndex = index;
  const file = state.visibleFiles[index];

  const mediaSrc = PocketAPI.mediaUrl(file.url);
  const downloadSrc = PocketAPI.mediaUrl(file.url, { download: "1" });

  els.modalTitle.textContent = file.name;
  els.modalDownload.href = downloadSrc;
  els.modalPrev.disabled = index === 0;
  els.modalNext.disabled = index === state.visibleFiles.length - 1;
  els.modalBody.innerHTML = "";

  if (file.kind === "image") {
    state.activePlayer = window.PocketPlayer.createImageViewer(
      els.modalBody,
      { ...file, url: mediaSrc, downloadUrl: downloadSrc },
      {
        canPrev: index > 0,
        canNext: index < state.visibleFiles.length - 1,
        onPrev: () => openPreviewAt(index - 1),
        onNext: () => openPreviewAt(index + 1),
      }
    );
  } else if (file.kind === "video") {
    state.activePlayer = window.PocketPlayer.createVideoPlayer(
      els.modalBody,
      { ...file, url: mediaSrc, downloadUrl: downloadSrc },
      state.capabilities,
      { onEnded: () => playNextPlayable(index, "video") }
    );
  } else if (file.kind === "audio") {
    state.activePlayer = window.PocketPlayer.createAudioPlayer(
      els.modalBody,
      { ...file, url: mediaSrc, downloadUrl: downloadSrc },
      {
        onEnded: () => playNextPlayable(index, "audio"),
        playlist: state.visibleFiles.filter((f) => f.kind === "audio"),
        currentPath: file.path,
        onSelect: (path) => {
          const nextIndex = state.visibleFiles.findIndex((f) => f.path === path);
          if (nextIndex >= 0) openPreviewAt(nextIndex);
        },
      }
    );
  } else {
    const p = document.createElement("p");
    p.textContent = "No preview available. Use Save to download.";
    els.modalBody.appendChild(p);
  }

  els.modal.hidden = false;
}

function closePreview() {
  stopActiveMedia();
  els.modal.hidden = true;
  els.modalBody.innerHTML = "";
  state.previewIndex = -1;
}

function requestDelete(path, name) {
  state.pendingDelete = { path, name };
  els.deleteDesc.textContent = `"${name}" will be permanently deleted.`;
  els.deleteModal.hidden = false;
  els.deleteConfirm.focus();
}

function closeDeleteModal() {
  state.pendingDelete = null;
  els.deleteModal.hidden = true;
}

function openRenameModal(folder) {
  if (!els.renameModal || !folder) return;
  state.renamingFolder = folder;
  els.renameInput.value = folder.name;
  els.renameModal.hidden = false;
  els.renameInput.focus();
  els.renameInput.select();
}

function closeRenameModal() {
  state.renamingFolder = null;
  if (els.renameModal) els.renameModal.hidden = true;
}

async function confirmDelete() {
  if (!state.pendingDelete) return;
  const { path, name } = state.pendingDelete;
  els.deleteConfirm.disabled = true;
  try {
    const res = await PocketAPI.apiFetch("/api/media/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path }),
    });
    if (res.status === 401) {
      PocketAPI.clearToken();
      window.location.replace("/login.html");
      return;
    }
    if (res.ok) {
      closeDeleteModal();
      showToast(`Deleted "${name}"`, "success");
      await loadDirectory();
    } else {
      const data = await res.json().catch(() => ({}));
      showToast(data.error || "Delete failed", "error");
    }
  } finally {
    els.deleteConfirm.disabled = false;
  }
}

async function handleUploads(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  closeSidebar();
  if (state.uploadController) {
    showToast("An upload batch is already running", "info");
    return;
  }

  els.uploadProgress.hidden = false;
  els.uploadBar.style.width = "0%";
  els.uploadPct.textContent = "0%";
  els.uploadLabel.textContent = `Preparing ${files.length} ${files.length === 1 ? "file" : "files"}…`;

  const controller = PocketAPI.uploadBatch(files, {
    concurrency: 3,
    buildUrl: (file) => {
      const params = new URLSearchParams({ dir: state.dir, name: file.name });
      return PocketAPI.apiUrl(`/api/media/upload?${params.toString()}`);
    },
    onUnauthorized: () => {
      PocketAPI.clearToken();
      window.location.replace("/login.html");
    },
    onProgress: ({ total, completed, activeName, pct }) => {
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
        res.uploaded > 0 ? `Canceled (${res.uploaded} saved before cancel)` : "Upload canceled",
        "info",
      );
    } else if (res.failed === 0 && res.uploaded > 0) {
      showToast(`Saved ${res.uploaded} ${res.uploaded === 1 ? "file" : "files"} to phone`, "success");
    } else if (res.uploaded > 0 && res.failed > 0) {
      const firstErr = res.errors[0]?.error || "error";
      showToast(`Saved ${res.uploaded}/${res.total} files (${res.failed} failed: ${firstErr})`, "error");
    } else if (res.failed > 0) {
      const firstErr = res.errors[0]?.error || "Upload failed";
      showToast(`Upload failed: ${firstErr}`, "error");
    }
  } finally {
    state.uploadController = null;
    els.uploadProgress.hidden = true;
    els.uploadBar.style.width = "0%";
    els.fileInput.value = "";
    els.fileInputMobile.value = "";
    await loadDirectory();
  }
}

if (els.menuBtn) els.menuBtn.addEventListener("click", openSidebar);
if (els.sidebarClose) els.sidebarClose.addEventListener("click", closeSidebar);
if (els.sidebarBackdrop) els.sidebarBackdrop.addEventListener("click", closeSidebar);

if (els.sidebar) {
  let swipeStartX = 0;
  let swipeStartY = 0;
  els.sidebar.addEventListener(
    "touchstart",
    (e) => {
      if (!els.sidebar.classList.contains("open") || !e.touches.length) return;
      swipeStartX = e.touches[0].clientX;
      swipeStartY = e.touches[0].clientY;
    },
    { passive: true }
  );
  els.sidebar.addEventListener(
    "touchend",
    (e) => {
      if (!els.sidebar.classList.contains("open") || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - swipeStartX;
      const dy = Math.abs(e.changedTouches[0].clientY - swipeStartY);
      if (dx < -55 && dy < 60) {
        closeSidebar();
      }
    },
    { passive: true }
  );
}

async function handleLogout() {
  try {
    await PocketAPI.apiFetch("/api/auth/logout", { method: "POST" });
  } catch {
    // Ignore network error during logout
  }
  PocketAPI.clearToken();
  window.location.replace("/login.html");
}

els.logoutBtn.addEventListener("click", handleLogout);
if (els.logoutBtnMobile) {
  els.logoutBtnMobile.addEventListener("click", handleLogout);
}

els.refreshBtn.addEventListener("click", () => loadDirectory());

function openMkdirModal() {
  closeSidebar();
  els.mkdirInput.value = "";
  els.mkdirModal.hidden = false;
  els.mkdirInput.focus();
}

els.mkdirBtn.addEventListener("click", openMkdirModal);
if (els.mkdirBtnMobile) {
  els.mkdirBtnMobile.addEventListener("click", openMkdirModal);
}

function closeMkdirModal() {
  els.mkdirModal.hidden = true;
}

els.mkdirCancel.addEventListener("click", closeMkdirModal);
els.mkdirCancelBg.addEventListener("click", closeMkdirModal);

els.mkdirForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = els.mkdirInput.value.trim();
  if (!name) return;
  const res = await PocketAPI.apiFetch("/api/media/mkdir", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dir: state.dir, name }),
  });
  if (res.status === 401) {
    PocketAPI.clearToken();
    window.location.replace("/login.html");
    return;
  }
  if (res.ok) {
    closeMkdirModal();
    showToast(`Created folder "${name}"`, "success");
    await loadDirectory();
  } else {
    const data = await res.json().catch(() => ({}));
    showToast(data.error || "Could not create folder", "error");
  }
});

els.deleteCancel.addEventListener("click", closeDeleteModal);
els.deleteCancelBg.addEventListener("click", closeDeleteModal);
els.deleteConfirm.addEventListener("click", confirmDelete);

if (els.renameCancel) els.renameCancel.addEventListener("click", closeRenameModal);
if (els.renameCancelBg) els.renameCancelBg.addEventListener("click", closeRenameModal);
if (els.renameForm) {
  els.renameForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.renamingFolder) return;
    const newName = els.renameInput.value.trim();
    if (!newName || newName === state.renamingFolder.name) {
      closeRenameModal();
      return;
    }
    const res = await PocketAPI.apiFetch("/api/media/rename", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: state.renamingFolder.path, new_name: newName }),
    });
    if (res.status === 401) {
      PocketAPI.clearToken();
      window.location.replace("/login.html");
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      closeRenameModal();
      showToast(`Renamed folder to "${newName}"`, "success");
      await loadDirectory();
    } else {
      showToast(data.error || "Rename failed", "error");
    }
  });
}

if (els.folderMenuRename) {
  els.folderMenuRename.addEventListener("click", () => {
    const target = state.dotMenuFolder;
    closeFolderDotMenu();
    if (target) openRenameModal(target);
  });
}
if (els.folderMenuMove) {
  els.folderMenuMove.addEventListener("click", () => {
    const target = state.dotMenuFolder;
    closeFolderDotMenu();
    if (target) openMoveModal([{ path: target.path, name: target.name, isDir: true }]);
  });
}
if (els.folderMenuDelete) {
  els.folderMenuDelete.addEventListener("click", () => {
    const target = state.dotMenuFolder;
    closeFolderDotMenu();
    if (target) requestDelete(target.path, target.name);
  });
}

document.addEventListener("click", (e) => {
  if (els.folderDotMenu && !els.folderDotMenu.hidden && !e.target.closest("#folder-dot-menu, .dot-menu-btn")) {
    closeFolderDotMenu();
  }
});
window.addEventListener("scroll", closeFolderDotMenu, true);
window.addEventListener("resize", closeFolderDotMenu);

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
    if (state.onlyOwned) {
      folders = folders.filter((f) => f.owned || f.can_delete);
      files = files.filter((f) => f.owned || f.can_delete);
    }
    const allPaths = [...folders.map((f) => f.path), ...files.map((f) => f.path)];
    const allSelected = allPaths.length > 0 && allPaths.every((p) => state.selectedPaths.has(p));
    state.selectedPaths.clear();
    if (!allSelected) {
      allPaths.forEach((p) => state.selectedPaths.add(p));
    }
    updateBulkBar();
    renderFilteredGrid();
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
if (els.moveCancelBg) els.moveCancelBg.addEventListener("click", closeMoveModal);
if (els.moveNewInput) els.moveNewInput.addEventListener("input", syncMoveSubmitLabel);
if (els.moveForm) {
  els.moveForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!state.moveItems.length) return;
    const newFolder = els.moveNewInput ? els.moveNewInput.value.trim() : "";
    if (els.moveSubmit) els.moveSubmit.disabled = true;
    try {
      const res = await PocketAPI.apiFetch("/api/media/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paths: state.moveItems.map((i) => i.path),
          dest_dir: state.moveBrowseDir,
          new_folder: newFolder,
        }),
      });
      if (res.status === 401) {
        PocketAPI.clearToken();
        window.location.replace("/login.html");
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const count = (data.moved || state.moveItems).length;
        const targetLabel = data.dest_dir || "Root";
        closeMoveModal();
        if (state.selectMode) setSelectMode(false);
        showToast(
          `Moved ${count} ${count === 1 ? "item" : "items"} to "${targetLabel}"`,
          "success"
        );
        await loadDirectory();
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

els.cancelUpload.addEventListener("click", () => {
  if (state.uploadController) state.uploadController.cancel();
});

els.searchInput.addEventListener("input", (e) => {
  state.search = e.target.value;
  renderFilteredGrid();
});

els.sortSelect.addEventListener("change", (e) => {
  state.sort = e.target.value;
  localStorage.setItem("pn_vault_sort", state.sort);
  renderFilteredGrid();
});

if (els.myCreatedBtn) {
  els.myCreatedBtn.addEventListener("click", () => {
    state.onlyOwned = !state.onlyOwned;
    els.myCreatedBtn.classList.toggle("active-pill", state.onlyOwned);
    els.myCreatedBtn.setAttribute("aria-pressed", String(state.onlyOwned));
    renderFilteredGrid();
  });
}

els.viewGridBtn.addEventListener("click", () => {
  state.view = "grid";
  localStorage.setItem("pn_vault_view", "grid");
  applyViewMode();
});

els.viewListBtn.addEventListener("click", () => {
  state.view = "list";
  localStorage.setItem("pn_vault_view", "list");
  applyViewMode();
});

els.fileInput.addEventListener("change", (e) => handleUploads(e.target.files));
els.fileInputMobile.addEventListener("change", (e) => handleUploads(e.target.files));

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

document.querySelectorAll("[data-kind]").forEach((btn) => {
  btn.addEventListener("click", () => setKind(btn.dataset.kind));
});

els.modalPrev.addEventListener("click", () => openPreviewAt(state.previewIndex - 1));
els.modalNext.addEventListener("click", () => openPreviewAt(state.previewIndex + 1));
els.modalClose.addEventListener("click", closePreview);
els.modalCloseBg.addEventListener("click", closePreview);

window.addEventListener("popstate", () => {
  state.dir = readDirFromHash();
  loadDirectory();
});

document.addEventListener("keydown", (e) => {
  if (els.folderDotMenu && !els.folderDotMenu.hidden && e.key === "Escape") closeFolderDotMenu();
  if (els.renameModal && !els.renameModal.hidden && e.key === "Escape") closeRenameModal();
  if (els.moveModal && !els.moveModal.hidden && e.key === "Escape") closeMoveModal();
  if (!els.mkdirModal.hidden && e.key === "Escape") closeMkdirModal();
  if (!els.deleteModal.hidden && e.key === "Escape") closeDeleteModal();
  if (els.modal.hidden) return;
  if (e.key === "Escape" && !document.fullscreenElement) closePreview();
  if (e.key === "ArrowLeft" && state.previewIndex > 0) openPreviewAt(state.previewIndex - 1);
  if (e.key === "ArrowRight" && state.previewIndex < state.visibleFiles.length - 1) {
    openPreviewAt(state.previewIndex + 1);
  }
});

window.addEventListener("resize", () => updateTubelightIndicator(true));
window.addEventListener("load", () => updateTubelightIndicator(true));

els.sortSelect.value = state.sort;
applyViewMode();
updateTubelightIndicator(true);
renderVaultSkeletons(8);
PocketAPI.ensureBackendReady(false).then(() => loadDirectory());
