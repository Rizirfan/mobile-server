const state = {
  dir: "",
  kind: "all",
  search: "",
  view: localStorage.getItem("pn_vault_view") === "list" ? "list" : "grid",
  mediaRoot: "",
  folders: [],
  files: [],
  visibleFiles: [],
  previewIndex: -1,
};

const els = {
  loginView: document.getElementById("login-view"),
  vaultView: document.getElementById("vault-view"),
  authedControls: document.getElementById("authed-controls"),
  loginForm: document.getElementById("login-form"),
  loginUser: document.getElementById("login-user"),
  loginPass: document.getElementById("login-pass"),
  loginError: document.getElementById("login-error"),
  logoutBtn: document.getElementById("logout-btn"),
  itemCount: document.getElementById("item-count"),
  storagePath: document.getElementById("storage-path"),
  storagePill: document.getElementById("storage-pill"),
  storagePct: document.getElementById("storage-pct"),
  storageBar: document.getElementById("storage-bar"),
  breadcrumbs: document.getElementById("breadcrumbs"),
  mediaGrid: document.getElementById("media-grid"),
  emptyState: document.getElementById("empty-state"),
  fileInput: document.getElementById("file-input"),
  dropzone: document.getElementById("dropzone"),
  mkdirBtn: document.getElementById("mkdir-btn"),
  searchInput: document.getElementById("search-input"),
  viewGridBtn: document.getElementById("view-grid"),
  viewListBtn: document.getElementById("view-list"),
  uploadProgress: document.getElementById("upload-progress"),
  uploadLabel: document.getElementById("upload-label"),
  uploadPct: document.getElementById("upload-pct"),
  uploadBar: document.getElementById("upload-bar"),
  modal: document.getElementById("preview-modal"),
  modalTitle: document.getElementById("modal-title"),
  modalBody: document.getElementById("modal-body"),
  modalDownload: document.getElementById("modal-download"),
  modalPrev: document.getElementById("modal-prev"),
  modalNext: document.getElementById("modal-next"),
  modalClose: document.getElementById("modal-close"),
  modalCloseBg: document.getElementById("modal-close-bg"),
};

const ICONS = {
  folder: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>`,
  video: `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polygon points="10 8 16 12 10 16 10 8" fill="currentColor"></polygon></svg>`,
  audio: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`,
  file: `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`,
};

function formatBytes(bytes) {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}

function applyViewMode() {
  const isList = state.view === "list";
  els.mediaGrid.classList.toggle("list-view", isList);
  els.viewGridBtn.classList.toggle("active", !isList);
  els.viewListBtn.classList.toggle("active", isList);
}

async function checkAuth() {
  const res = await fetch("/api/auth/me", { cache: "no-store" });
  const data = await res.json();
  if (data.authenticated) {
    els.loginView.hidden = true;
    els.vaultView.hidden = false;
    els.authedControls.hidden = false;
    applyViewMode();
    await loadDirectory();
  } else {
    els.loginView.hidden = false;
    els.vaultView.hidden = true;
    els.authedControls.hidden = true;
  }
}

async function loadDirectory() {
  const params = new URLSearchParams({ dir: state.dir, kind: state.kind });
  const res = await fetch(`/api/media?${params.toString()}`, { cache: "no-store" });
  if (res.status === 401) {
    await checkAuth();
    return;
  }
  const data = await res.json();
  state.mediaRoot = data.media_root;
  state.folders = data.folders || [];
  state.files = data.files || [];

  const free = formatBytes(data.storage.free_bytes);
  const total = formatBytes(data.storage.total_bytes);
  const usedPct = data.storage.total_bytes
    ? Math.min(100, Math.round((data.storage.used_bytes / data.storage.total_bytes) * 100))
    : 0;

  els.storagePill.textContent = `${free} free / ${total}`;
  els.storagePct.textContent = `${usedPct}% used`;
  els.storageBar.style.width = `${usedPct}%`;
  els.storagePath.textContent = data.media_root;

  renderBreadcrumbs(data.dir);
  renderFilteredGrid();
}

function renderBreadcrumbs(dir) {
  els.breadcrumbs.innerHTML = "";
  const rootBtn = document.createElement("button");
  rootBtn.type = "button";
  rootBtn.className = "crumb";
  rootBtn.textContent = "Root";
  rootBtn.addEventListener("click", () => {
    state.dir = "";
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
      state.dir = target;
      loadDirectory();
    });
    els.breadcrumbs.appendChild(btn);
  }
}

function renderFilteredGrid() {
  const q = state.search.trim().toLowerCase();
  const folders = q
    ? state.folders.filter((f) => f.name.toLowerCase().includes(q))
    : state.folders;
  const files = q
    ? state.files.filter((f) => f.name.toLowerCase().includes(q))
    : state.files;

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

    const thumb = document.createElement("button");
    thumb.type = "button";
    thumb.className = "media-thumb";
    thumb.innerHTML = `<div class="thumb-type folder">${ICONS.folder}<span class="icon-badge">Folder</span></div>`;
    thumb.addEventListener("click", () => {
      state.dir = folder.path;
      state.search = "";
      els.searchInput.value = "";
      loadDirectory();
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
    openBtn.addEventListener("click", () => {
      state.dir = folder.path;
      state.search = "";
      els.searchInput.value = "";
      loadDirectory();
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn secondary small danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => deletePath(folder.path, folder.name));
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
      img.src = file.url;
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
    dl.href = `${file.url}?download=1`;
    dl.textContent = "Save";

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn secondary small danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => deletePath(file.path, file.name));

    actions.append(dl, delBtn);
    card.append(thumb, meta, actions);
    els.mediaGrid.appendChild(card);
  });
}

function openPreviewAt(index) {
  if (index < 0 || index >= state.visibleFiles.length) return;
  state.previewIndex = index;
  const file = state.visibleFiles[index];

  els.modalTitle.textContent = file.name;
  els.modalDownload.href = `${file.url}?download=1`;
  els.modalPrev.disabled = index === 0;
  els.modalNext.disabled = index === state.visibleFiles.length - 1;
  els.modalBody.innerHTML = "";

  if (file.kind === "image") {
    const img = document.createElement("img");
    img.src = file.url;
    img.alt = file.name;
    els.modalBody.appendChild(img);
  } else if (file.kind === "video") {
    const video = document.createElement("video");
    video.src = file.url;
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    els.modalBody.appendChild(video);
  } else if (file.kind === "audio") {
    const audio = document.createElement("audio");
    audio.src = file.url;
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
  els.modal.hidden = true;
  els.modalBody.innerHTML = "";
  state.previewIndex = -1;
}

async function deletePath(path, name) {
  if (!confirm(`Delete "${name}" from phone storage?`)) return;
  const res = await fetch("/api/media/delete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });
  if (res.ok) {
    await loadDirectory();
  } else {
    const data = await res.json().catch(() => ({}));
    alert(data.error || "Delete failed");
  }
}

function uploadSingleFile(file, index, total) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const params = new URLSearchParams({ dir: state.dir, name: file.name });
    xhr.open("POST", `/api/media/upload?${params.toString()}`);

    xhr.upload.addEventListener("progress", (e) => {
      if (!e.lengthComputable) return;
      const pct = Math.round((e.loaded / e.total) * 100);
      els.uploadLabel.textContent = `Uploading (${index + 1}/${total}): ${file.name}`;
      els.uploadPct.textContent = `${pct}%`;
      els.uploadBar.style.width = `${pct}%`;
    });

    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(xhr.responseText || `HTTP ${xhr.status}`));
      }
    });

    xhr.addEventListener("error", () => reject(new Error("Network error during upload")));
    xhr.send(file);
  });
}

async function handleUploads(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  els.uploadProgress.hidden = false;

  try {
    for (let i = 0; i < files.length; i++) {
      await uploadSingleFile(files[i], i, files.length);
    }
  } catch (err) {
    alert(`Upload failed: ${err.message}`);
  } finally {
    els.uploadProgress.hidden = true;
    els.uploadBar.style.width = "0%";
    els.fileInput.value = "";
    await loadDirectory();
  }
}

els.loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  els.loginError.hidden = true;
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: els.loginUser.value.trim(),
      password: els.loginPass.value,
    }),
  });
  if (res.ok) {
    els.loginPass.value = "";
    await checkAuth();
  } else {
    const data = await res.json().catch(() => ({}));
    els.loginError.textContent = data.error || "Login failed";
    els.loginError.hidden = false;
  }
});

els.logoutBtn.addEventListener("click", async () => {
  await fetch("/api/auth/logout", { method: "POST" });
  await checkAuth();
});

els.mkdirBtn.addEventListener("click", async () => {
  const name = prompt("New folder name:");
  if (!name || !name.trim()) return;
  const res = await fetch("/api/media/mkdir", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dir: state.dir, name: name.trim() }),
  });
  if (res.ok) {
    await loadDirectory();
  } else {
    const data = await res.json().catch(() => ({}));
    alert(data.error || "Could not create folder");
  }
});

els.searchInput.addEventListener("input", (e) => {
  state.search = e.target.value;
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

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    state.kind = tab.dataset.kind;
    loadDirectory();
  });
});

els.modalPrev.addEventListener("click", () => openPreviewAt(state.previewIndex - 1));
els.modalNext.addEventListener("click", () => openPreviewAt(state.previewIndex + 1));
els.modalClose.addEventListener("click", closePreview);
els.modalCloseBg.addEventListener("click", closePreview);

document.addEventListener("keydown", (e) => {
  if (els.modal.hidden) return;
  if (e.key === "Escape") closePreview();
  if (e.key === "ArrowLeft" && state.previewIndex > 0) openPreviewAt(state.previewIndex - 1);
  if (e.key === "ArrowRight" && state.previewIndex < state.visibleFiles.length - 1) {
    openPreviewAt(state.previewIndex + 1);
  }
});

checkAuth();
