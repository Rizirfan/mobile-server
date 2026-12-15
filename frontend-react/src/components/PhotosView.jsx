import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Film,
  FolderHeart,
  FolderPlus,
  Heart,
  ListChecks,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog, PromptDialog } from "@/components/ui";
import { apiJson, mediaUrl, thumbUrl, useAuth } from "@/lib/auth";
import { formatBytes } from "@/lib/format";
import { useToast } from "@/lib/toast";

const SUB_TABS = [
  { id: "Timeline", label: "Timeline" },
  { id: "Photos", label: "Photos" },
  { id: "Videos", label: "Videos" },
  { id: "Favorites", label: "Favorites" },
  { id: "Albums", label: "Albums" },
];

function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatDayHeading(tsSeconds) {
  if (!tsSeconds) return "Unknown date";
  const d = new Date(tsSeconds * 1000);
  if (Number.isNaN(d.getTime())) return "Unknown date";
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(d, today)) return "Today";
  if (sameDay(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function dayKeyFromTs(tsSeconds) {
  if (!tsSeconds) return "unknown";
  const d = new Date(tsSeconds * 1000);
  if (Number.isNaN(d.getTime())) return "unknown";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function groupByDate(items) {
  const groups = [];
  const map = new Map();
  for (const item of items) {
    const ts = item.taken_at || item.modified || 0;
    const key = dayKeyFromTs(ts);
    let grp = map.get(key);
    if (!grp) {
      grp = { key, label: formatDayHeading(ts), items: [] };
      map.set(key, grp);
      groups.push(grp);
    }
    grp.items.push(item);
  }
  return groups;
}

export function PhotosView({ searchQuery = "", refreshKey = 0 }) {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();

  const [subTab, setSubTab] = useState("Timeline");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  const [items, setItems] = useState([]);
  const [memories, setMemories] = useState([]);
  const [counts, setCounts] = useState({ image: 0, video: 0 });
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [albums, setAlbums] = useState([]);
  const [selectedAlbum, setSelectedAlbum] = useState(null);
  const [createAlbumOpen, setCreateAlbumOpen] = useState(false);
  const [createAlbumBusy, setCreateAlbumBusy] = useState(false);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedPaths, setSelectedPaths] = useState([]);
  const [albumPickerOpen, setAlbumPickerOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(-1);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchQuery.trim()), 200);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const loadMemories = useCallback(async () => {
    try {
      const data = await apiJson("/api/photos/memories");
      setMemories(data.items || []);
    } catch {
      setMemories([]);
    }
  }, []);

  const loadAlbums = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiJson("/api/photos/albums");
      const list = (data.albums || []).filter(
        (a) => !a.cover || a.cover.kind === "image" || a.cover.kind === "video"
      );
      setAlbums(list);
    } catch (err) {
      showToast(err.message || "Failed to load albums", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadTimeline = useCallback(
    async ({ cursor = null, append = false } = {}) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const kind =
          subTab === "Photos"
            ? "image"
            : subTab === "Videos"
            ? "video"
            : "visual";
        const params = new URLSearchParams({
          kind,
          limit: "90",
        });
        if (subTab === "Favorites") params.set("favorite", "1");
        if (debouncedQuery) params.set("q", debouncedQuery);
        if (cursor?.before) params.set("before", String(cursor.before));
        if (cursor?.before_path) params.set("before_path", cursor.before_path);

        const data = await apiJson(`/api/photos/timeline?${params.toString()}`);
        const incoming = data.items || [];
        setItems((prev) => (append ? [...prev, ...incoming] : incoming));
        setNextCursor(data.next || null);
        if (data.counts) setCounts(data.counts);
      } catch (err) {
        showToast(err.message || "Failed to load gallery", "error");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [subTab, debouncedQuery, showToast]
  );

  const openAlbum = useCallback(
    async (albumId) => {
      setLoading(true);
      try {
        const data = await apiJson(`/api/photos/albums/${albumId}`);
        const album = data.album || null;
        setSelectedAlbum(album);
        setItems((album?.items || []).filter((i) => i.kind === "image" || i.kind === "video"));
        setNextCursor(null);
      } catch (err) {
        showToast(err.message || "Failed to open album", "error");
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadMemories();
  }, [loadMemories]);

  useEffect(() => {
    setLightboxIndex(-1);
    setSelectedPaths([]);
    if (subTab === "Albums") {
      if (!selectedAlbum) {
        loadAlbums();
      }
    } else {
      setSelectedAlbum(null);
      loadTimeline({ cursor: null, append: false });
    }
  }, [subTab, debouncedQuery, selectedAlbum, refreshKey, loadAlbums, loadTimeline]);

  const handleToggleFavorite = async (item, e) => {
    e?.stopPropagation();
    try {
      const res = await apiJson("/api/photos/favorite", {
        method: "POST",
        body: JSON.stringify({ path: item.path }),
      });
      const fav = Boolean(res.favorite);
      setItems((prev) =>
        prev.map((x) => (x.path === item.path ? { ...x, favorite: fav } : x))
      );
      setMemories((prev) =>
        prev.map((x) => (x.path === item.path ? { ...x, favorite: fav } : x))
      );
      showToast(fav ? "Added to favorites" : "Removed from favorites", "success");
    } catch (err) {
      showToast(err.message || "Failed to update favorite", "error");
    }
  };

  const handleCreateAlbum = async (name) => {
    setCreateAlbumBusy(true);
    try {
      await apiJson("/api/photos/albums", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setCreateAlbumOpen(false);
      showToast(`Created album "${name}"`, "success");
      loadAlbums();
    } catch (err) {
      showToast(err.message || "Failed to create album", "error");
    } finally {
      setCreateAlbumBusy(false);
    }
  };

  const handleAddToAlbum = async (albumId, albumName) => {
    const paths = selectedPaths.length ? selectedPaths : activeItem ? [activeItem.path] : [];
    if (!paths.length) return;
    try {
      await apiJson(`/api/photos/albums/${albumId}/items`, {
        method: "POST",
        body: JSON.stringify({ paths, action: "add" }),
      });
      setAlbumPickerOpen(false);
      setSelectedPaths([]);
      showToast(`Added ${paths.length} item${paths.length > 1 ? "s" : ""} to "${albumName}"`, "success");
    } catch (err) {
      showToast(err.message || "Failed to add to album", "error");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    try {
      if (deleteTarget.kind === "album") {
        await apiJson(`/api/photos/albums/${deleteTarget.album.id}/delete`, {
          method: "POST",
          body: JSON.stringify({}),
        });
        setSelectedAlbum(null);
        loadAlbums();
        showToast("Album deleted", "success");
      } else if (deleteTarget.kind === "bulk") {
        const targets = deleteTarget.paths || [];
        let deleted = 0;
        for (const p of targets) {
          await apiJson("/api/media/delete", {
            method: "POST",
            body: JSON.stringify({ path: p }),
          });
          deleted += 1;
        }
        const removedSet = new Set(targets);
        setItems((prev) => prev.filter((x) => !removedSet.has(x.path)));
        setMemories((prev) => prev.filter((x) => !removedSet.has(x.path)));
        setSelectedPaths([]);
        setSelectMode(false);
        showToast(`Deleted ${deleted} item${deleted > 1 ? "s" : ""}`, "success");
      } else {
        await apiJson("/api/media/delete", {
          method: "POST",
          body: JSON.stringify({ path: deleteTarget.item.path }),
        });
        setItems((prev) => prev.filter((x) => x.path !== deleteTarget.item.path));
        setMemories((prev) => prev.filter((x) => x.path !== deleteTarget.item.path));
        setLightboxIndex(-1);
        showToast("Deleted item", "success");
      }
      setDeleteTarget(null);
    } catch (err) {
      showToast(err.message || "Delete failed", "error");
    } finally {
      setDeleteBusy(false);
    }
  };

  const deletableSelectedPaths = useMemo(() => {
    const deletableMap = new Set(items.filter((i) => i.can_delete).map((i) => i.path));
    return selectedPaths.filter((p) => deletableMap.has(p));
  }, [items, selectedPaths]);

  const exitSelection = () => {
    setSelectMode(false);
    setSelectedPaths([]);
  };

  const toggleSelect = (path, e) => {
    e.stopPropagation();
    setSelectedPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path]
    );
  };

  const openAlbumPicker = async () => {
    try {
      const data = await apiJson("/api/photos/albums");
      setAlbums(data.albums || []);
      setAlbumPickerOpen(true);
    } catch (err) {
      showToast(err.message || "Failed to load albums", "error");
    }
  };

  const activeItem =
    lightboxIndex >= 0 && lightboxIndex < items.length ? items[lightboxIndex] : null;

  useEffect(() => {
    if (!activeItem) return;
    const onKey = (e) => {
      if (e.key === "Escape") setLightboxIndex(-1);
      else if (e.key === "ArrowLeft") setLightboxIndex((i) => (i > 0 ? i - 1 : i));
      else if (e.key === "ArrowRight") setLightboxIndex((i) => (i < items.length - 1 ? i + 1 : i));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeItem, items.length]);

  const dateGroups = useMemo(() => groupByDate(items), [items]);

  const filteredAlbums = useMemo(() => {
    if (!debouncedQuery) return albums;
    const q = debouncedQuery.toLowerCase();
    return albums.filter((a) => (a.name || "").toLowerCase().includes(q));
  }, [albums, debouncedQuery]);

  return (
    <div className="space-y-3 sm:space-y-4 w-full min-w-0">
      {/* Selection Action Bar */}
      {(selectMode || selectedPaths.length > 0) && (subTab !== "Albums" || selectedAlbum) && (
        <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border border-[#E0E0E0] rounded-md px-3 py-2 flex items-center gap-2 flex-wrap shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <button
            type="button"
            onClick={exitSelection}
            aria-label="Cancel selection"
            className="w-8 h-8 rounded text-[#616161] hover:text-[#242424] hover:bg-[#F5F5F5] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
          <span className="text-[13px] font-semibold text-[#242424]">
            {selectedPaths.length} selected
          </span>
          <button
            type="button"
            onClick={() => {
              if (items.length > 0 && selectedPaths.length === items.length) {
                setSelectedPaths([]);
              } else {
                setSelectedPaths(items.map((i) => i.path));
              }
            }}
            className="h-8 px-2.5 rounded text-[13px] font-medium text-[#0F6CBD] hover:bg-[#EFF6FC] cursor-pointer"
          >
            {items.length > 0 && selectedPaths.length === items.length ? "Deselect all" : "Select all"}
          </button>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              disabled={!selectedPaths.length}
              onClick={openAlbumPicker}
              className="btn-secondary h-8 min-h-8 px-3 text-[13px] disabled:opacity-50"
            >
              <Plus className="w-4 h-4 text-[#0F6CBD]" />
              <span>Add to Album</span>
            </button>
            <button
              type="button"
              disabled={!deletableSelectedPaths.length}
              onClick={() => setDeleteTarget({ kind: "bulk", paths: deletableSelectedPaths })}
              className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded bg-[#D13438] hover:bg-[#A4262C] text-white text-[13px] font-semibold cursor-pointer transition-colors disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete{deletableSelectedPaths.length ? ` (${deletableSelectedPaths.length})` : ""}</span>
            </button>
          </div>
        </div>
      )}

      {/* Sub-navigation & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0 overflow-x-auto no-scrollbar">
          {selectedAlbum ? (
            <button
              type="button"
              onClick={() => setSelectedAlbum(null)}
              className="btn-secondary h-9 px-3 shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="truncate max-w-[200px]">Albums / {selectedAlbum.name}</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1 bg-white border border-[#E0E0E0] p-1 rounded-md shrink-0">
              {SUB_TABS.map((t) => {
                const active = subTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedAlbum(null);
                      setSubTab(t.id);
                    }}
                    className={`h-8 px-3 rounded text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? "bg-[#0F6CBD] text-white"
                        : "text-[#616161] hover:text-[#242424] hover:bg-[#F5F5F5]"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(subTab !== "Albums" || selectedAlbum) && items.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (selectMode) exitSelection();
                else setSelectMode(true);
              }}
              className={`h-9 px-3 rounded-md border text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                selectMode
                  ? "bg-[#EFF6FC] border-[#0F6CBD] text-[#0F6CBD]"
                  : "bg-white border-[#E0E0E0] text-[#242424] hover:bg-[#F5F5F5]"
              }`}
            >
              <ListChecks className="w-4 h-4" />
              <span>{selectMode ? "Done" : "Select"}</span>
            </button>
          )}

          {subTab === "Albums" && !selectedAlbum && (
            <button
              type="button"
              onClick={() => setCreateAlbumOpen(true)}
              className="btn-primary h-9 px-3.5"
            >
              <FolderPlus className="w-4 h-4" />
              <span>New Album</span>
            </button>
          )}

          {selectedAlbum && (isAdmin || selectedAlbum.created_by === user) && (
            <button
              type="button"
              onClick={() => setDeleteTarget({ kind: "album", album: selectedAlbum })}
              className="btn-secondary h-9 px-3 text-red-600"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete Album</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (subTab === "Albums" && !selectedAlbum) loadAlbums();
              else if (selectedAlbum) openAlbum(selectedAlbum.id);
              else loadTimeline({ cursor: null, append: false });
            }}
            className="btn-secondary h-9 px-3"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Memories Strip */}
      {subTab === "Timeline" && !debouncedQuery && memories.length > 0 && (
        <section className="space-y-2.5">
          <div className="text-[13px] font-semibold text-[#242424]">
            Memories
          </div>
          <div className="flex gap-3 overflow-x-auto pb-2">
            {memories.map((m) => (
              <button
                key={m.path}
                type="button"
                onClick={() => {
                  const idx = items.findIndex((i) => i.path === m.path);
                  if (idx >= 0) setLightboxIndex(idx);
                  else {
                    setItems((prev) => [m, ...prev]);
                    setLightboxIndex(0);
                  }
                }}
                className="relative w-36 h-44 rounded-lg overflow-hidden shrink-0 bg-[#E9ECEF] group cursor-pointer text-left"
              >
                <img
                  src={thumbUrl(m.path, 480, m.modified)}
                  alt={m.name}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                />
                <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/75 to-transparent text-white">
                  <div className="text-[11px] font-semibold truncate">
                    {formatDayHeading(m.taken_at || m.modified)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Albums Grid */}
      {subTab === "Albums" && !selectedAlbum && (
        loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="pn-skeleton aspect-square rounded-md" />
            ))}
          </div>
        ) : filteredAlbums.length === 0 ? (
          <div className="surface-grouped rounded-md p-8 text-center space-y-3">
            <p className="text-[14px] text-[#616161]">
              No albums yet. Create an album and add photos from your Timeline.
            </p>
            <button
              type="button"
              onClick={() => setCreateAlbumOpen(true)}
              className="btn-primary"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Create Album</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredAlbums.map((album) => (
              <button
                key={album.id}
                type="button"
                onClick={() => openAlbum(album.id)}
                className="group text-left bg-white border border-[#E0E0E0] rounded-md overflow-hidden hover:border-[#0F6CBD] transition-colors cursor-pointer"
              >
                <div className="aspect-square bg-[#F5F5F5] overflow-hidden relative">
                  {album.cover ? (
                    <img
                      src={thumbUrl(album.cover.path, 480, album.cover.modified)}
                      alt={album.name}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#9E9E9E]">
                      <FolderHeart className="w-10 h-10" />
                    </div>
                  )}
                </div>
                <div className="p-3">
                  <div className="text-[14px] font-semibold text-[#242424] truncate">
                    {album.name}
                  </div>
                  <div className="text-[12px] text-[#616161] mt-0.5">
                    {album.count || 0} item{album.count === 1 ? "" : "s"}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )
      )}

      {/* Photo & Video Timeline Grid */}
      {(subTab !== "Albums" || selectedAlbum) && (
        loading && items.length === 0 ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2">
            {Array.from({ length: 18 }).map((_, idx) => (
              <div key={idx} className="pn-skeleton aspect-square rounded" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="surface-grouped rounded-md p-8 text-center text-[14px] text-[#616161]">
            {debouncedQuery
              ? `No media matching "${debouncedQuery}".`
              : "No photos or videos found yet."}
          </div>
        ) : (
          <div className="space-y-6">
            {dateGroups.map((group) => (
              <section key={group.key} className="space-y-2.5">
                <h2 className="text-[13px] font-semibold text-[#616161] sticky top-0 bg-[#F5F5F5]/95 backdrop-blur py-1 z-10">
                  {group.label}
                </h2>
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-1 sm:gap-2">
                  {group.items.map((item) => {
                    const globalIdx = items.findIndex((x) => x.path === item.path);
                    const isSelected = selectedPaths.includes(item.path);
                    return (
                      <div
                        key={item.path}
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          if (selectMode || selectedPaths.length > 0) {
                            toggleSelect(item.path, e);
                          } else {
                            setLightboxIndex(globalIdx);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            if (selectMode || selectedPaths.length > 0) {
                              toggleSelect(item.path, e);
                            } else {
                              setLightboxIndex(globalIdx);
                            }
                          }
                        }}
                        className={`group relative aspect-square bg-[#E9ECEF] rounded overflow-hidden cursor-pointer focus:outline-none ${
                          isSelected ? "ring-2 ring-[#0F6CBD]" : "focus:ring-2 focus:ring-[#0F6CBD]"
                        }`}
                      >
                        <img
                          src={thumbUrl(item.path, 480, item.modified)}
                          alt={item.name}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                        />

                        <button
                          type="button"
                          onClick={(e) => toggleSelect(item.path, e)}
                          aria-label={isSelected ? "Deselect" : "Select"}
                          className={`absolute top-1.5 left-1.5 w-6 h-6 rounded-full flex items-center justify-center border transition-opacity cursor-pointer ${
                            isSelected
                              ? "bg-[#0F6CBD] border-[#0F6CBD] text-white opacity-100"
                              : "bg-black/40 border-white/70 text-transparent opacity-0 group-hover:opacity-100"
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>

                        {item.kind === "video" && (
                          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-medium flex items-center gap-1">
                            <Film className="w-3 h-3" />
                            {item.duration ? formatDuration(item.duration) : "VIDEO"}
                          </span>
                        )}

                        <button
                          type="button"
                          onClick={(e) => handleToggleFavorite(item, e)}
                          aria-label={item.favorite ? "Unfavorite" : "Favorite"}
                          className={`absolute bottom-1.5 right-1.5 w-7 h-7 rounded-full flex items-center justify-center transition-opacity cursor-pointer ${
                            item.favorite
                              ? "bg-black/60 text-rose-400 opacity-100"
                              : "bg-black/50 text-white/80 opacity-0 group-hover:opacity-100"
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${item.favorite ? "fill-current" : ""}`} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            {nextCursor && !selectedAlbum && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => loadTimeline({ cursor: nextCursor, append: true })}
                  className="btn-secondary px-6"
                >
                  {loadingMore ? "Loading…" : "Load more"}
                </button>
              </div>
            )}
          </div>
        )
      )}

      {/* Lightbox Viewer (Portal to document.body so it always covers the full viewport) */}
      {activeItem &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] h-dvh w-screen bg-black/95 text-white flex flex-col overflow-hidden"
            onClick={() => setLightboxIndex(-1)}
          >
            <div
              className="min-h-14 px-3 sm:px-5 py-2 flex items-center justify-between gap-3 border-b border-white/10 shrink-0 bg-black/40"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium truncate">
                  {activeItem.name}
                </div>
                <div className="text-[12px] text-white/65 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <span>
                    {lightboxIndex + 1} / {items.length}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {new Date((activeItem.taken_at || activeItem.modified || 0) * 1000).toLocaleString()}
                  </span>
                  {activeItem.camera && (
                    <span className="hidden sm:inline-flex items-center gap-1">
                      <Camera className="w-3 h-3" />
                      {activeItem.camera}
                    </span>
                  )}
                  <span className="hidden sm:inline">{formatBytes(activeItem.size)}</span>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={(e) => handleToggleFavorite(activeItem, e)}
                  className="w-9 h-9 rounded-md hover:bg-white/10 flex items-center justify-center cursor-pointer"
                  title={activeItem.favorite ? "Remove favorite" : "Favorite"}
                >
                  <Heart className={`w-5 h-5 ${activeItem.favorite ? "fill-rose-500 text-rose-500" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={openAlbumPicker}
                  className="w-9 h-9 rounded-md hover:bg-white/10 flex items-center justify-center cursor-pointer"
                  title="Add to album"
                >
                  <FolderPlus className="w-5 h-5" />
                </button>
                <a
                  href={mediaUrl(activeItem.path, { download: true })}
                  download={activeItem.name}
                  className="w-9 h-9 rounded-md hover:bg-white/10 flex items-center justify-center"
                  title="Download original"
                >
                  <Download className="w-5 h-5" />
                </a>
                {activeItem.can_delete && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ kind: "item", item: activeItem })}
                    className="w-9 h-9 rounded-md hover:bg-red-500/20 text-red-400 flex items-center justify-center cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxIndex(-1)}
                  className="w-9 h-9 rounded-md hover:bg-white/10 flex items-center justify-center cursor-pointer"
                  aria-label="Close viewer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              className="flex-1 min-h-0 min-w-0 relative flex items-center justify-center p-2 sm:p-6 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {lightboxIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setLightboxIndex((i) => i - 1)}
                  className="absolute left-2 sm:left-4 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer"
                  aria-label="Previous"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
              )}

              {activeItem.kind === "video" ? (
                <video
                  key={activeItem.path}
                  src={mediaUrl(activeItem.path)}
                  controls
                  autoPlay
                  className="max-w-full max-h-full w-auto h-auto rounded"
                />
              ) : (
                <img
                  key={activeItem.path}
                  src={thumbUrl(activeItem.path, 1280, activeItem.modified)}
                  alt={activeItem.name}
                  className="max-w-full max-h-full w-auto h-auto object-contain select-none rounded"
                />
              )}

              {lightboxIndex < items.length - 1 && (
                <button
                  type="button"
                  onClick={() => setLightboxIndex((i) => i + 1)}
                  className="absolute right-2 sm:right-4 z-10 w-10 h-10 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer"
                  aria-label="Next"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              )}
            </div>
          </div>,
          document.body
        )}

      <PromptDialog
        open={createAlbumOpen}
        title="New Album"
        label="Album name"
        placeholder="e.g. Summer Trip 2026"
        confirmLabel="Create album"
        busy={createAlbumBusy}
        onConfirm={handleCreateAlbum}
        onClose={() => setCreateAlbumOpen(false)}
      />

      {albumPickerOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] bg-black/50 flex items-center justify-center p-4"
            onClick={() => setAlbumPickerOpen(false)}
          >
            <div
              className="bg-white rounded-md shadow-xl w-full max-w-sm p-5 space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[#242424]">Add to Album</h3>
                <button
                  type="button"
                  onClick={() => setAlbumPickerOpen(false)}
                  className="w-8 h-8 rounded hover:bg-[#F5F5F5] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {albums.length === 0 ? (
                <p className="text-[13px] text-[#616161]">
                  No albums yet. Create one first from the Albums tab.
                </p>
              ) : (
                <div className="max-h-64 overflow-y-auto divide-y divide-[#E0E0E0]">
                  {albums.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => handleAddToAlbum(a.id, a.name)}
                      className="w-full py-2.5 px-2 text-left hover:bg-[#F5F5F5] flex items-center justify-between text-[14px] cursor-pointer"
                    >
                      <span className="font-medium text-[#242424] truncate">{a.name}</span>
                      <span className="text-[12px] text-[#616161]">{a.count || 0}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.kind === "album"
            ? `Delete album "${deleteTarget.album.name}"?`
            : deleteTarget?.kind === "bulk"
            ? `Delete ${deleteTarget.paths.length} selected item${deleteTarget.paths.length > 1 ? "s" : ""}?`
            : deleteTarget
            ? `Delete "${deleteTarget.item.name}"?`
            : ""
        }
        description={
          deleteTarget?.kind === "album"
            ? "This removes the album. Your photos and videos remain safe in your drive."
            : "This permanently deletes the selected file(s) from your server."
        }
        confirmLabel="Delete"
        busy={deleteBusy}
        onConfirm={handleDeleteConfirm}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
