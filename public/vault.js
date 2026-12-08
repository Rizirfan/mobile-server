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
  vector: "Vector DB",
};

const state = {
  dir: readDirFromHash(),
  kind: "all",
  search: "",
  sort: localStorage.getItem("pn_vault_sort") || "name",
  view: localStorage.getItem("pn_vault_view") === "list" ? "list" : "grid",
  mediaRoot: "",
  folders: [],
  files: [],
  visibleFiles: [],
  vectorItems: [],
  vectorSearchTimer: null,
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
  vectorBar: document.getElementById("vector-bar"),
  vectorStatsPill: document.getElementById("vector-stats-pill"),
  vectorReindexBtn: document.getElementById("vector-reindex-btn"),
  vectorAddBtn: document.getElementById("vector-add-btn"),
  vectorAddInlineBtn: document.getElementById("vector-add-inline-btn"),
  vectorModal: document.getElementById("vector-modal"),
  vectorForm: document.getElementById("vector-form"),
  vectorTitleInput: document.getElementById("vector-title-input"),
  vectorContentInput: document.getElementById("vector-content-input"),
  vectorTagsInput: document.getElementById("vector-tags-input"),
  vectorCancel: document.getElementById("vector-cancel"),
  vectorCancelBg: document.getElementById("vector-cancel-bg"),
  vectorSaveSubmit: document.getElementById("vector-save-submit"),
  toastStack: document.getElementById("toast-stack"),
};

const ICONS = {
  folder: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>`,
  video: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polygon points="10 8.5 16 12 10 15.5 10 8.5"></polygon></svg>`,
  audio: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`,
  file: `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`,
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
  els.vectorBar.hidden = kind !== "vector";
  els.searchInput.placeholder =
    kind === "vector" ? "Semantic search across files & notes…" : "Search…";
  closeSidebar();
  if (kind === "vector") {
    loadVectorView();
  } else {
    loadDirectory();
  }
}

function updateVectorStats(stats) {
  if (!stats) return;
  const badge = document.getElementById("count-vector");
  if (badge) badge.textContent = stats.total ?? 0;
  if (els.vectorStatsPill) {
    els.vectorStatsPill.textContent = `${stats.total ?? 0} vectors · ${formatBytes(stats.db_size_bytes || 0)}`;
  }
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
    state.folders = data.folders || [];
    state.files = data.files || [];
    state.capabilities = data.capabilities || { ffmpeg: false };

    const counts = data.counts || {};
    for (const key of ["all", "video", "image", "audio", "file"]) {
      const badge = document.getElementById(`count-${key}`);
      if (badge) badge.textContent = counts[key] ?? 0;
    }
    updateVectorStats(data.vectors);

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
  const folders = q
    ? state.folders.filter((f) => f.name.toLowerCase().includes(q))
    : state.folders;
  const filteredFiles = q
    ? state.files.filter((f) => f.name.toLowerCase().includes(q))
    : state.files;
  const files = sortFiles(filteredFiles);

  state.visibleFiles = files;
  const totalCount = folders.length + files.length;
  els.itemCount.textContent = `${totalCount} ${totalCount === 1 ? "item" : "items"}`;

  renderGrid(folders, files);
}

function renderGrid(folders, files) {
  els.mediaGrid.innerHTML = "";
  const hasItems = folders.length > 0 || files.length > 0;
  els.emptyState.hidden = hasItems;

  for (const folder of folders) {
    const card = document.createElement("article");
    card.className = "card media-card";

    const openFolder = () => {
      setDir(folder.path);
      state.search = "";
      els.searchInput.value = "";
      loadDirectory();
    };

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

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn secondary small danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => requestDelete(folder.path, folder.name));
    actions.append(openBtn, delBtn);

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
      thumb.innerHTML = `<div class="thumb-type">${ICONS.audio}<span class="icon-badge">Audio</span></div>`;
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

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn secondary small danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => requestDelete(file.path, file.name));

    actions.append(dl, delBtn);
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
        reject(new Error(xhr.responseText || `HTTP ${xhr.status}`));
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

async function loadVectorView() {
  const q = state.search.trim();
  try {
    const res = q
      ? await PocketAPI.apiFetch("/api/vectors/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: q, limit: 40, min_score: 0.03 }),
        })
      : await PocketAPI.apiFetch("/api/vectors/list?limit=60");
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
      showToast(data.error || "Failed to load Vector DB", "error");
      return;
    }
    updateVectorStats(data.stats);
    state.vectorItems = data.items || [];
    renderVectorGrid(state.vectorItems, Boolean(q));
  } catch {
    showToast("Connection error while querying Vector DB", "error");
  }
}

function renderVectorGrid(items, isSearch) {
  els.mediaGrid.innerHTML = "";
  els.itemCount.textContent = `${items.length} ${items.length === 1 ? "vector" : "vectors"}`;
  els.emptyState.hidden = items.length > 0;
  els.emptyState.textContent = isSearch
    ? "No matching vectors found"
    : "Vector DB is empty — save a note or click Reindex Files";

  for (const item of items) {
    const card = document.createElement("article");
    card.className = "card media-card vector-card";

    const head = document.createElement("div");
    head.className = "vector-card-head";
    const kindBadge = document.createElement("span");
    kindBadge.className = "badge";
    kindBadge.textContent = item.kind;
    head.appendChild(kindBadge);

    if (typeof item.score === "number") {
      const scoreBadge = document.createElement("span");
      scoreBadge.className = "badge online";
      scoreBadge.textContent = `${Math.round(item.score * 100)}% match`;
      head.appendChild(scoreBadge);
    }

    const meta = document.createElement("div");
    meta.className = "media-meta";
    const title = document.createElement("strong");
    title.className = "media-name";
    title.textContent = item.title || item.id;
    title.title = item.title || item.id;

    const snippet = document.createElement("p");
    snippet.className = "vector-snippet";
    snippet.textContent = item.content || "";

    const tags = Array.isArray(item.metadata?.tags) ? item.metadata.tags : [];
    const sub = document.createElement("span");
    sub.className = "media-size";
    if (item.kind === "file" && item.metadata?.path) {
      sub.textContent = `Path: ${item.metadata.path}`;
    } else if (tags.length) {
      sub.textContent = `Tags: ${tags.join(", ")}`;
    } else {
      sub.textContent = `${item.dim || 256}d vector`;
    }
    meta.append(title, snippet, sub);

    const actions = document.createElement("div");
    actions.className = "media-actions";

    if (item.kind === "file" && item.metadata?.path) {
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "btn secondary small";
      openBtn.textContent = "Locate";
      openBtn.addEventListener("click", () => {
        setDir(item.metadata.folder || "");
        state.search = "";
        els.searchInput.value = "";
        setKind("all");
      });
      actions.appendChild(openBtn);
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn secondary small danger";
    delBtn.textContent = "Remove";
    delBtn.addEventListener("click", async () => {
      const res = await PocketAPI.apiFetch("/api/vectors/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
      if (res.ok) {
        showToast("Removed from Vector DB", "success");
        await loadVectorView();
      } else {
        showToast("Could not remove vector", "error");
      }
    });
    actions.appendChild(delBtn);

    card.append(head, meta, actions);
    els.mediaGrid.appendChild(card);
  }
}

els.refreshBtn.addEventListener("click", () => {
  if (state.kind === "vector") {
    loadVectorView();
  } else {
    loadDirectory();
  }
});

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

function openVectorModal() {
  closeSidebar();
  els.vectorTitleInput.value = "";
  els.vectorContentInput.value = "";
  els.vectorTagsInput.value = "";
  els.vectorModal.hidden = false;
  els.vectorTitleInput.focus();
}

function closeVectorModal() {
  els.vectorModal.hidden = true;
}

els.vectorAddBtn.addEventListener("click", openVectorModal);
els.vectorAddInlineBtn.addEventListener("click", openVectorModal);
els.vectorCancel.addEventListener("click", closeVectorModal);
els.vectorCancelBg.addEventListener("click", closeVectorModal);

els.vectorForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = els.vectorTitleInput.value.trim();
  const rawContent = els.vectorContentInput.value.trim();
  if (!title || !rawContent) return;

  const tags = els.vectorTagsInput.value
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  let kind = "note";
  const metadata = tags.length ? { tags } : {};
  if (rawContent.startsWith("{") || rawContent.startsWith("[")) {
    try {
      metadata.json = JSON.parse(rawContent);
      kind = "json";
    } catch {
      // Keep as plain text note if not valid JSON
    }
  }

  els.vectorSaveSubmit.disabled = true;
  try {
    const res = await PocketAPI.apiFetch("/api/vectors/upsert", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, kind, content: rawContent, metadata }),
    });
    if (res.status === 401) {
      PocketAPI.clearToken();
      window.location.replace("/login.html");
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      closeVectorModal();
      updateVectorStats(data.stats);
      showToast(`Saved "${title}" to Vector DB`, "success");
      if (state.kind === "vector") {
        await loadVectorView();
      }
    } else {
      showToast(data.error || "Could not save vector", "error");
    }
  } finally {
    els.vectorSaveSubmit.disabled = false;
  }
});

els.vectorReindexBtn.addEventListener("click", async () => {
  els.vectorReindexBtn.disabled = true;
  els.vectorReindexBtn.textContent = "Indexing…";
  try {
    const res = await PocketAPI.apiFetch("/api/vectors/reindex", { method: "POST" });
    if (res.status === 401) {
      PocketAPI.clearToken();
      window.location.replace("/login.html");
      return;
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      updateVectorStats(data.stats);
      showToast(`Indexed ${data.indexed} files (${data.scanned} scanned)`, "success");
      await loadVectorView();
    } else {
      showToast(data.error || "Reindex failed", "error");
    }
  } finally {
    els.vectorReindexBtn.disabled = false;
    els.vectorReindexBtn.textContent = "Reindex Files";
  }
});

els.searchInput.addEventListener("input", (e) => {
  state.search = e.target.value;
  if (state.kind === "vector") {
    clearTimeout(state.vectorSearchTimer);
    state.vectorSearchTimer = setTimeout(() => loadVectorView(), 220);
  } else {
    renderFilteredGrid();
  }
});

els.sortSelect.addEventListener("change", (e) => {
  state.sort = e.target.value;
  localStorage.setItem("pn_vault_sort", state.sort);
  renderFilteredGrid();
});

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
  if (!els.vectorModal.hidden && e.key === "Escape") closeVectorModal();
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
loadDirectory();
