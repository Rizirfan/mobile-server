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
  activeXhr: null,
  uploadCanceled: false,
  pendingDelete: null,
  activePlayer: null,
  capabilities: { ffmpeg: false },
};

const els = {
  sidebar: document.getElementById("vault-sidebar"),
  sidebarBackdrop: document.getElementById("sidebar-backdrop"),
  menuBtn: document.getElementById("menu-btn"),
  sidebarClose: document.getElementById("sidebar-close"),
  logoutBtn: document.getElementById("logout-btn"),
  vaultHeading: document.getElementById("vault-heading"),
  itemCount: document.getElementById("item-count"),
  storagePath: document.getElementById("storage-path"),
  storagePill: document.getElementById("storage-pill"),
  storagePct: document.getElementById("storage-pct"),
  storageBar: document.getElementById("storage-bar"),
  breadcrumbs: document.getElementById("breadcrumbs"),
  mediaGrid: document.getElementById("media-grid"),
  emptyState: document.getElementById("empty-state"),
  fileInput: document.getElementById("file-input"),
  fileInputMobile: document.getElementById("file-input-mobile"),
  dropzone: document.getElementById("dropzone"),
  refreshBtn: document.getElementById("refresh-btn"),
  mkdirBtn: document.getElementById("mkdir-btn"),
  searchInput: document.getElementById("search-input"),
  sortSelect: document.getElementById("sort-select"),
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
  deleteModal: document.getElementById("delete-modal"),
  deleteDesc: document.getElementById("delete-desc"),
  deleteCancel: document.getElementById("delete-cancel"),
  deleteCancelBg: document.getElementById("delete-cancel-bg"),
  deleteConfirm: document.getElementById("delete-confirm"),
  sidebarUserRow: document.getElementById("sidebar-user-row"),
  vaultUserBadge: document.getElementById("vault-user-badge"),
  adminPanelLink: document.getElementById("admin-panel-link"),
  toastStack: document.getElementById("toast-stack"),
  quickAccess: document.getElementById("quick-access"),
  quickFolders: document.getElementById("quick-folders"),
  quickAccessCount: document.getElementById("quick-access-count"),
  railStorageBadge: document.getElementById("rail-storage-badge"),
  railStorageRing: document.getElementById("rail-storage-ring"),
  railStoragePct: document.getElementById("rail-storage-pct"),
  railLegendUsed: document.getElementById("rail-legend-used"),
  railLegendFree: document.getElementById("rail-legend-free"),
  railLegendVideo: document.getElementById("rail-legend-video"),
  railLegendImage: document.getElementById("rail-legend-image"),
  railLegendAudio: document.getElementById("rail-legend-audio"),
  railLegendFile: document.getElementById("rail-legend-file"),
  railRecent: document.getElementById("rail-recent"),
  railRecentCount: document.getElementById("rail-recent-count"),
  railRecentEmpty: document.getElementById("rail-recent-empty"),
  railRole: document.getElementById("rail-role"),
  railRoot: document.getElementById("rail-root"),
  railItems: document.getElementById("rail-items"),
  vaultWorkspaceSub: document.getElementById("vault-workspace-sub"),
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
}

function closeSidebar() {
  els.sidebar.classList.remove("open");
  els.sidebarBackdrop.hidden = true;
}

function setDir(dir, pushHash = true) {
  state.dir = dir;
  if (pushHash) {
    const nextHash = dir ? `#dir=${encodeURIComponent(dir)}` : "";
    if (location.hash !== nextHash) {
      history.pushState(null, "", nextHash || location.pathname);
    }
  }
}

function setKind(kind) {
  state.kind = kind;
  els.vaultHeading.textContent = KIND_TITLES[kind] || "All Media";
  document.querySelectorAll("[data-kind]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.kind === kind);
  });
  closeSidebar();
  loadDirectory();
}

function applyViewMode() {
  const isList = state.view === "list";
  els.mediaGrid.classList.toggle("list-view", isList);
  els.viewGridBtn.classList.toggle("active", !isList);
  els.viewListBtn.classList.toggle("active", isList);
}

async function loadDirectory() {
  const params = new URLSearchParams({ dir: state.dir, kind: state.kind });
  try {
    const res = await PocketAPI.apiFetch(`/api/media?${params.toString()}`);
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
    if (!res.ok) {
      if (res.status === 404 && state.dir) {
        setDir("");
        await loadDirectory();
        return;
      }
      showToast(data.error || "Failed to load folder", "error");
      return;
    }

    state.mediaRoot = data.media_root;
    state.role = data.role === "admin" ? "admin" : "user";
    state.folders = data.folders || [];
    state.files = data.files || [];
    state.capabilities = data.capabilities || { ffmpeg: false };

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

    if (els.railStorageBadge) els.railStorageBadge.textContent = `${usedPct}% used`;
    if (els.railStorageRing) els.railStorageRing.style.setProperty("--pct", String(usedPct));
    if (els.railStoragePct) els.railStoragePct.textContent = `${usedPct}%`;
    if (els.railLegendUsed) els.railLegendUsed.textContent = formatBytes(data.storage.used_bytes || 0);
    if (els.railLegendFree) els.railLegendFree.textContent = free;
    if (els.railLegendVideo) els.railLegendVideo.textContent = String(counts.video ?? 0);
    if (els.railLegendImage) els.railLegendImage.textContent = String(counts.image ?? 0);
    if (els.railLegendAudio) els.railLegendAudio.textContent = String(counts.audio ?? 0);
    if (els.railLegendFile) els.railLegendFile.textContent = String(counts.file ?? 0);
    if (els.railRole) {
      els.railRole.textContent = state.role === "admin" ? "Admin" : "Read / write";
    }
    if (els.railRoot) {
      els.railRoot.textContent = data.media_root || "—";
      els.railRoot.title = data.media_root || "";
    }
    if (els.vaultWorkspaceSub) {
      els.vaultWorkspaceSub.textContent = state.role === "admin" ? "Admin workspace" : "Personal vault";
    }

    renderBreadcrumbs(data.dir);
    renderFilteredGrid();
  } catch {
    showToast("Connection error while loading folder", "error");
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
}

function sortFiles(files) {
  const list = [...files];
  if (state.sort === "newest") {
    list.sort((a, b) => b.modified - a.modified || a.name.localeCompare(b.name));
  } else if (state.sort === "largest") {
    list.sort((a, b) => b.size - a.size || a.name.localeCompare(b.name));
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
  if (els.railItems) els.railItems.textContent = String(totalCount);

  renderGrid(folders, files);
  renderRecent();
}

function createQuickFolder(folder, openFolder) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "quick-folder";
  btn.title = folder.name;

  const top = document.createElement("span");
  top.className = "quick-folder-top";
  const icon = document.createElement("span");
  icon.className = "quick-folder-icon";
  icon.innerHTML = MINI_ICONS.folder;
  top.appendChild(icon);

  const name = document.createElement("span");
  name.className = "quick-folder-name";
  name.textContent = folder.name;

  const meta = document.createElement("span");
  meta.className = "quick-folder-meta";
  meta.textContent = "Folder";

  btn.append(top, name, meta);
  btn.addEventListener("click", openFolder);
  return btn;
}

function openRecentFile(file) {
  let idx = state.visibleFiles.findIndex((f) => f.path === file.path);
  if (idx < 0 && state.search) {
    state.search = "";
    els.searchInput.value = "";
    renderFilteredGrid();
    idx = state.visibleFiles.findIndex((f) => f.path === file.path);
  }
  if (idx >= 0) openPreviewAt(idx);
}

function renderRecent() {
  if (!els.railRecent) return;
  els.railRecent.innerHTML = "";
  const recent = [...state.files]
    .sort((a, b) => (b.modified || 0) - (a.modified || 0))
    .slice(0, 5);

  if (els.railRecentCount) {
    const n = state.files.length;
    els.railRecentCount.textContent = n ? `${n} ${n === 1 ? "file" : "files"}` : "";
  }
  if (els.railRecentEmpty) els.railRecentEmpty.hidden = recent.length > 0;

  for (const file of recent) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "recent-item";

    const icon = document.createElement("span");
    icon.className = `recent-icon ${file.kind || "file"}`;
    icon.innerHTML = MINI_ICONS[file.kind] || MINI_ICONS.file;

    const meta = document.createElement("span");
    meta.className = "recent-meta";
    const name = document.createElement("span");
    name.className = "recent-name";
    name.textContent = file.name;
    name.title = file.name;
    const sub = document.createElement("span");
    sub.className = "recent-sub";
    const when = file.modified
      ? new Date(file.modified * 1000).toLocaleDateString([], { month: "short", day: "numeric" })
      : "—";
    sub.textContent = `${formatBytes(file.size)} · ${when}`;
    meta.append(name, sub);

    btn.append(icon, meta);
    btn.addEventListener("click", () => openRecentFile(file));
    els.railRecent.appendChild(btn);
  }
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

    const thumb = document.createElement("button");
    thumb.type = "button";
    thumb.className = "media-thumb";
    thumb.innerHTML = `<div class="thumb-type folder">${ICONS.folder}<span class="icon-badge">Folder</span></div>`;
    thumb.addEventListener("click", openFolder);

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
    actions.append(openBtn);

    if (state.role === "admin" || folder.can_delete) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn secondary small danger";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => requestDelete(folder.path, folder.name));
      actions.append(delBtn);
    }

    card.append(thumb, meta, actions);
    els.mediaGrid.appendChild(card);
  }

  files.forEach((file, idx) => {
    const card = document.createElement("article");
    card.className = "card media-card";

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
    thumb.addEventListener("click", () => openPreviewAt(idx));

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
    actions.append(dl);

    if (state.role === "admin" || file.can_delete) {
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn secondary small danger";
      delBtn.textContent = "Delete";
      delBtn.addEventListener("click", () => requestDelete(file.path, file.name));
      actions.append(delBtn);
    }
    card.append(thumb, meta, actions);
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
    const img = document.createElement("img");
    img.src = mediaSrc;
    img.alt = file.name;
    els.modalBody.appendChild(img);
  } else if (file.kind === "video") {
    state.activePlayer = window.PocketPlayer.createVideoPlayer(
      els.modalBody,
      { ...file, url: mediaSrc, downloadUrl: downloadSrc },
      state.capabilities
    );
  } else if (file.kind === "audio") {
    const audio = document.createElement("audio");
    audio.src = mediaSrc;
    audio.controls = true;
    audio.autoplay = true;
    els.modalBody.appendChild(audio);
  } else {
    const p = document.createElement("p");
    p.textContent = "Preview not available for this file type. Use Save to download it.";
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
  els.deleteDesc.textContent = `"${name}" will be permanently removed from your phone's storage.`;
  els.deleteModal.hidden = false;
  els.deleteConfirm.focus();
}

function closeDeleteModal() {
  state.pendingDelete = null;
  els.deleteModal.hidden = true;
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

function uploadSingleFile(file, index, total) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    state.activeXhr = xhr;
    const params = new URLSearchParams({ dir: state.dir, name: file.name });
    xhr.open("POST", PocketAPI.apiUrl(`/api/media/upload?${params.toString()}`));
    xhr.withCredentials = !PocketAPI.getBackendUrl();
    for (const [k, v] of Object.entries(PocketAPI.authHeaders())) {
      xhr.setRequestHeader(k, v);
    }

    xhr.upload.addEventListener("progress", (e) => {
      if (!e.lengthComputable) return;
      const pct = Math.round((e.loaded / e.total) * 100);
      els.uploadLabel.textContent = `Uploading (${index + 1}/${total}): ${file.name}`;
      els.uploadPct.textContent = `${pct}%`;
      els.uploadBar.style.width = `${pct}%`;
    });

    xhr.addEventListener("load", () => {
      state.activeXhr = null;
      if (xhr.status === 401) {
        PocketAPI.clearToken();
        window.location.replace("/login.html");
        reject(new Error("Authentication required"));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        let msg = `HTTP ${xhr.status}`;
        try {
          const parsed = JSON.parse(xhr.responseText || "{}");
          if (parsed.error) msg = parsed.error;
        } catch {
          if (xhr.responseText) msg = xhr.responseText;
        }
        reject(new Error(msg));
      }
    });

    xhr.addEventListener("abort", () => {
      state.activeXhr = null;
      reject(new Error("Upload canceled"));
    });

    xhr.addEventListener("error", () => {
      state.activeXhr = null;
      reject(new Error("Network error during upload"));
    });

    xhr.send(file);
  });
}

async function handleUploads(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  closeSidebar();
  state.uploadCanceled = false;
  els.uploadProgress.hidden = false;

  let uploadedCount = 0;
  try {
    for (let i = 0; i < files.length; i++) {
      if (state.uploadCanceled) break;
      await uploadSingleFile(files[i], i, files.length);
      uploadedCount += 1;
    }
    if (uploadedCount > 0) {
      showToast(`Saved ${uploadedCount} ${uploadedCount === 1 ? "file" : "files"} to phone`, "success");
    }
  } catch (err) {
    showToast(err.message === "Upload canceled" ? "Upload canceled" : `Upload failed: ${err.message}`, "error");
  } finally {
    state.activeXhr = null;
    els.uploadProgress.hidden = true;
    els.uploadBar.style.width = "0%";
    els.fileInput.value = "";
    els.fileInputMobile.value = "";
    await loadDirectory();
  }
}

els.menuBtn.addEventListener("click", openSidebar);
els.sidebarClose.addEventListener("click", closeSidebar);
els.sidebarBackdrop.addEventListener("click", closeSidebar);

els.logoutBtn.addEventListener("click", async () => {
  try {
    await PocketAPI.apiFetch("/api/auth/logout", { method: "POST" });
  } catch {
    // Ignore network error during logout
  }
  PocketAPI.clearToken();
  window.location.replace("/login.html");
});

els.refreshBtn.addEventListener("click", () => loadDirectory());

els.mkdirBtn.addEventListener("click", () => {
  closeSidebar();
  els.mkdirInput.value = "";
  els.mkdirModal.hidden = false;
  els.mkdirInput.focus();
});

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

els.cancelUpload.addEventListener("click", () => {
  state.uploadCanceled = true;
  if (state.activeXhr) state.activeXhr.abort();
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
  if (!els.mkdirModal.hidden && e.key === "Escape") closeMkdirModal();
  if (!els.deleteModal.hidden && e.key === "Escape") closeDeleteModal();
  if (els.modal.hidden) return;
  if (e.key === "Escape" && !document.fullscreenElement) closePreview();
  if (e.key === "ArrowLeft" && state.previewIndex > 0) openPreviewAt(state.previewIndex - 1);
  if (e.key === "ArrowRight" && state.previewIndex < state.visibleFiles.length - 1) {
    openPreviewAt(state.previewIndex + 1);
  }
});

els.sortSelect.value = state.sort;
applyViewMode();
PocketAPI.ensureBackendReady(false).then(() => loadDirectory());
