import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Check,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  List,
  ListChecks,
  Loader2,
  MoreVertical,
  Music,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AnimatedMenu, ConfirmDialog, EmptyState, ProgressBanner, SkeletonRows, useExiting } from "@/components/ui";
import { CloudLogo } from "@/components/BrandLogo";
import { FileTypeIcon } from "@/components/FileIcons";
import { PhotosView } from "@/components/PhotosView";
import { apiFetch, apiJson, mediaUrl, useAuth } from "@/lib/auth";
import { formatBytes, formatRelativeTime } from "@/lib/format";
import { APP_THEMES } from "@/lib/theme";
import { useToast } from "@/lib/toast";

const NAV_ITEMS = [
  { id: "Home", label: "Home", icon: Home },
  { id: "My Files", label: "My Files", icon: Folder },
  { id: "Photos", label: "Photos", icon: ImageIcon },
  { id: "Recent", label: "Recent", icon: Clock },
  { id: "Starred", label: "Starred", icon: Star },
];

const SUBTITLES = {
  Home: "Your files, always accessible",
  "My Files": "Browse personal folders and documents",
  Photos: "Your images and photos",
  Recent: "Recently modified items",
  Starred: "Quick access to your starred files",
  Settings: "Account and drive preferences",
};

// Photos/videos/audio open in the browser/OS default viewer
// (e.g. the Photos app on mobile) — no custom in-app preview.
const MEDIA_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "gif", "webp", "avif", "svg", "bmp", "heic",
  "mp4", "webm", "mov", "mkv", "m4v", "3gp",
  "mp3", "m4a", "flac", "wav", "ogg", "opus",
]);

function isMediaItem(item) {
  if (!item) return false;
  if (item.kind === "image" || item.kind === "video" || item.kind === "audio") return true;
  const ext = (item.name || "").split(".").pop()?.toLowerCase();
  return MEDIA_EXTENSIONS.has(ext);
}

function openInDefaultViewer(item) {
  if (!item?.path) return;
  window.open(mediaUrl(item.path), "_blank", "noopener,noreferrer");
}

function SelectionCheckbox({ checked }) {
  return (
    <span
      aria-hidden="true"
      className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors ${
        checked ? "bg-[#0F6CBD] border-[#0F6CBD]" : "bg-white border-[#8A8886]"
      }`}
    >
      {checked && <Check className="w-3.5 h-3.5 text-white" strokeWidth={3} />}
    </span>
  );
}

export function CloudDrivePage() {
  const { user, role, isAdmin, policy, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const [photosRefreshKey, setPhotosRefreshKey] = useState(0);

  const canRead = isAdmin || Boolean(policy?.read);
  const canWrite = isAdmin || Boolean(policy?.write);
  const canUpdate = isAdmin || Boolean(policy?.update);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeNav, setActiveNav] = useState("Home");
  const [currentDir, setCurrentDir] = useState("");
  const [layout, setLayout] = useState(() => localStorage.getItem("pn_drive_layout") || "list");
  const [sortAsc, setSortAsc] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const dragCounterRef = useRef(0);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // Multi-select (bulk delete / move / star)
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedPaths, setSelectedPaths] = useState(() => new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [moveTargets, setMoveTargets] = useState([]);

  const exitSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedPaths(new Set());
  }, []);

  const toggleSelect = (item) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(item.path)) next.delete(item.path);
      else next.add(item.path);
      return next;
    });
  };

  const enterSelectionWith = (item) => {
    setSelectionMode(true);
    setSelectedPaths(new Set([item.path]));
  };
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const createMenuRef = useRef(null);

  useEffect(() => {
    if (!createMenuOpen) return;
    const onDocClick = (e) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target)) {
        setCreateMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") setCreateMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [createMenuOpen]);

  const [folders, setFolders] = useState([]);
  const [files, setFiles] = useState([]);
  const [favoritePaths, setFavoritePaths] = useState(() => new Set());
  const [starredItems, setStarredItems] = useState([]);
  const [photoItems, setPhotoItems] = useState([]);
  const [recentItems, setRecentItems] = useState([]);
  const [storage, setStorage] = useState(null);

  const [openMenuId, setOpenMenuId] = useState(null);
  const [menuOpensUp, setMenuOpensUp] = useState(false);

  // Flip the item menu upward when the row/button is near the bottom
  // of the screen (incl. above the mobile bottom nav), so the full
  // menu stays visible instead of falling off-screen.
  const updateMenuDirection = (rect) => {
    if (!rect) return;
    const clearance = window.innerWidth < 768 ? 96 : 24; // mobile bottom-nav clearance
    setMenuOpensUp(rect.bottom + 310 > window.innerHeight - clearance);
  };
  const [actionSheetItem, setActionSheetItem] = useState(null);
  const [selectedItem, setSelectedItem] = useState(null);

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const newFolderAnim = useExiting(newFolderOpen);
  const [newFolderName, setNewFolderName] = useState("");
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameValue, setRenameValue] = useState("");
  const [moveTarget, setMoveTarget] = useState(null);
  const [moveBrowseDir, setMoveBrowseDir] = useState("");
  const [moveFolders, setMoveFolders] = useState([]);
  const [moveLoading, setMoveLoading] = useState(false);
  const [moveNewFolder, setMoveNewFolder] = useState("");

  const longPressTimerRef = useRef(null);
  const touchOriginRef = useRef({ x: 0, y: 0 });
  const longPressedRef = useRef(false);

  const loadDirectory = useCallback(
    async (dir = currentDir) => {
      if (!canRead) {
        setLoading(false);
        setFolders([]);
        setFiles([]);
        return;
      }
      setLoading(true);
      try {
        const qs = new URLSearchParams({ dir, kind: "all" });
        const [dirData, favData] = await Promise.all([
          apiJson(`/api/media?${qs.toString()}`),
          apiJson("/api/photos/timeline?kind=all&favorite=1&limit=200").catch(() => ({ items: [] })),
        ]);
        setFolders((dirData.folders || []).map((f) => ({ ...f, isDir: true, kind: "folder" })));
        setFiles((dirData.files || []).map((f) => ({ ...f, isDir: false })));
        setStorage(dirData.storage || null);
        const favList = favData.items || [];
        setStarredItems(favList);
        setFavoritePaths(new Set(favList.map((i) => i.path)));
      } catch (err) {
        showToast(err.message || "Failed to load files", "error");
      } finally {
        setLoading(false);
      }
    },
    [currentDir, canRead, showToast]
  );

  const loadLibraryTabs = useCallback(async () => {
    if (!canRead) return;
    try {
      const [photosData, recentData, favData] = await Promise.all([
        apiJson("/api/photos/timeline?kind=image&limit=200"),
        apiJson("/api/photos/timeline?kind=all&limit=100"),
        apiJson("/api/photos/timeline?kind=all&favorite=1&limit=200"),
      ]);
      setPhotoItems(photosData.items || []);
      setRecentItems(recentData.items || []);
      const favList = favData.items || [];
      setStarredItems(favList);
      setFavoritePaths(new Set(favList.map((i) => i.path)));
    } catch {
      // handled gracefully when index is warming up
    }
  }, [canRead]);

  useEffect(() => {
    loadDirectory(currentDir);
  }, [currentDir, loadDirectory]);

  useEffect(() => {
    if (activeNav === "Photos" || activeNav === "Recent" || activeNav === "Starred") {
      loadLibraryTabs();
    }
  }, [activeNav, loadLibraryTabs]);

  useEffect(() => {
    const closeMenus = () => setOpenMenuId(null);
    document.addEventListener("click", closeMenus);
    return () => document.removeEventListener("click", closeMenus);
  }, []);

  const changeLayout = (next) => {
    setLayout(next);
    localStorage.setItem("pn_drive_layout", next);
  };

  const handleSelectNav = (name) => {
    setActiveNav(name);
    setSidebarOpen(false);
    setSelectedItem(null);
    exitSelection();
    if (name === "Home") {
      setCurrentDir("");
    }
  };

  const uploadFiles = async (selected) => {
    if (!selected.length || uploading) return;
    setUploading(true);
    setUploadProgress({ done: 0, total: selected.length, current: selected[0].name });
    let okCount = 0;
    try {
      for (let i = 0; i < selected.length; i += 1) {
        const file = selected[i];
        setUploadProgress({ done: i, total: selected.length, current: file.name });
        const qs = new URLSearchParams({ dir: currentDir, name: file.name });
        const res = await apiFetch(`/api/media/upload?${qs.toString()}`, {
          method: "POST",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `Upload failed for ${file.name}`);
        }
        okCount += 1;
      }
      setUploadProgress({ done: okCount, total: selected.length, current: null });
      showToast(
        `Uploaded ${okCount} file${okCount === 1 ? "" : "s"} to PocketNode`,
        "success"
      );
      await loadDirectory(currentDir);
      if (activeNav === "Photos" || activeNav === "Recent") {
        await loadLibraryTabs();
      }
      setPhotosRefreshKey((k) => k + 1);
    } catch (err) {
      showToast(err.message || "Upload failed", "error");
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  };

  const handleUploadFiles = async (event) => {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    await uploadFiles(selected);
  };

  // Drag-and-drop upload: counter pattern avoids overlay flicker when
  // the pointer crosses child elements.
  const handleDragEnter = (e) => {
    if (!canWrite || !e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    setDragActive(true);
  };
  const handleDragLeave = (e) => {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) setDragActive(false);
  };
  const handleDragOver = (e) => {
    if (e.dataTransfer?.types?.includes("Files")) e.preventDefault();
  };
  const handleDrop = (e) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setDragActive(false);
    if (!canWrite) return;
    uploadFiles(Array.from(e.dataTransfer.files || []));
  };

  const handleCreateFolder = async (e) => {
    e?.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    try {
      await apiJson("/api/media/mkdir", {
        method: "POST",
        body: JSON.stringify({ dir: currentDir, name }),
      });
      setNewFolderOpen(false);
      setNewFolderName("");
      showToast(`Folder "${name}" created`, "success");
      await loadDirectory(currentDir);
    } catch (err) {
      showToast(err.message || "Could not create folder", "error");
    }
  };

  const handleToggleFavorite = async (item) => {
    if (item.isDir) return;
    try {
      const res = await apiJson("/api/photos/favorite", {
        method: "POST",
        body: JSON.stringify({ path: item.path }),
      });
      setFavoritePaths((prev) => {
        const next = new Set(prev);
        if (res.favorite) next.add(item.path);
        else next.delete(item.path);
        return next;
      });
      showToast(res.favorite ? `Starred "${item.name}"` : `Unstarred "${item.name}"`, "info");
      if (activeNav === "Starred") {
        await loadLibraryTabs();
      }
    } catch (err) {
      showToast(err.message || "Could not update favorite", "error");
    }
  };

  const handleRenameSubmit = async (e) => {
    e?.preventDefault();
    if (!renameTarget) return;
    const trimmed = renameValue.trim();
    if (!trimmed || trimmed === renameTarget.name) {
      setRenameTarget(null);
      return;
    }
    try {
      await apiJson("/api/media/rename", {
        method: "POST",
        body: JSON.stringify({ path: renameTarget.path, new_name: trimmed }),
      });
      showToast(`Renamed to "${trimmed}"`, "success");
      setRenameTarget(null);
      setSelectedItem(null);
      await loadDirectory(currentDir);
      if (activeNav !== "Home" && activeNav !== "My Files") {
        await loadLibraryTabs();
      }
    } catch (err) {
      showToast(err.message || "Rename failed", "error");
    }
  };

  const requestDelete = (item) => {
    setOpenMenuId(null);
    setActionSheetItem(null);
    setDeleteTarget(item);
  };

  const handleDelete = async () => {
    const item = deleteTarget;
    if (!item) return;
    setDeleteBusy(true);
    try {
      await apiJson("/api/media/delete", {
        method: "POST",
        body: JSON.stringify({ path: item.path }),
      });
      showToast(`Deleted "${item.name}"`, "success");
      setDeleteTarget(null);
      if (selectedItem?.path === item.path) setSelectedItem(null);
      await loadDirectory(currentDir);
      if (activeNav !== "Home" && activeNav !== "My Files") {
        await loadLibraryTabs();
      }
    } catch (err) {
      showToast(err.message || "Delete failed", "error");
    } finally {
      setDeleteBusy(false);
    }
  };

  const displayedItems = useMemo(() => {
    let list = [];
    if (activeNav === "Photos") {
      list = photoItems.length
        ? photoItems
        : files.filter((f) => f.kind === "image");
    } else if (activeNav === "Starred") {
      list = starredItems;
    } else if (activeNav === "Recent") {
      list = recentItems.length
        ? [...recentItems].sort((a, b) => (b.modified || 0) - (a.modified || 0))
        : [...files].sort((a, b) => (b.modified || 0) - (a.modified || 0));
    } else {
      list = [...folders, ...files];
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((item) => item.name.toLowerCase().includes(q));
    }

    return [...list].sort((a, b) => {
      if (Boolean(a.isDir) !== Boolean(b.isDir)) {
        return a.isDir ? -1 : 1;
      }
      if (activeNav === "Recent" && sortAsc) {
        return (b.modified || 0) - (a.modified || 0);
      }
      const cmp = (a.name || "").localeCompare(b.name || "", undefined, {
        sensitivity: "base",
        numeric: true,
      });
      return sortAsc ? cmp : -cmp;
    });
  }, [activeNav, folders, files, photoItems, starredItems, recentItems, searchQuery, sortAsc]);

  const selectedItems = useMemo(
    () => displayedItems.filter((i) => selectedPaths.has(i.path)),
    [displayedItems, selectedPaths]
  );

  const deletableSelected = selectedItems.filter(
    (i) => canUpdate && (isAdmin || i.can_delete) && (isAdmin || i.kind !== "audio")
  );

  const handleBulkDelete = async () => {
    if (!deletableSelected.length) return;
    setBulkBusy(true);
    let ok = 0;
    let failed = 0;
    for (const item of deletableSelected) {
      try {
        await apiJson("/api/media/delete", {
          method: "POST",
          body: JSON.stringify({ path: item.path }),
        });
        ok += 1;
      } catch {
        failed += 1;
      }
    }
    setBulkBusy(false);
    setBulkDeleteOpen(false);
    exitSelection();
    showToast(
      failed ? `Deleted ${ok} item${ok === 1 ? "" : "s"} · ${failed} failed` : `Deleted ${ok} item${ok === 1 ? "" : "s"}`,
      failed ? "error" : "success"
    );
    await loadDirectory(currentDir);
    if (activeNav !== "Home" && activeNav !== "My Files") {
      await loadLibraryTabs();
    }
  };

  const handleBulkStar = async () => {
    const files = selectedItems.filter((i) => !i.isDir && !favoritePaths.has(i.path));
    if (!files.length) {
      showToast("All selected files are already starred", "info");
      return;
    }
    let ok = 0;
    for (const item of files) {
      try {
        const res = await apiJson("/api/photos/favorite", {
          method: "POST",
          body: JSON.stringify({ path: item.path }),
        });
        if (res.favorite) ok += 1;
      } catch {
        // keep going; count only successes
      }
    }
    if (ok) {
      setFavoritePaths((prev) => {
        const next = new Set(prev);
        files.forEach((f) => next.add(f.path));
        return next;
      });
      showToast(`Starred ${ok} file${ok === 1 ? "" : "s"}`, "success");
      if (activeNav === "Starred") await loadLibraryTabs();
    } else {
      showToast("Could not star selected files", "error");
    }
  };

  const breadcrumbs = useMemo(() => {
    if (!currentDir) return [];
    const parts = currentDir.split("/").filter(Boolean);
    return parts.map((part, idx) => ({
      label: part,
      path: parts.slice(0, idx + 1).join("/"),
    }));
  }, [currentDir]);

  const openItem = (item, forceOpen = false) => {
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    if (item.isDir) {
      setActiveNav("My Files");
      setCurrentDir(item.path);
      setSelectedItem(null);
      exitSelection();
      return;
    }
    const onMobile = typeof window !== "undefined" && window.innerWidth < 768;
    // Media (photo/video/audio) always uses the default viewer;
    // anything else opens in the default viewer on mobile / when
    // explicitly opened, and shows details in the inspector otherwise.
    if (isMediaItem(item) || forceOpen || onMobile) {
      openInDefaultViewer(item);
    } else {
      setSelectedItem(item);
    }
  };

  const handleRowClick = (item) => {
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    if (selectionMode) {
      toggleSelect(item);
    } else {
      openItem(item);
    }
  };

  const loadMoveFolders = useCallback(
    async (dir = "") => {
      setMoveLoading(true);
      try {
        const qs = new URLSearchParams({ dir, kind: "all" });
        const data = await apiJson(`/api/media?${qs.toString()}`);
        setMoveFolders(data.folders || []);
      } catch (err) {
        showToast(err.message || "Could not list folders", "error");
      } finally {
        setMoveLoading(false);
      }
    },
    [showToast]
  );

  const openMoveModal = (itemOrItems) => {
    const targets = Array.isArray(itemOrItems) ? itemOrItems : [itemOrItems];
    if (!targets.length) return;
    setOpenMenuId(null);
    setActionSheetItem(null);
    setMoveTargets(targets);
    setMoveTarget(targets[0]);
    setMoveNewFolder("");
    setMoveBrowseDir("");
    loadMoveFolders("");
  };

  const handleMoveSubmit = async (e) => {
    e?.preventDefault();
    if (!moveTarget) return;
    try {
      const paths = moveTargets.length ? moveTargets.map((t) => t.path) : [moveTarget.path];
      await apiJson("/api/media/move", {
        method: "POST",
        body: JSON.stringify({
          paths,
          dest_dir: moveBrowseDir,
          new_folder: moveNewFolder.trim(),
        }),
      });
      showToast(paths.length > 1 ? `Moved ${paths.length} items` : `Moved "${moveTarget.name}"`, "success");
      setMoveTarget(null);
      setMoveTargets([]);
      setSelectedItem(null);
      if (selectionMode) exitSelection();
      await loadDirectory(currentDir);
      if (activeNav !== "Home" && activeNav !== "My Files") {
        await loadLibraryTabs();
      }
    } catch (err) {
      showToast(err.message || "Move failed", "error");
    }
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTouchStart = (e, item) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    touchOriginRef.current = { x: touch.clientX, y: touch.clientY };
    longPressedRef.current = false;
    clearLongPress();
    longPressTimerRef.current = setTimeout(() => {
      longPressedRef.current = true;
      if (navigator.vibrate) navigator.vibrate(15);
      // Long-press enters multi-select with this item checked
      // (Photos/Drive pattern); the action sheet stays available
      // via the ⋯ menu and right-click on desktop.
      enterSelectionWith(item);
    }, 480);
  };

  const handleTouchMove = (e) => {
    if (!longPressTimerRef.current || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const dx = Math.abs(touch.clientX - touchOriginRef.current.x);
    const dy = Math.abs(touch.clientY - touchOriginRef.current.y);
    if (dx > 10 || dy > 10) {
      clearLongPress();
    }
  };

  const handleContextMenu = (e, item) => {
    e.preventDefault();
    e.stopPropagation();
    if (window.innerWidth < 768) {
      // Mobile long-press = select (Photos/Drive pattern). The
      // synthetic contextmenu must not also open the action sheet,
      // and the following click must not toggle the item back off.
      const alreadyLongPressed = longPressedRef.current;
      clearLongPress();
      longPressedRef.current = true;
      if (!alreadyLongPressed && navigator.vibrate) navigator.vibrate(15);
      if (selectionMode) toggleSelect(item);
      else enterSelectionWith(item);
    } else {
      updateMenuDirection(e.currentTarget.getBoundingClientRect());
      setOpenMenuId(item.path);
    }
  };

  const moveBreadcrumbs = useMemo(() => {
    if (!moveBrowseDir) return [];
    const parts = moveBrowseDir.split("/").filter(Boolean);
    return parts.map((p, idx) => ({
      label: p,
      path: parts.slice(0, idx + 1).join("/"),
    }));
  }, [moveBrowseDir]);

  const activeInspectorItem = selectedItem;
  const inspectorCanModify =
    activeInspectorItem && canUpdate && (isAdmin || activeInspectorItem.can_delete);
  const inspectorIsStarred =
    activeInspectorItem && !activeInspectorItem.isDir && favoritePaths.has(activeInspectorItem.path);

  return (
    <>
      <AppShell
        theme={APP_THEMES.cloud}
        mode="drive"
        subtitle="Cloud Drive"
        logo={<CloudLogo className="w-8 h-8" />}
        onBrandClick={() => handleSelectNav("Home")}
        navItems={NAV_ITEMS}
        activeNav={activeNav}
        onSelectNav={handleSelectNav}
        secondaryLinks={[
          { label: "Music Player", path: "/music", icon: Music, accentColor: APP_THEMES.music.accent },
        ]}
        storage={storage}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search files..."
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        bottomReserveClass="pb-6 md:pb-8"
        pageKey={`${activeNav}:${currentDir}`}
      >
        <div
          className="space-y-3 sm:space-y-5"
          onDragEnter={handleDragEnter}
          onDragLeave={handleDragLeave}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
        >
          {dragActive && canWrite && (
            <div className="fixed inset-0 z-[70] pointer-events-none flex items-center justify-center p-6">
              <div className="absolute inset-0 bg-[#0F6CBD]/10 backdrop-blur-[2px]" />
              <div className="relative surface-elevated rounded-lg px-8 py-10 text-center space-y-3 border-2 border-dashed border-[#0F6CBD]/50">
                <div className="w-14 h-14 mx-auto rounded-md bg-[#0F6CBD]/10 text-[#0F6CBD] flex items-center justify-center">
                  <Upload className="w-7 h-7" />
                </div>
                <div className="text-[15px] font-semibold text-[#242424]">Drop files to upload</div>
                <p className="text-[14px] text-[#616161]">
                  They will be added to {currentDir ? <span className="font-mono">{currentDir}</span> : "the root folder"}.
                </p>
              </div>
            </div>
          )}

          <ProgressBanner
            visible={uploading && uploadProgress}
            title={`Uploading ${uploadProgress?.done ?? 0} of ${uploadProgress?.total ?? 0} files`}
            detail={uploadProgress?.current ? `Now: ${uploadProgress.current}` : null}
            pct={
              uploadProgress && uploadProgress.total
                ? (uploadProgress.done / uploadProgress.total) * 100
                : 0
            }
          />

          {selectionMode && (
            <div className="sticky top-0 z-30 -mx-4 md:-mx-6 lg:-mx-8 px-4 md:px-6 lg:px-8 bg-white/95 backdrop-blur-md border-b border-[#E0E0E0] py-2.5 flex items-center gap-2 flex-wrap shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
              <button
                type="button"
                onClick={exitSelection}
                aria-label="Cancel selection"
                className="w-9 h-9 rounded-md text-[#616161] hover:text-[#242424] hover:bg-[#F5F5F5] flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
              <span className="text-[14px] font-semibold text-[#242424] min-w-0 truncate">
                {selectedItems.length} selected
              </span>
              <button
                type="button"
                onClick={() => {
                  if (selectedPaths.size === displayedItems.length && displayedItems.length > 0) {
                    setSelectedPaths(new Set());
                  } else {
                    setSelectedPaths(new Set(displayedItems.map((i) => i.path)));
                  }
                }}
                className="h-9 px-2.5 rounded text-[13px] font-medium text-[#0F6CBD] hover:bg-[#EFF6FC] cursor-pointer transition-colors shrink-0"
              >
                {displayedItems.length > 0 && selectedPaths.size === displayedItems.length ? "Deselect all" : "Select all"}
              </button>
              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  disabled={!selectedItems.some((i) => !i.isDir)}
                  onClick={handleBulkStar}
                  className="btn-secondary h-9 min-h-9 disabled:opacity-50"
                  title="Star selected files"
                >
                  <Star className="w-4 h-4 text-amber-500" />
                  <span className="hidden sm:inline">Star</span>
                </button>
                <button
                  type="button"
                  disabled={!selectedItems.length || !canUpdate}
                  onClick={() => openMoveModal(selectedItems)}
                  className="btn-secondary h-9 min-h-9 disabled:opacity-50"
                  title="Move selected items"
                >
                  <FolderInput className="w-4 h-4 text-[#0F6CBD]" />
                  <span className="hidden sm:inline">Move</span>
                </button>
                <button
                  type="button"
                  disabled={!deletableSelected.length}
                  onClick={() => setBulkDeleteOpen(true)}
                  className="h-9 px-4 inline-flex items-center gap-2 rounded bg-[#D13438] hover:bg-[#A4262C] text-white text-[14px] font-semibold cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete{deletableSelected.length ? ` (${deletableSelected.length})` : ""}</span>
                </button>
              </div>
            </div>
          )}

          {/* Header & Actions */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 sm:gap-4 border-b border-black/[0.06] pb-3 sm:pb-5">
            <div className="space-y-2 text-left max-w-[68ch]">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-[clamp(1.5rem,2.5vw,2rem)] font-semibold tracking-[-0.02em] text-[#242424]">
                  {activeNav}
                </h1>
                {(activeNav === "Home" || activeNav === "My Files") && breadcrumbs.length > 0 && (
                  <div className="flex items-center gap-2 text-[14px] text-[#616161] font-medium flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentDir("");
                        setSelectedItem(null);
                      }}
                      className="min-h-10 px-2 rounded-md hover:text-[#0F6CBD] hover:bg-[#0F6CBD]/10 cursor-pointer transition-colors"
                    >
                      Root
                    </button>
                    {breadcrumbs.map((bc) => (
                      <React.Fragment key={bc.path}>
                        <ChevronRight className="w-4 h-4 text-[#616161]" />
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentDir(bc.path);
                            setSelectedItem(null);
                          }}
                          className="min-h-10 px-2 rounded-md hover:text-[#0F6CBD] hover:bg-[#0F6CBD]/10 cursor-pointer transition-colors"
                        >
                          {bc.label}
                        </button>
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-[14px] text-[#616161]">
                {SUBTITLES[activeNav] || SUBTITLES.Home}
              </p>
            </div>

            {canRead && canWrite && (
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={handleUploadFiles}
              />
            )}

            {activeNav !== "Settings" && activeNav !== "Photos" && canRead && (
              <div className="flex items-center justify-between md:justify-end flex-wrap gap-2 w-full md:w-auto">
                <div className="flex items-center flex-wrap gap-2">
                  {canWrite && (
                    <>
                      {/* Redesigned split create button: Upload is the
                          primary action, the chevron opens Upload files /
                          New folder (Outlook/Zoho "create" pattern). */}
                      <div className="relative z-40" ref={createMenuRef}>
                        <div className="inline-flex rounded-md shadow-[0_0.6px_1.8px_rgba(0,0,0,0.14)]">
                          <button
                            type="button"
                            disabled={uploading}
                            onClick={() => fileInputRef.current?.click()}
                            className="h-10 px-4 inline-flex items-center gap-2 rounded-l-md bg-[#0F6CBD] hover:bg-[#115EA3] active:bg-[#0F548C] text-white text-[14px] font-semibold cursor-pointer transition-colors disabled:opacity-60"
                          >
                            <Upload className="w-4 h-4" />
                            <span>
                              {uploading && uploadProgress
                                ? `Uploading ${uploadProgress.done}/${uploadProgress.total}…`
                                : "Upload"}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={uploading}
                            aria-haspopup="menu"
                            aria-expanded={createMenuOpen}
                            aria-label="More create options"
                            onClick={() => setCreateMenuOpen((v) => !v)}
                            className="h-10 w-9 hidden sm:inline-flex items-center justify-center rounded-r-md bg-[#0F6CBD] hover:bg-[#115EA3] active:bg-[#0F548C] text-white border-l border-white/35 cursor-pointer transition-colors disabled:opacity-60"
                          >
                            <ChevronDown
                              className={`w-4 h-4 transition-transform duration-150 ${createMenuOpen ? "rotate-180" : ""}`}
                            />
                          </button>
                          {/* Mobile (<sm): no dropdown — New folder sits
                              directly beside Upload so both actions are
                              always visible and tappable. */}
                          <button
                            type="button"
                            onClick={() => {
                              setNewFolderName("");
                              setNewFolderOpen(true);
                            }}
                            className="sm:hidden h-10 px-3.5 inline-flex items-center gap-2 rounded-r-md bg-white hover:bg-[#F5F5F5] active:bg-[#EDEBE9] text-[#242424] text-[14px] font-semibold border border-l-0 border-[rgba(0,0,0,0.18)] cursor-pointer transition-colors"
                          >
                            <FolderPlus className="w-4 h-4 text-[#616161]" />
                            <span>New folder</span>
                          </button>
                        </div>

                        <AnimatedMenu
                          open={createMenuOpen}
                          placement="top-right"
                          role="menu"
                          className="hidden sm:block absolute right-0 top-12 w-56 surface-elevated rounded-md p-1.5 z-50 space-y-1"
                        >
                            <button
                              type="button"
                              role="menuitem"
                              disabled={uploading}
                              onClick={() => {
                                setCreateMenuOpen(false);
                                fileInputRef.current?.click();
                              }}
                              className="w-full min-h-10 text-left px-3 rounded text-[14px] font-medium text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2.5 cursor-pointer disabled:opacity-50"
                            >
                              <Upload className="w-4 h-4 text-[#0F6CBD] shrink-0" />
                              <span>Upload files</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setCreateMenuOpen(false);
                                setNewFolderName("");
                                setNewFolderOpen(true);
                              }}
                              className="w-full min-h-10 text-left px-3 rounded text-[14px] font-medium text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2.5 cursor-pointer"
                            >
                              <FolderPlus className="w-4 h-4 text-[#0F6CBD] shrink-0" />
                              <span>New folder</span>
                            </button>
                            <p className="px-3 py-2 text-[12px] leading-snug text-[#616161] border-t border-[#E0E0E0]">
                              Tip: drop files anywhere on this page to upload them here.
                            </p>
                        </AnimatedMenu>
                      </div>
                    </>
                  )}
                  {canUpdate && (
                    <button
                      type="button"
                      aria-pressed={selectionMode}
                      aria-label={selectionMode ? "Done selecting" : "Select multiple items"}
                      onClick={() => (selectionMode ? exitSelection() : setSelectionMode(true))}
                      className={`h-10 px-3.5 inline-flex items-center justify-center gap-2 rounded-md text-[14px] font-semibold cursor-pointer transition-colors shrink-0 ${
                        selectionMode
                          ? "bg-[#0F6CBD] hover:bg-[#115EA3] text-white"
                          : "bg-white hover:bg-[#F5F5F5] text-[#242424] border border-[rgba(0,0,0,0.18)]"
                      }`}
                    >
                      <ListChecks className="w-4 h-4" />
                      <span className="hidden min-[420px]:inline">{selectionMode ? "Done" : "Select"}</span>
                    </button>
                  )}
                </div>

                <div className="inline-flex items-center bg-[#F5F5F5] rounded-md p-1 gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => changeLayout("list")}
                    className={`h-8 w-9 rounded transition-all cursor-pointer flex items-center justify-center shrink-0 ${
                      layout === "list"
                        ? "bg-white text-[#0F6CBD] shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                        : "text-[#616161] hover:text-[#242424]"
                    }`}
                    title="List view"
                    aria-label="List view"
                  >
                    <List className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => changeLayout("grid")}
                    className={`h-8 w-9 rounded transition-all cursor-pointer flex items-center justify-center shrink-0 ${
                      layout === "grid"
                        ? "bg-white text-[#0F6CBD] shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                        : "text-[#616161] hover:text-[#242424]"
                    }`}
                    title="Grid view"
                    aria-label="Grid view"
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Settings View */}
          {activeNav === "Settings" ? (
            <div className="max-w-[68ch] space-y-6 text-left">
              <section className="surface-grouped rounded-md p-6 space-y-4">
                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="space-y-1">
                    <div className="text-[16px] font-semibold text-[#242424]">Account</div>
                    <div className="text-[14px] text-[#616161]">
                      Signed in as <span className="font-semibold text-[#242424]">{user}</span> ({role})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await logout();
                      navigate("/login");
                    }}
                    className="min-h-10 px-4 rounded-md bg-red-50 text-red-600 hover:bg-red-100 text-[14px] font-semibold cursor-pointer transition-colors"
                  >
                    Sign Out
                  </button>
                </div>
              </section>

              <section className="surface-grouped rounded-md p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-[16px] font-semibold text-[#242424]">Default View Layout</div>
                    <div className="text-[14px] text-[#616161]">Choose list or grid view for files</div>
                  </div>
                  <div className="inline-flex bg-[#F5F5F5] p-1 rounded-md gap-2">
                    <button
                      type="button"
                      onClick={() => changeLayout("list")}
                      className={`min-h-10 px-4 rounded-lg text-[14px] font-semibold cursor-pointer transition-all ${
                        layout === "list"
                          ? "bg-white text-[#0F6CBD] shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                          : "text-[#616161] hover:text-[#242424]"
                      }`}
                    >
                      List
                    </button>
                    <button
                      type="button"
                      onClick={() => changeLayout("grid")}
                      className={`min-h-10 px-4 rounded-lg text-[14px] font-semibold cursor-pointer transition-all ${
                        layout === "grid"
                          ? "bg-white text-[#0F6CBD] shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                          : "text-[#616161] hover:text-[#242424]"
                      }`}
                    >
                      Grid
                    </button>
                  </div>
                </div>

                <div className="border-t border-black/[0.06] pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-[16px] font-semibold text-[#242424]">Music Player</div>
                    <div className="text-[14px] text-[#616161]">
                      Stream audio tracks stored on this server
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("/music")}
                    className="min-h-10 px-4 rounded-md bg-[#0F6CBD] hover:bg-[#115EA3] text-white text-[14px] font-semibold cursor-pointer self-start sm:self-auto transition-colors"
                  >
                    Open Music
                  </button>
                </div>
              </section>
            </div>
          ) : !canRead ? (
            <div className="py-12 max-w-[68ch] space-y-4 text-left">
              <div className="w-10 h-10 rounded-md bg-[#F5F5F5] text-[#616161] flex items-center justify-center">
                <FolderOpen className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h2 className="text-[18px] font-semibold text-[#242424]">
                  Cloud Read Access Disabled
                </h2>
                <p className="text-[14px] text-[#616161]">
                  An administrator has restricted Cloud Drive access. You can still listen to and download tracks in the Music Player.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("/music")}
                className="min-h-10 inline-flex items-center gap-2 px-4 rounded-md bg-[#0F6CBD] text-white text-[14px] font-semibold hover:bg-[#115EA3] cursor-pointer transition-colors"
              >
                <Music className="w-4 h-4" />
                <span>Open Music Player</span>
              </button>
            </div>
          ) : activeNav === "Photos" ? (
            <PhotosView searchQuery={searchQuery} refreshKey={photosRefreshKey} />
          ) : (
            /* Master-Detail Grid: 4-col mobile, 8-col tablet split, 12-col desktop */
            <div className="grid grid-cols-4 md:grid-cols-8 lg:grid-cols-12 gap-6 items-start">
              {/* Master Column */}
              <div className="col-span-4 md:col-span-5 lg:col-span-8">
                {loading ? (
                  <SkeletonRows rows={6} label="Loading files" />
                ) : displayedItems.length === 0 ? (
                  <EmptyState
                    icon={FolderOpen}
                    title={searchQuery.trim() ? `No results for "${searchQuery.trim()}"` : "No files here yet"}
                    description={
                      searchQuery.trim()
                        ? "Try a different search, or clear it to see everything in this folder."
                        : activeNav === "Starred"
                        ? "Star a file from its ⋯ menu and it will show up here for quick access."
                        : "Upload your first file, or create a folder to get organised."
                    }
                  >
                    {searchQuery.trim() ? (
                      <button type="button" onClick={() => setSearchQuery("")} className="btn-secondary">
                        Clear search
                      </button>
                    ) : (
                      canWrite && (
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => fileInputRef.current?.click()}
                          className="btn-primary"
                        >
                          <Upload className="w-4 h-4" />
                          <span>Upload files</span>
                        </button>
                      )
                    )}
                  </EmptyState>
                ) : layout === "list" ? (
                  <div className="w-full">
                    <div className="grid grid-cols-12 items-center px-4 py-2 border-b border-black/[0.06] text-[12px] font-medium text-[#616161] select-none">
                      <button
                        type="button"
                        onClick={() => setSortAsc((v) => !v)}
                        className="col-span-8 sm:col-span-6 min-h-10 flex items-center gap-2 cursor-pointer hover:text-[#242424] text-left"
                      >
                        <span>Name</span>
                        <ArrowUp
                          className={`w-4 h-4 text-[#616161] transition-transform ${
                            sortAsc ? "rotate-0" : "rotate-180"
                          }`}
                        />
                      </button>
                      <div className="hidden sm:block sm:col-span-3">Modified</div>
                      <div className="hidden sm:block sm:col-span-2">Size</div>
                      <div className="col-span-4 sm:col-span-1 text-right" />
                    </div>

                    <div className="divide-y divide-black/[0.05]">
                      {displayedItems.map((item) => {
                        const isStarred = !item.isDir && favoritePaths.has(item.path);
                        const canModify = canUpdate && (isAdmin || item.can_delete);
                        const isSelected = selectedItem?.path === item.path;
                        const isChecked = selectionMode && selectedPaths.has(item.path);
                        return (
                          <div
                            key={`${item.isDir ? "d" : "f"}-${item.path}`}
                            onClick={() => handleRowClick(item)}
                            onDoubleClick={() => !item.isDir && !selectionMode && openItem(item, true)}
                            onTouchStart={(e) => handleTouchStart(e, item)}
                            onTouchMove={handleTouchMove}
                            onTouchEnd={clearLongPress}
                            onTouchCancel={clearLongPress}
                            onContextMenu={(e) => handleContextMenu(e, item)}
                            aria-checked={selectionMode ? isChecked : undefined}
                            className={`group grid grid-cols-12 items-center px-4 py-2 rounded-md transition-colors cursor-pointer select-none min-h-11 ${
                              isChecked ? "bg-[#EFF6FC]" : isSelected ? "bg-[#0F6CBD]/10" : "hover:bg-[#F5F5F5]"
                            }`}
                          >
                            <div className="col-span-8 sm:col-span-6 flex items-center gap-4 min-w-0 pr-2">
                              {selectionMode && (
                                <span className="pointer-events-none shrink-0">
                                  <SelectionCheckbox checked={isChecked} />
                                </span>
                              )}
                              <FileTypeIcon file={item} />
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`text-[14px] font-medium truncate transition-colors ${
                                      isSelected ? "text-[#0F6CBD]" : "text-[#242424] group-hover:text-[#0F6CBD]"
                                    }`}
                                  >
                                    {item.name}
                                  </span>
                                  {isStarred && (
                                    <Star className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />
                                  )}
                                </div>
                                <div className="sm:hidden text-[12px] text-[#616161] truncate">
                                  {item.isDir
                                    ? "Folder"
                                    : `${formatBytes(item.size)}, ${formatRelativeTime(item.modified)}`}
                                </div>
                              </div>
                            </div>

                            <div className="hidden sm:block sm:col-span-3 text-[13px] text-[#616161] truncate">
                              {item.isDir ? "Folder" : formatRelativeTime(item.modified)}
                            </div>

                            <div className="hidden sm:block sm:col-span-2 text-[13px] font-mono text-[#616161]">
                              {item.isDir ? "-" : formatBytes(item.size)}
                            </div>

                            <div className="col-span-4 sm:col-span-1 flex items-center justify-end gap-2 relative">
                              {!item.isDir && (
                                <a
                                  href={mediaUrl(item.path, { download: true })}
                                  download={item.name}
                                  onClick={(e) => e.stopPropagation()}
                                  className="w-10 h-10 rounded-md text-[#616161] hover:bg-white hover:text-[#0F6CBD] transition-colors hidden lg:flex items-center justify-center shrink-0"
                                  title={`Download ${item.name}`}
                                >
                                  <Download className="w-4 h-4" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateMenuDirection(e.currentTarget.getBoundingClientRect());
                                  setOpenMenuId((cur) => (cur === item.path ? null : item.path));
                                }}
                                className="w-10 h-10 rounded-md text-[#616161] hover:bg-white hover:text-[#242424] transition-colors flex items-center justify-center cursor-pointer shrink-0"
                                aria-label={`Menu for ${item.name}`}
                                title="More actions"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              <AnimatedMenu
                                open={openMenuId === item.path}
                                placement={menuOpensUp ? "bottom-right" : "top-right"}
                                onClick={(e) => e.stopPropagation()}
                                className={`absolute right-0 ${menuOpensUp ? "bottom-12" : "top-12"} w-52 max-w-[80vw] max-h-[70dvh] overflow-y-auto surface-elevated rounded-md p-2 z-40 space-y-1`}
                              >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      openItem(item, true);
                                    }}
                                    className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer"
                                  >
                                    {item.isDir ? (
                                      <FolderOpen className="w-4 h-4 text-[#616161]" />
                                    ) : (
                                      <ExternalLink className="w-4 h-4 text-[#616161]" />
                                    )}
                                    <span>{item.isDir ? "Open Folder" : "Open"}</span>
                                  </button>
                                  {!item.isDir && (
                                    <a
                                      href={mediaUrl(item.path, { download: true })}
                                      download={item.name}
                                      onClick={() => setOpenMenuId(null)}
                                      className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2"
                                    >
                                      <Download className="w-4 h-4 text-[#616161]" />
                                      <span>Download</span>
                                    </a>
                                  )}
                                  {!item.isDir && canUpdate && (isAdmin || item.kind !== "audio") && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        handleToggleFavorite(item);
                                      }}
                                      className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer"
                                    >
                                      <Star className="w-4 h-4 text-amber-500" />
                                      <span>{isStarred ? "Unstar" : "Add to Starred"}</span>
                                    </button>
                                  )}
                                  {canModify && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => openMoveModal(item)}
                                        className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer"
                                      >
                                        <FolderInput className="w-4 h-4 text-[#0F6CBD]" />
                                        <span>Move to...</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuId(null);
                                          setRenameTarget(item);
                                          setRenameValue(item.name);
                                        }}
                                        className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer"
                                      >
                                        <Edit3 className="w-4 h-4 text-[#616161]" />
                                        <span>Rename</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuId(null);
                                          requestDelete(item);
                                        }}
                                        className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                        <span>Delete</span>
                                      </button>
                                    </>
                                  )}
                              </AnimatedMenu>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                    {displayedItems.map((item) => {
                      const isStarred = !item.isDir && favoritePaths.has(item.path);
                      const canModify = canUpdate && (isAdmin || item.can_delete);
                      const isSelected = selectedItem?.path === item.path;
                      const isChecked = selectionMode && selectedPaths.has(item.path);
                      return (
                        <div
                          key={`${item.isDir ? "d" : "f"}-${item.path}`}
                          onClick={() => handleRowClick(item)}
                          onDoubleClick={() => !item.isDir && !selectionMode && openItem(item, true)}
                          onTouchStart={(e) => handleTouchStart(e, item)}
                          onTouchMove={handleTouchMove}
                          onTouchEnd={clearLongPress}
                          onTouchCancel={clearLongPress}
                          onContextMenu={(e) => handleContextMenu(e, item)}
                          aria-checked={selectionMode ? isChecked : undefined}
                          className={`relative group rounded-md p-4 flex flex-col justify-between gap-4 transition-all cursor-pointer select-none ${
                            isChecked
                              ? "bg-[#EFF6FC] border border-[#0F6CBD] shadow-[0_2px_8px_rgba(15, 108, 189,0.12)]"
                              : isSelected
                              ? "bg-[#0F6CBD]/[0.06] border border-[#0F6CBD] shadow-[0_2px_8px_rgba(15, 108, 189,0.12)]"
                              : "bg-white border border-black/[0.07] hover:border-black/[0.16] hover:shadow-[0_4px_12px_rgba(15,23,42,0.05)]"
                          }`}
                        >
                          {selectionMode && (
                            <span className="absolute -top-2 -left-2 z-10 pointer-events-none w-6 h-6 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.25)] flex items-center justify-center">
                              <SelectionCheckbox checked={isChecked} />
                            </span>
                          )}
                          <div className="flex items-start justify-between gap-2">
                            <FileTypeIcon file={item} size="lg" />
                            <div className="flex items-center gap-2 relative" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={(e) => {
                                  updateMenuDirection(e.currentTarget.getBoundingClientRect());
                                  setOpenMenuId((cur) => (cur === item.path ? null : item.path));
                                }}
                                className="w-10 h-10 rounded-md text-[#616161] hover:text-[#242424] hover:bg-white flex items-center justify-center cursor-pointer transition-colors"
                                title="More actions"
                                aria-label={`Actions for ${item.name}`}
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              <AnimatedMenu
                                open={openMenuId === item.path}
                                placement={menuOpensUp ? "bottom-right" : "top-right"}
                                className={`absolute right-0 ${menuOpensUp ? "bottom-12" : "top-12"} w-48 max-w-[80vw] max-h-[70dvh] overflow-y-auto surface-elevated rounded-md p-2 z-50 space-y-1`}
                              >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      openItem(item, true);
                                    }}
                                    className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer"
                                  >
                                    {item.isDir ? (
                                      <FolderOpen className="w-4 h-4 text-[#616161]" />
                                    ) : (
                                      <ExternalLink className="w-4 h-4 text-[#616161]" />
                                    )}
                                    <span>{item.isDir ? "Open Folder" : "Open"}</span>
                                  </button>
                                  {!item.isDir && (
                                    <a
                                      href={mediaUrl(item.path, { download: true })}
                                      download={item.name}
                                      onClick={() => setOpenMenuId(null)}
                                      className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2"
                                    >
                                      <Download className="w-4 h-4 text-[#616161]" />
                                      <span>Download</span>
                                    </a>
                                  )}
                                  {!item.isDir && canUpdate && (isAdmin || item.kind !== "audio") && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        handleToggleFavorite(item);
                                      }}
                                      className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer"
                                    >
                                      <Star className="w-4 h-4 text-amber-500" />
                                      <span>{isStarred ? "Unstar" : "Add to Starred"}</span>
                                    </button>
                                  )}
                                  {canModify && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => openMoveModal(item)}
                                        className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer"
                                      >
                                        <FolderInput className="w-4 h-4 text-[#0F6CBD]" />
                                        <span>Move to...</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuId(null);
                                          setRenameTarget(item);
                                          setRenameValue(item.name);
                                        }}
                                        className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer"
                                      >
                                        <Edit3 className="w-4 h-4 text-[#616161]" />
                                        <span>Rename</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuId(null);
                                          requestDelete(item);
                                        }}
                                        className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                        <span>Delete</span>
                                      </button>
                                    </>
                                  )}
                              </AnimatedMenu>
                            </div>
                          </div>

                          <div className="space-y-1 text-left">
                            <div className="flex items-center gap-2">
                              <div className="text-[14px] font-semibold text-[#242424] truncate group-hover:text-[#0F6CBD]">
                                {item.name}
                              </div>
                              {isStarred && (
                                <Star className="w-4 h-4 text-amber-400 fill-amber-400 shrink-0" />
                              )}
                            </div>
                            <div className="text-[12px] text-[#616161] truncate">
                              {item.isDir
                                ? "Folder"
                                : `${formatRelativeTime(item.modified)}, ${formatBytes(item.size)}`}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Detail / Inspector Pane (Tablet md:col-span-3 & Desktop lg:col-span-4) */}
              <aside className="hidden md:block md:col-span-3 lg:col-span-4 bg-[#F5F5F5] border border-black/[0.06] rounded-md p-6 space-y-6 sticky top-6 text-left">
                {activeInspectorItem ? (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-4 min-w-0">
                        <FileTypeIcon file={activeInspectorItem} />
                        <div className="min-w-0 space-y-1">
                          <h2 className="text-[16px] font-semibold text-[#242424] truncate">
                            {activeInspectorItem.name}
                          </h2>
                          <p className="text-[12px] text-[#616161]">
                            {formatBytes(activeInspectorItem.size)}, {formatRelativeTime(activeInspectorItem.modified)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedItem(null)}
                        className="w-10 h-10 rounded-md text-[#616161] hover:text-[#242424] hover:bg-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                        aria-label="Clear selection"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="rounded-md bg-white border border-black/[0.06] p-6 flex flex-col items-center justify-center gap-3 text-center">
                      <FileTypeIcon file={activeInspectorItem} size="lg" />
                      <p className="text-[13px] leading-relaxed text-[#616161]">
                        {isMediaItem(activeInspectorItem)
                          ? "Photos and videos open in your browser / Photos app default viewer."
                          : "Stored on your PocketNode server. Open to view in your browser, or download to view locally."}
                      </p>
                    </div>

                    <div className="space-y-2 text-[13px] border-t border-black/[0.06] pt-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#616161]">Type</span>
                        <span className="font-medium text-[#242424] capitalize">{activeInspectorItem.kind || "file"}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#616161]">Size</span>
                        <span className="font-mono text-[#242424]">{formatBytes(activeInspectorItem.size)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#616161]">Modified</span>
                        <span className="text-[#242424]">{formatRelativeTime(activeInspectorItem.modified)}</span>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-black/[0.06]">
                      <button
                        type="button"
                        onClick={() => openInDefaultViewer(activeInspectorItem)}
                        className="btn-primary w-full"
                      >
                        <ExternalLink className="w-4 h-4" />
                        <span>Open</span>
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <a
                          href={mediaUrl(activeInspectorItem.path, { download: true })}
                          download={activeInspectorItem.name}
                          className="btn-secondary text-[13px]"
                        >
                          <Download className="w-4 h-4" />
                          <span>Download</span>
                        </a>

                        {canUpdate && (isAdmin || activeInspectorItem.kind !== "audio") && (
                          <button
                            type="button"
                            onClick={() => handleToggleFavorite(activeInspectorItem)}
                            className="btn-secondary text-[13px]"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                inspectorIsStarred ? "text-amber-400 fill-amber-400" : "text-[#616161]"
                              }`}
                            />
                            <span>{inspectorIsStarred ? "Starred" : "Star"}</span>
                          </button>
                        )}
                      </div>

                      {inspectorCanModify && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => openMoveModal(activeInspectorItem)}
                            className="btn-secondary text-[13px]"
                          >
                            <FolderInput className="w-4 h-4 text-[#0F6CBD]" />
                            <span>Move</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenameTarget(activeInspectorItem);
                              setRenameValue(activeInspectorItem.name);
                            }}
                            className="btn-secondary text-[13px]"
                          >
                            <Edit3 className="w-4 h-4 text-[#616161]" />
                            <span>Rename</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDelete(activeInspectorItem)}
                            className="btn-danger col-span-2 text-[13px]"
                          >
                            <Trash2 className="w-4 h-4" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="space-y-6">
                    <div className="space-y-2">
                      <h2 className="text-[16px] font-semibold text-[#242424]">Information</h2>
                      <p className="text-[14px] text-[#616161]">
                        Select any file to preview its contents and inspect metadata here.
                      </p>
                    </div>
                    <div className="border-t border-black/[0.06] pt-4 space-y-2 text-[14px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[#616161]">Location</span>
                        <span className="font-mono text-[13px] text-[#242424]">
                          /{currentDir || ""}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#616161]">Folders</span>
                        <span className="font-mono text-[#242424]">{folders.length}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#616161]">Files</span>
                        <span className="font-mono text-[#242424]">{displayedItems.filter((i) => !i.isDir).length}</span>
                      </div>
                    </div>
                  </div>
                )}
              </aside>
            </div>
          )}
        </div>
      </AppShell>

      {/* ==================== MOBILE BOTTOM NAV (< md) ==================== */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E0E0E0] px-4 pt-2 pb-safe"
      >
        <div className={`grid ${canWrite ? "grid-cols-5" : "grid-cols-4"} gap-2 items-center max-w-md mx-auto`}>
          {[
            { id: "Home", label: "Home", icon: Home },
            { id: "My Files", label: "Files", icon: Folder },
            ...(canWrite ? [{ id: "__upload__", label: "Upload", icon: Upload, isAction: true }] : []),
            { id: "Photos", label: "Photos", icon: ImageIcon },
            { id: "Starred", label: "Starred", icon: Star },
          ].map((item) => {
            const Icon = item.icon;
            if (item.isAction) {
              // Deliberately unlike the nav tabs: a raised, filled FAB-style
              // circle straddling the nav bar's top edge (white ring cuts it
              // out of the bar), so upload reads as an action, not a tab.
              return (
                <button
                  key="upload-btn"
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label={uploading ? `Uploading ${uploadProgress?.done ?? 0} of ${uploadProgress?.total ?? 0} files` : "Upload file"}
                  className="group relative z-10 flex min-h-10 flex-col items-center justify-center gap-2 px-2 cursor-pointer disabled:cursor-wait"
                >
                  <span
                    className={`-mt-5 flex h-11 w-11 items-center justify-center rounded-full bg-[#0F6CBD] text-white ring-[3px] ring-white shadow-[0_6px_16px_rgba(15,108,189,0.4)] transition-all duration-150 group-hover:bg-[#115EA3] group-active:scale-95 ${uploading ? "bg-[#115EA3]" : ""}`}
                  >
                    {uploading ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <Icon className="h-5 w-5" strokeWidth={2.5} />
                    )}
                  </span>
                  <span className="text-[11px] font-semibold leading-none text-[#0F6CBD]">
                    {uploading && uploadProgress
                      ? `${uploadProgress.done}/${uploadProgress.total}`
                      : "Upload"}
                  </span>
                </button>
              );
            }
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => handleSelectNav(item.id)}
                className={`min-h-10 flex flex-col items-center justify-center gap-1 px-2 transition-colors cursor-pointer ${
                  active ? "text-[#0F6CBD]" : "text-[#616161] hover:text-[#242424]"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className={`text-[11px] leading-none ${active ? "font-semibold" : "font-medium"}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ==================== NEW FOLDER MODAL ==================== */}
      {newFolderAnim.render && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-xs p-4 ${
            newFolderAnim.closing ? "pn-overlay-out" : "pn-overlay"
          }`}
        >
          <form
            onSubmit={handleCreateFolder}
            className={`surface-elevated rounded-md w-full max-w-md p-6 space-y-6 text-left ${
              newFolderAnim.closing ? "pn-dialog-out" : "pn-dialog"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[18px] font-semibold tracking-tight text-[#242424]">Create New Folder</h3>
              <button
                type="button"
                onClick={() => setNewFolderOpen(false)}
                className="w-10 h-10 rounded-md text-[#616161] hover:bg-[#F5F5F5] hover:text-[#242424] flex items-center justify-center cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2">
              <label className="block text-[13px] font-medium text-[#242424]">Folder Name</label>
              <input
                type="text"
                autoFocus
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Folder name (e.g., Work Archives)"
                className="input-modern"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewFolderOpen(false)}
                className="btn-subtle"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-primary px-6"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== RENAME MODAL ==================== */}
      {renameTarget && (
        <div className="pn-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-xs p-4">
          <form
            onSubmit={handleRenameSubmit}
            className="pn-dialog surface-elevated rounded-md w-full max-w-md p-6 space-y-6 text-left"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[18px] font-semibold tracking-tight text-[#242424]">Rename Item</h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="w-10 h-10 rounded-md text-[#616161] hover:bg-[#F5F5F5] hover:text-[#242424] flex items-center justify-center cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2">
              <label className="block text-[13px] font-medium text-[#242424]">New Name</label>
              <input
                type="text"
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="input-modern"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="btn-subtle"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-primary px-6"
              >
                Rename
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== MOBILE LONG-PRESS ACTION SHEET ==================== */}
      {actionSheetItem && (
        <div
          onClick={() => setActionSheetItem(null)}
          className="pn-overlay fixed inset-0 z-50 bg-[#201F1E]/45 flex items-end justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="pn-dialog bg-white rounded-md w-full max-w-md shadow-2xl border border-[#E0E0E0] overflow-hidden pb-safe"
          >
            <div className="p-4 border-b border-[#E0E0E0] flex items-center gap-4 text-left">
              <FileTypeIcon file={actionSheetItem} />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-[15px] font-bold text-[#201F1E] truncate">
                  {actionSheetItem.name}
                </div>
                <div className="text-[12px] text-slate-500">
                  {actionSheetItem.isDir
                    ? "Folder"
                    : `${formatBytes(actionSheetItem.size)}, ${formatRelativeTime(
                        actionSheetItem.modified
                      )}`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActionSheetItem(null)}
                className="w-10 h-10 rounded-md text-slate-400 hover:bg-[#F5F5F5] flex items-center justify-center shrink-0"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-2">
              <button
                type="button"
                onClick={() => {
                  const target = actionSheetItem;
                  setActionSheetItem(null);
                  openItem(target, true);
                }}
                className="w-full min-h-10 text-left px-4 rounded-md text-[14px] font-medium text-slate-800 hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer"
              >
                {actionSheetItem.isDir ? (
                  <FolderOpen className="w-4 h-4 text-slate-500" />
                ) : (
                  <ExternalLink className="w-4 h-4 text-slate-500" />
                )}
                <span>{actionSheetItem.isDir ? "Open Folder" : "Open"}</span>
              </button>

              {!actionSheetItem.isDir && (
                <a
                  href={mediaUrl(actionSheetItem.path, { download: true })}
                  download={actionSheetItem.name}
                  onClick={() => setActionSheetItem(null)}
                  className="w-full min-h-10 text-left px-4 rounded-md text-[14px] font-medium text-slate-800 hover:bg-[#F5F5F5] flex items-center gap-2"
                >
                  <Download className="w-4 h-4 text-[#0F6CBD]" />
                  <span>Download</span>
                </a>
              )}

              {!actionSheetItem.isDir && canUpdate && (isAdmin || actionSheetItem.kind !== "audio") && (
                <button
                  type="button"
                  onClick={() => {
                    const target = actionSheetItem;
                    setActionSheetItem(null);
                    handleToggleFavorite(target);
                  }}
                  className="w-full min-h-10 text-left px-4 rounded-md text-[14px] font-medium text-slate-800 hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer"
                >
                  <Star className="w-4 h-4 text-amber-500" />
                  <span>
                    {favoritePaths.has(actionSheetItem.path) ? "Unstar" : "Add to Starred"}
                  </span>
                </button>
              )}

              {canUpdate && (isAdmin || actionSheetItem.can_delete) && (
                <>
                  <button
                    type="button"
                    onClick={() => openMoveModal(actionSheetItem)}
                    className="w-full min-h-10 text-left px-4 rounded-md text-[14px] font-medium text-slate-800 hover:bg-[#E5F0FF] flex items-center gap-2 cursor-pointer"
                  >
                    <FolderInput className="w-4 h-4 text-[#0F6CBD]" />
                    <span>Move to Folder</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const target = actionSheetItem;
                      setActionSheetItem(null);
                      setRenameTarget(target);
                      setRenameValue(target.name);
                    }}
                    className="w-full min-h-10 text-left px-4 rounded-md text-[14px] font-medium text-slate-800 hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4 text-slate-500" />
                    <span>Rename</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const target = actionSheetItem;
                      setActionSheetItem(null);
                      requestDelete(target);
                    }}
                    className="w-full min-h-10 text-left px-4 rounded-md text-[14px] font-medium text-red-600 hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== MOVE DESTINATION MODAL ==================== */}
      {moveTarget && (
        <div className="pn-overlay fixed inset-0 z-50 flex items-center justify-center bg-[#201F1E]/45 p-4">
          <form
            onSubmit={handleMoveSubmit}
            className="pn-dialog bg-white rounded-md shadow-xl border border-[#E0E0E0] w-full max-w-md overflow-hidden text-left"
          >
            <div className="p-6 border-b border-[#E0E0E0] flex items-center justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <h3 className="text-[18px] font-bold text-[#201F1E]">
                  {moveTargets.length > 1 ? `Move ${moveTargets.length} Items` : "Move Item"}
                </h3>
                <p className="text-[13px] text-slate-500 truncate">
                  {moveTargets.length > 1 ? "Selected items" : moveTarget.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoveTarget(null)}
                className="w-10 h-10 rounded-md text-slate-400 hover:bg-[#F5F5F5] hover:text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="flex items-center gap-2 flex-wrap text-[13px] font-medium text-slate-600 bg-[#FAFAFA] border border-[#E0E0E0] p-2 rounded-md">
                <button
                  type="button"
                  onClick={() => {
                    setMoveBrowseDir("");
                    loadMoveFolders("");
                  }}
                  className="min-h-10 px-2 rounded-lg hover:text-[#0F6CBD] cursor-pointer"
                >
                  Root
                </button>
                {moveBreadcrumbs.map((b) => (
                  <React.Fragment key={b.path}>
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                    <button
                      type="button"
                      onClick={() => {
                        setMoveBrowseDir(b.path);
                        loadMoveFolders(b.path);
                      }}
                      className="min-h-10 px-2 rounded-lg hover:text-[#0F6CBD] cursor-pointer"
                    >
                      {b.label}
                    </button>
                  </React.Fragment>
                ))}
              </div>

              <div className="border border-[#E0E0E0] rounded-md max-h-56 overflow-y-auto divide-y divide-[#E0E0E0]">
                {moveLoading ? (
                  <div className="p-6 text-left text-[13px] text-slate-500">
                    Loading folders...
                  </div>
                ) : moveFolders.filter((f) => f.path !== moveTarget.path).length === 0 ? (
                  <div className="p-6 text-left text-[13px] text-slate-400">
                    No subfolders here
                  </div>
                ) : (
                  moveFolders
                    .filter((f) => f.path !== moveTarget.path)
                    .map((folder) => (
                      <button
                        key={folder.path}
                        type="button"
                        onClick={() => {
                          setMoveBrowseDir(folder.path);
                          loadMoveFolders(folder.path);
                        }}
                        className="w-full min-h-10 px-4 flex items-center justify-between hover:bg-[#FAFAFA] text-left cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Folder className="w-4 h-4 text-[#0F6CBD] shrink-0" />
                          <span className="text-[14px] font-medium text-[#201F1E] truncate">
                            {folder.name}
                          </span>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </button>
                    ))
                )}
              </div>

              {canWrite && (
                <div className="space-y-2">
                  <label className="block text-[13px] font-medium text-slate-700">
                    Or move into a new folder (optional)
                  </label>
                  <input
                    type="text"
                    value={moveNewFolder}
                    onChange={(e) => setMoveNewFolder(e.target.value)}
                    placeholder="New folder name..."
                    className="w-full h-12 px-4 rounded-md border border-[#E0E0E0] focus:border-[#0F6CBD] outline-none text-[14px]"
                  />
                </div>
              )}
            </div>

            <div className="p-6 bg-[#FAFAFA] border-t border-[#E0E0E0] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMoveTarget(null)}
                className="h-12 px-4 rounded-md text-[14px] font-medium text-slate-600 hover:bg-[#F5F5F5] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-12 px-6 rounded-md text-[14px] font-semibold bg-[#0F6CBD] hover:bg-[#115EA3] text-white cursor-pointer"
              >
                Move Here
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={bulkDeleteOpen}
        title={`Delete ${deletableSelected.length} item${deletableSelected.length === 1 ? "" : "s"}?`}
        description="The selected items will be permanently removed from PocketNode. This cannot be undone."
        confirmLabel={`Delete ${deletableSelected.length || ""}`.trim()}
        busy={bulkBusy}
        onConfirm={handleBulkDelete}
        onClose={() => setBulkDeleteOpen(false)}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : ""}
        description="This permanently removes the item from PocketNode. This cannot be undone."
        confirmLabel="Delete"
        busy={deleteBusy}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </>
  );
}
