import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronDown,
  ChevronLeft,
  Clock,
  Disc,
  Download,
  Folder,
  HardDrive,
  Heart,
  Home,
  ListMusic,
  Maximize2,
  Menu,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  User,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { TrackArtwork } from "@/components/AlbumArtwork";
import { MusicLogo } from "@/components/BrandLogo";
import { apiFetch, apiJson, mediaUrl, useAuth } from "@/lib/auth";
import { formatDuration, formatStorageGb, getGreeting, parseTrackMeta } from "@/lib/format";
import { APP_THEMES } from "@/lib/theme";
import { useToast } from "@/lib/toast";

const MUSIC_NAV = [
  { id: "home", label: "Home", icon: Home },
  { id: "songs", label: "Songs", icon: Music },
  { id: "albums", label: "Albums", icon: Disc },
  { id: "artists", label: "Artists", icon: User },
  {
    id: "playlists",
    label: "Playlists",
    icon: ListMusic,
    matchActive: (v) => v === "playlistDetail",
  },
  { id: "favourites", label: "Favourites", icon: Heart },
  { id: "recent", label: "Recently Played", icon: Clock },
];

const PLAYLIST_THEMES = [
  { id: "chillVibes", label: "Sunset", classes: "from-amber-300 to-rose-400" },
  { id: "focus", label: "Ocean", classes: "from-sky-400 to-blue-700" },
  { id: "workout", label: "Midnight", classes: "from-slate-800 to-indigo-950" },
  { id: "myFavourites", label: "Pastel", classes: "from-indigo-200 via-purple-200 to-pink-200" },
];

export function MusicPlayerPage() {
  const { user, isAdmin } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const audioRef = useRef(null);
  const uploadInputRef = useRef(null);
  const canManageMusic = isAdmin;
  const canCreatePlaylist = true;

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [currentView, setCurrentView] = useState("home");
  const [selectedPlaylistId, setSelectedPlaylistId] = useState(null);
  const [selectedPlaylistDetail, setSelectedPlaylistDetail] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [tracks, setTracks] = useState([]);
  const [recentTracks, setRecentTracks] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [storage, setStorage] = useState(null);
  const [loading, setLoading] = useState(true);

  const [queuePaths, setQueuePaths] = useState([]);
  const [currentPath, setCurrentPath] = useState("");
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(75);
  const [isMuted, setIsMuted] = useState(false);
  const [prevVolume, setPrevVolume] = useState(75);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState("off"); // 'off' | 'all' | 'one'

  const [queueDrawerOpen, setQueueDrawerOpen] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [selectedTheme, setSelectedTheme] = useState("chillVibes");
  const [hoverSeek, setHoverSeek] = useState({ visible: false, pct: 0, time: 0 });
  const [addToPlaylistTrack, setAddToPlaylistTrack] = useState(null);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const [timelineRes, mediaRootRes, albumsRes, continueRes] = await Promise.all([
        apiJson("/api/photos/timeline?kind=audio&limit=500").catch(() => ({ items: [] })),
        apiJson("/api/media?kind=audio").catch(() => ({ files: [], storage: null })),
        apiJson("/api/photos/albums").catch(() => ({ albums: [] })),
        apiJson("/api/media/continue").catch(() => ({ items: [] })),
      ]);

      const mergedMap = new Map();
      for (const item of timelineRes.items || []) {
        mergedMap.set(item.path, parseTrackMeta(item));
      }
      for (const f of mediaRootRes.files || []) {
        if (!mergedMap.has(f.path)) {
          mergedMap.set(f.path, parseTrackMeta({ ...f, favorite: false, duration: 0 }));
        }
      }

      const list = Array.from(mergedMap.values());
      setTracks(list);
      setStorage(mediaRootRes.storage || null);
      setPlaylists(albumsRes.albums || []);

      const contAudio = (continueRes.items || [])
        .filter((i) => i.kind === "audio")
        .map(parseTrackMeta);
      setRecentTracks(contAudio);

      setQueuePaths((prev) => (prev.length ? prev : list.map((t) => t.path)));
      setCurrentPath((prev) => prev || list[0]?.path || "");
    } catch (err) {
      showToast(err.message || "Failed to load music library", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const currentTrack = useMemo(
    () => tracks.find((t) => t.path === currentPath) || tracks[0] || null,
    [tracks, currentPath]
  );

  const queueTracks = useMemo(() => {
    const map = new Map(tracks.map((t) => [t.path, t]));
    const resolved = queuePaths.map((p) => map.get(p)).filter(Boolean);
    return resolved.length ? resolved : tracks;
  }, [tracks, queuePaths]);

  const loadPlaylistDetail = useCallback(
    async (albumId) => {
      try {
        const res = await apiJson(`/api/photos/albums/${albumId}`);
        const album = res.album;
        if (album) {
          setSelectedPlaylistDetail({
            ...album,
            items: (album.items || [])
              .filter((i) => i.kind === "audio")
              .map(parseTrackMeta),
          });
        }
      } catch (err) {
        showToast(err.message || "Failed to load playlist", "error");
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (currentView === "playlistDetail" && selectedPlaylistId) {
      loadPlaylistDetail(selectedPlaylistId);
    }
  }, [currentView, selectedPlaylistId, loadPlaylistDetail]);

  const navigateTo = (view, playlistId = null) => {
    setCurrentView(view);
    setSelectedPlaylistId(playlistId);
    setSearchQuery("");
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const saveProgress = useCallback((path, pos, dur) => {
    if (!canManageMusic || !path || !Number.isFinite(pos)) return;
    apiFetch("/api/media/progress", {
      method: "POST",
      body: JSON.stringify({ path, position: pos, duration: dur || 0 }),
    }).catch(() => {});
  }, [canManageMusic]);

  const selectAndPlay = useCallback(
    (track, customQueue = null) => {
      if (!track) return;
      if (customQueue && customQueue.length) {
        setQueuePaths(customQueue.map((t) => t.path));
      } else if (queuePaths.length === 0) {
        setQueuePaths(tracks.map((t) => t.path));
      }
      setCurrentPath(track.path);
      setCurrentTime(0);
      setIsPlaying(true);

      setRecentTracks((prev) => {
        const filtered = prev.filter((t) => t.path !== track.path);
        return [track, ...filtered].slice(0, 20);
      });
    },
    [queuePaths.length, tracks]
  );

  const nextTrack = useCallback(
    (autoAdvance = false) => {
      if (!queueTracks.length) return;
      const idx = queueTracks.findIndex((t) => t.path === currentTrack?.path);
      let nextIdx = 0;
      if (isShuffle && queueTracks.length > 1) {
        do {
          nextIdx = Math.floor(Math.random() * queueTracks.length);
        } while (nextIdx === idx);
      } else {
        if (autoAdvance && repeatMode === "off" && idx === queueTracks.length - 1) {
          setIsPlaying(false);
          return;
        }
        nextIdx = (idx + 1) % queueTracks.length;
      }
      selectAndPlay(queueTracks[nextIdx]);
    },
    [queueTracks, currentTrack, isShuffle, repeatMode, selectAndPlay]
  );

  const prevTrack = useCallback(() => {
    if (!queueTracks.length) return;
    if (currentTime > 4 && audioRef.current) {
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const idx = queueTracks.findIndex((t) => t.path === currentTrack?.path);
    const prevIdx = (idx - 1 + queueTracks.length) % queueTracks.length;
    selectAndPlay(queueTracks[prevIdx]);
  }, [queueTracks, currentTime, currentTrack, selectAndPlay]);

  const togglePlay = useCallback(() => {
    if (!currentTrack) return;
    setIsPlaying((p) => !p);
  }, [currentTrack]);

  // Sync <audio> element with currentTrack & isPlaying
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    const targetSrc = mediaUrl(currentTrack.path);
    if (audio.getAttribute("data-path") !== currentTrack.path) {
      audio.src = targetSrc;
      audio.setAttribute("data-path", currentTrack.path);
    }
    audio.volume = isMuted ? 0 : volume / 100;
    if (isPlaying) {
      audio.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      audio.pause();
    }
  }, [currentTrack, isPlaying, volume, isMuted]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e) => {
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.code === "ArrowRight" && audioRef.current) {
        const next = Math.min(duration || 0, (audioRef.current.currentTime || 0) + 5);
        audioRef.current.currentTime = next;
        setCurrentTime(next);
      } else if (e.code === "ArrowLeft" && audioRef.current) {
        const next = Math.max(0, (audioRef.current.currentTime || 0) - 5);
        audioRef.current.currentTime = next;
        setCurrentTime(next);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [togglePlay, duration]);

  const handleToggleFav = async (track) => {
    if (!track) return;
    try {
      const res = await apiJson("/api/photos/favorite", {
        method: "POST",
        body: JSON.stringify({ path: track.path }),
      });
      setTracks((prev) =>
        prev.map((t) => (t.path === track.path ? { ...t, favorite: res.favorite } : t))
      );
      showToast(res.favorite ? "Added to Favourites" : "Removed from Favourites", "info");
    } catch (err) {
      showToast(err.message || "Failed to update favourite", "error");
    }
  };

  const handleUploadMusic = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    try {
      for (const file of files) {
        const qs = new URLSearchParams({ dir: "", name: file.name });
        const res = await apiFetch(`/api/media/upload?${qs.toString()}`, {
          method: "POST",
          headers: { "Content-Type": file.type || "audio/mpeg" },
          body: file,
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `Upload failed for ${file.name}`);
        }
      }
      showToast(`Uploaded ${files.length} track${files.length === 1 ? "" : "s"}`, "success");
      await loadLibrary();
    } catch (err) {
      showToast(err.message || "Upload failed", "error");
    }
  };

  const handleCreatePlaylist = async (e) => {
    e.preventDefault();
    const name = newPlaylistName.trim();
    if (!name) {
      showToast("Please enter a playlist name", "error");
      return;
    }
    try {
      const res = await apiJson("/api/photos/albums", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      localStorage.setItem(`pn_pl_theme_${res.album.id}`, selectedTheme);
      setCreateModalOpen(false);
      setNewPlaylistName("");
      showToast(`Created playlist "${name}"`, "success");
      await loadLibrary();
    } catch (err) {
      showToast(err.message || "Could not create playlist", "error");
    }
  };

  const handleAddTrackToPlaylist = async (albumId, trackPath) => {
    try {
      await apiJson(`/api/photos/albums/${albumId}/items`, {
        method: "POST",
        body: JSON.stringify({ paths: [trackPath], action: "add" }),
      });
      setAddToPlaylistTrack(null);
      showToast("Added track to playlist", "success");
      await loadLibrary();
      if (currentView === "playlistDetail" && Number(selectedPlaylistId) === albumId) {
        await loadPlaylistDetail(albumId);
      }
    } catch (err) {
      showToast(err.message || "Could not add to playlist", "error");
    }
  };

  const handleRemoveTrackFromPlaylist = async (albumId, trackPath) => {
    try {
      await apiJson(`/api/photos/albums/${albumId}/items`, {
        method: "POST",
        body: JSON.stringify({ paths: [trackPath], action: "remove" }),
      });
      showToast("Removed track from playlist", "info");
      await loadLibrary();
      await loadPlaylistDetail(albumId);
    } catch (err) {
      showToast(err.message || "Could not remove track", "error");
    }
  };

  const handleDeletePlaylist = async (album) => {
    if (!window.confirm(`Delete playlist "${album.name}"?`)) return;
    try {
      await apiJson(`/api/photos/albums/${album.id}/delete`, {
        method: "POST",
        body: "{}",
      });
      showToast(`Deleted playlist "${album.name}"`, "info");
      await loadLibrary();
      navigateTo("playlists");
    } catch (err) {
      showToast(err.message || "Could not delete playlist", "error");
    }
  };

  const playPlaylist = async (albumId) => {
    try {
      const res = await apiJson(`/api/photos/albums/${albumId}`);
      const items = (res.album?.items || []).filter((i) => i.kind === "audio").map(parseTrackMeta);
      if (!items.length) {
        showToast("This playlist has no audio tracks yet", "info");
        return;
      }
      selectAndPlay(items[0], items);
      showToast(`Playing "${res.album.name}"`, "success");
    } catch (err) {
      showToast(err.message || "Could not play playlist", "error");
    }
  };

  const albumsList = useMemo(() => {
    const map = new Map();
    for (const t of tracks) {
      if (!map.has(t.album)) {
        map.set(t.album, { album: t.album, artist: t.artist, artKey: t.artKey, tracks: [] });
      }
      map.get(t.album).tracks.push(t);
    }
    return Array.from(map.values());
  }, [tracks]);

  const artistsList = useMemo(() => {
    const map = new Map();
    for (const t of tracks) {
      if (!map.has(t.artist)) {
        map.set(t.artist, { name: t.artist, artKey: t.artKey, tracks: [] });
      }
      map.get(t.artist).tracks.push(t);
    }
    return Array.from(map.values());
  }, [tracks]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return tracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q)
    );
  }, [tracks, searchQuery]);

  const activeDuration = duration || currentTrack?.duration || 0;
  const progressPct = activeDuration
    ? Math.min(100, Math.max(0, (currentTime / activeDuration) * 100))
    : 0;
  const storagePct = storage?.total_bytes
    ? Math.min(100, Math.round((storage.used_bytes / storage.total_bytes) * 100))
    : 0;

  const getPlaylistArt = (pl, idx) => {
    const saved = localStorage.getItem(`pn_pl_theme_${pl.id}`);
    if (saved) return saved;
    const defaults = ["chillVibes", "focus", "workout", "myFavourites"];
    return defaults[idx % defaults.length];
  };

  const handleSeekClick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const nextSec = ratio * activeDuration;
    if (audioRef.current && Number.isFinite(nextSec)) {
      audioRef.current.currentTime = nextSec;
      setCurrentTime(nextSec);
    }
  };

  const renderSongCard = (track) => {
    const isCurrent = currentTrack?.path === track.path;
    const playingNow = isCurrent && isPlaying;
    return (
      <div
        key={track.path}
        onClick={() => selectAndPlay(track)}
        className="art-card group cursor-pointer"
      >
        <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-slate-200 shadow-xs mb-2.5">
          <TrackArtwork track={track} />
          <div
            className={`absolute inset-0 bg-black/20 ${
              isCurrent ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            } transition-opacity flex flex-col justify-between p-2.5`}
          >
            <div className="flex justify-end">
              <a
                href={mediaUrl(track.path, { download: true })}
                download={track.name}
                onClick={(e) => e.stopPropagation()}
                title="Download"
                className="w-7 h-7 rounded-full bg-white/90 hover:bg-white text-slate-800 flex items-center justify-center shadow-xs transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
              </a>
            </div>
            <div className="flex justify-end">
              <div className="w-9 h-9 rounded-full bg-[#7C3AED] text-white flex items-center justify-center shadow-md transform translate-y-1 group-hover:translate-y-0 transition-transform">
                {playingNow ? (
                  <div className="flex items-end gap-[2px] h-3.5">
                    <span className="w-[2.5px] bg-white rounded-full eq-bar-1" />
                    <span className="w-[2.5px] bg-white rounded-full eq-bar-2" />
                    <span className="w-[2.5px] bg-white rounded-full eq-bar-3" />
                  </div>
                ) : (
                  <Play className="w-4 h-4 fill-white ml-0.5" />
                )}
              </div>
            </div>
          </div>
        </div>
        <div
          className={`text-[14px] font-semibold truncate leading-snug ${
            isCurrent ? "text-[#7C3AED]" : "text-[#0F172A]"
          }`}
        >
          {track.title}
        </div>
        <div className="text-[12.5px] text-[#64748B] truncate mt-0.5">{track.artist}</div>
      </div>
    );
  };

  const renderTrackList = (title, list) => (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5 sm:mb-6">
        <div className="min-w-0">
          <h1 className="text-[24px] sm:text-[32px] font-bold tracking-tight text-gray-900 truncate">{title}</h1>
          <p className="text-[13.5px] sm:text-[14px] text-gray-500">{list.length} tracks in PocketNode</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {canManageMusic && (
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="px-3 sm:px-3.5 py-2 rounded-full border border-slate-200 bg-white/80 hover:bg-white text-slate-700 text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload</span>
            </button>
          )}
          {list.length > 0 && (
            <button
              type="button"
              onClick={() => selectAndPlay(list[0], list)}
              className="px-3.5 sm:px-4 py-2 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-[13px] sm:text-[13.5px] font-semibold flex items-center gap-1.5 sm:gap-2 shadow-xs cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-white" />
              <span>Play All</span>
            </button>
          )}
        </div>
      </div>

      {list.length === 0 ? (
        <div className="bg-white/80 backdrop-blur-md rounded-2xl border border-white/90 p-10 sm:p-12 text-center space-y-3 shadow-xs">
          <Music className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-slate-600 text-[14.5px] font-medium">No tracks found in {title}.</p>
          <p className="text-slate-400 text-[13px]">
            Upload `.mp3`, `.m4a`, `.flac`, `.wav`, or `.ogg` audio files to stream them here.
          </p>
        </div>
      ) : (
        <div className="bg-white/80 backdrop-blur-md rounded-2xl border border-white/90 overflow-hidden shadow-xs">
          <div className="divide-y divide-slate-100/90">
            {list.map((track, idx) => {
              const isCurrent = currentTrack?.path === track.path;
              return (
                <div
                  key={track.path}
                  onClick={() => selectAndPlay(track, list)}
                  className={`flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 sm:py-3 hover:bg-white/70 cursor-pointer transition-colors ${
                    isCurrent ? "bg-[#EDE9FE]/55" : ""
                  }`}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                    <span
                      className={`hidden sm:inline-block w-5 text-center text-[12.5px] font-medium shrink-0 ${
                        isCurrent ? "text-[#7C3AED] font-bold" : "text-slate-400"
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
                      <TrackArtwork track={track} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-[13.5px] sm:text-[14px] font-semibold truncate ${
                          isCurrent ? "text-[#7C3AED]" : "text-slate-900"
                        }`}
                      >
                        {track.title}
                      </div>
                      <div className="text-[12px] sm:text-[12.5px] text-slate-500 truncate">
                        {track.artist}
                        {track.album ? <span className="hidden sm:inline"> · {track.album}</span> : null}
                        {track.duration ? (
                          <span className="sm:hidden text-slate-400"> · {formatDuration(track.duration)}</span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1 sm:gap-2.5 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <a
                      href={mediaUrl(track.path, { download: true })}
                      download={track.name}
                      className="p-1.5 text-slate-400 hover:text-[#7C3AED] transition-colors"
                      title="Download track"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                    {canCreatePlaylist && (
                      <button
                        type="button"
                        onClick={() => setAddToPlaylistTrack(track)}
                        className="p-1.5 text-slate-400 hover:text-[#7C3AED] transition-colors cursor-pointer"
                        title="Add to playlist"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    )}
                    {canManageMusic && (
                      <button
                        type="button"
                        onClick={() => handleToggleFav(track)}
                        className="p-1.5 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                        title="Favourite"
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            track.favorite ? "fill-rose-500 text-rose-500" : ""
                          }`}
                        />
                      </button>
                    )}
                    <span className="hidden sm:inline-block text-[12.5px] text-slate-400 font-medium tabular-nums w-10 text-right">
                      {track.duration ? formatDuration(track.duration) : "—"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );

  return (
    <>
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onPause={(e) => {
          if (currentTrack) {
            saveProgress(
              currentTrack.path,
              e.currentTarget.currentTime,
              e.currentTarget.duration
            );
          }
        }}
        onEnded={() => {
          if (repeatMode === "one" && audioRef.current) {
            audioRef.current.currentTime = 0;
            audioRef.current.play().catch(() => {});
          } else {
            nextTrack(true);
          }
        }}
      />

      <input
        ref={uploadInputRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={handleUploadMusic}
      />

      <AppShell
        theme={APP_THEMES.music}
        mode="music"
        subtitle="Music Player"
        logo={<MusicLogo className="w-9 h-9" />}
        onBrandClick={() => navigateTo("home")}
        navItems={MUSIC_NAV}
        activeNav={currentView}
        onSelectNav={(id) => navigateTo(id)}
        secondaryLinks={[
          { label: "Cloud Drive", path: "/vault", icon: Folder, accentColor: APP_THEMES.cloud.accent },
        ]}
        storage={storage}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search songs, artists or albums..."
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        bottomReserveClass="pb-44 lg:pb-28"
        sidebarBottomPadClass="lg:pb-[76px]"
      >
            {loading ? (
              <div className="py-16 text-center text-slate-500 text-[14px]">
                Loading your music library...
              </div>
            ) : searchQuery.trim() ? (
              <div>
                <div className="mb-6">
                  <h1 className="text-[22px] font-bold text-slate-900">
                    Search results for &ldquo;{searchQuery.trim()}&rdquo;
                  </h1>
                  <p className="text-[14px] text-gray-500">
                    {searchResults.length} matching songs in PocketNode
                  </p>
                </div>
                {searchResults.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center text-slate-500 text-[14px]">
                    No songs, artists, or albums matched your search.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-5">
                    {searchResults.map(renderSongCard)}
                  </div>
                )}
              </div>
            ) : currentView === "home" ? (
              <>
                <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-7">
                  <div>
                    <h1 className="text-[26px] sm:text-[32px] font-bold tracking-tight text-gray-900">
                      {getGreeting()}
                    </h1>
                    <p className="text-[14px] sm:text-[14.5px] text-gray-500 mt-0.5">
                      Enjoy your music with PocketNode
                    </p>
                  </div>

                  <div className="flex items-center gap-3 self-start sm:self-auto flex-wrap">
                    {tracks.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          selectAndPlay(tracks[0], tracks);
                          showToast("Playing all songs", "info");
                        }}
                        className="inline-flex items-center gap-2.5 text-[14px] font-semibold text-[#0F172A] hover:text-[#7C3AED] transition-colors cursor-pointer group"
                      >
                        <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#0B0F19] via-[#6D28D9] to-[#7C3AED] group-hover:opacity-90 text-white flex items-center justify-center shadow-sm shadow-purple-500/20 transition-all">
                          <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                        </span>
                        <span>Play All</span>
                      </button>
                    ) : canManageMusic ? (
                      <button
                        type="button"
                        onClick={() => uploadInputRef.current?.click()}
                        className="inline-flex items-center gap-2.5 text-[14px] font-semibold text-[#0F172A] hover:text-[#7C3AED] transition-colors cursor-pointer group"
                      >
                        <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#0B0F19] via-[#6D28D9] to-[#7C3AED] group-hover:opacity-90 text-white flex items-center justify-center shadow-sm shadow-purple-500/20 transition-all">
                          <Upload className="w-3.5 h-3.5" />
                        </span>
                        <span>Upload Music</span>
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => {
                        if (!tracks.length) return;
                        setIsShuffle(true);
                        const rand = tracks[Math.floor(Math.random() * tracks.length)];
                        selectAndPlay(rand, tracks);
                        showToast("Shuffle play enabled", "info");
                      }}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-[14px] font-medium text-[#1E293B] hover:bg-slate-200/60 transition-colors cursor-pointer"
                    >
                      <Shuffle className="w-4 h-4 text-[#334155]" />
                      <span>Shuffle</span>
                    </button>

                    <div className="h-5 w-px bg-[#CBD5E1]" />

                    <button
                      type="button"
                      onClick={() => setQueueDrawerOpen((v) => !v)}
                      className="p-1.5 rounded-lg text-[#334155] hover:bg-slate-200/60 transition-colors cursor-pointer"
                      title="Play Queue"
                    >
                      <MoreHorizontal className="w-5 h-5" />
                    </button>
                  </div>
                </section>

                {/* Recently Played / Songs */}
                <section className="mb-8">
                  <div className="flex items-center justify-between mb-3.5">
                    <h2 className="text-[17px] font-bold text-[#0F172A]">
                      {recentTracks.length ? "Recently Played" : "Your Music"}
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigateTo(recentTracks.length ? "recent" : "songs")}
                      className="inline-flex items-center gap-1 text-[13px] font-medium text-[#7C3AED] hover:underline cursor-pointer"
                    >
                      <span>See all</span>
                    </button>
                  </div>

                  {(recentTracks.length ? recentTracks : tracks).length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center space-y-3">
                      <Music className="w-9 h-9 text-slate-300 mx-auto" />
                      <div className="text-[15px] font-semibold text-slate-800">
                        Your PocketNode Music library is empty
                      </div>
                      <p className="text-[13px] text-slate-500">
                        {canManageMusic
                          ? "Upload audio files here or place `.mp3` / `.m4a` / `.flac` files into your server media folder."
                          : "No audio tracks are available yet. Ask an administrator to add music."}
                      </p>
                      {canManageMusic && (
                        <button
                          type="button"
                          onClick={() => uploadInputRef.current?.click()}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-[13.5px] font-semibold cursor-pointer"
                        >
                          <Upload className="w-4 h-4" />
                          <span>Upload Audio</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
                      {(recentTracks.length ? recentTracks : tracks).slice(0, 5).map(renderSongCard)}
                    </div>
                  )}
                </section>

                {/* Your Playlists */}
                <section>
                  <div className="flex items-center justify-between mb-3.5">
                    <h2 className="text-[17px] font-bold text-[#0F172A]">Your Playlists</h2>
                    <button
                      type="button"
                      onClick={() => navigateTo("playlists")}
                      className="inline-flex items-center gap-1 text-[13px] font-medium text-[#7C3AED] hover:underline cursor-pointer"
                    >
                      <span>See all</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 sm:gap-5">
                    {canCreatePlaylist && (
                      <div onClick={() => setCreateModalOpen(true)} className="group cursor-pointer">
                        <div className="w-full aspect-[16/10] rounded-2xl bg-gradient-to-br from-[#0B0F19] via-[#6D28D9] to-[#7C3AED] group-hover:opacity-95 transition-all flex items-center justify-center shadow-sm shadow-purple-500/20 mb-2.5">
                          <Plus className="w-8 h-8 text-white transition-transform duration-200 group-hover:scale-110" />
                        </div>
                        <div className="text-[14px] font-semibold text-[#0F172A] group-hover:text-[#7C3AED] transition-colors">
                          Create Playlist
                        </div>
                      </div>
                    )}

                    {playlists.map((pl, idx) => (
                      <div
                        key={pl.id}
                        onClick={() => navigateTo("playlistDetail", pl.id)}
                        className="art-card group cursor-pointer"
                      >
                        <div className="relative w-full aspect-[16/10] rounded-2xl overflow-hidden bg-slate-200 shadow-xs mb-2.5">
                          <TrackArtwork track={pl.cover} fallbackKey={getPlaylistArt(pl, idx)} />
                          <div className="absolute inset-0 bg-black/15 opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-end p-2.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                playPlaylist(pl.id);
                              }}
                              className="w-8 h-8 rounded-full bg-[#7C3AED] text-white flex items-center justify-center shadow-md cursor-pointer"
                            >
                              <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                            </button>
                          </div>
                        </div>
                        <div className="text-[14px] font-semibold text-[#0F172A] group-hover:text-[#7C3AED] transition-colors truncate leading-snug">
                          {pl.name}
                        </div>
                        <div className="text-[12.5px] text-[#64748B] mt-0.5">
                          {pl.item_count || 0} songs
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            ) : currentView === "songs" ? (
              renderTrackList("All Songs", tracks)
            ) : currentView === "favourites" ? (
              renderTrackList(
                "Favourites",
                tracks.filter((t) => t.favorite)
              )
            ) : currentView === "recent" ? (
              renderTrackList("Recently Played", recentTracks.length ? recentTracks : tracks)
            ) : currentView === "albums" ? (
              <>
                <h1 className="text-[26px] sm:text-[32px] font-bold tracking-tight text-gray-900 mb-1">Albums</h1>
                <p className="text-[14px] text-gray-500 mb-6">
                  {albumsList.length} folders / albums in PocketNode
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-5">
                  {albumsList.map((al) => (
                    <div
                      key={al.album}
                      onClick={() => selectAndPlay(al.tracks[0], al.tracks)}
                      className="art-card group cursor-pointer"
                    >
                      <div className="w-full aspect-square rounded-2xl overflow-hidden shadow-xs mb-2.5">
                        <TrackArtwork track={al.tracks[0]} />
                      </div>
                      <div className="text-[14px] font-semibold text-slate-900 group-hover:text-[#7C3AED] truncate">
                        {al.album}
                      </div>
                      <div className="text-[12.5px] text-slate-500 truncate">
                        {al.tracks.length} track{al.tracks.length === 1 ? "" : "s"}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : currentView === "artists" ? (
              <>
                <h1 className="text-[26px] sm:text-[32px] font-bold tracking-tight text-gray-900 mb-1">Artists</h1>
                <p className="text-[14px] text-gray-500 mb-6">
                  {artistsList.length} artists in your music library
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-5">
                  {artistsList.map((ar) => (
                    <div
                      key={ar.name}
                      onClick={() => selectAndPlay(ar.tracks[0], ar.tracks)}
                      className="art-card group cursor-pointer text-center bg-white/80 backdrop-blur-md p-4 rounded-2xl border border-white/90 hover:border-[#7C3AED]/45 hover:bg-white transition-all shadow-xs"
                    >
                      <div className="w-24 h-24 mx-auto rounded-full overflow-hidden shadow-sm mb-3">
                        <TrackArtwork track={ar.tracks[0]} />
                      </div>
                      <div className="text-[14.5px] font-semibold text-slate-900 group-hover:text-[#7C3AED] truncate">
                        {ar.name}
                      </div>
                      <div className="text-[12px] text-slate-500 mt-0.5">
                        {ar.tracks.length} {ar.tracks.length === 1 ? "song" : "songs"}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : currentView === "playlists" ? (
              <>
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h1 className="text-[26px] sm:text-[32px] font-bold tracking-tight text-gray-900">Your Playlists</h1>
                    <p className="text-[14px] text-gray-500">
                      Server-synced collections in PocketNode
                    </p>
                  </div>
                  {canCreatePlaylist && (
                    <button
                      type="button"
                      onClick={() => setCreateModalOpen(true)}
                      className="px-4 py-2 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-[13.5px] font-semibold shadow-xs cursor-pointer"
                    >
                      + New Playlist
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-5">
                  {canCreatePlaylist && (
                    <div onClick={() => setCreateModalOpen(true)} className="group cursor-pointer">
                      <div className="w-full aspect-[16/10] rounded-2xl bg-gradient-to-br from-[#0B0F19] via-[#6D28D9] to-[#7C3AED] group-hover:opacity-95 transition-all flex items-center justify-center shadow-sm shadow-purple-500/20 mb-2.5">
                        <Plus className="w-8 h-8 text-white" />
                      </div>
                      <div className="text-[14px] font-semibold text-slate-900">Create Playlist</div>
                    </div>
                  )}
                  {playlists.map((pl, idx) => (
                    <div
                      key={pl.id}
                      onClick={() => navigateTo("playlistDetail", pl.id)}
                      className="art-card group cursor-pointer"
                    >
                      <div className="relative w-full aspect-[16/10] rounded-2xl overflow-hidden bg-slate-200 shadow-xs mb-2.5">
                        <TrackArtwork track={pl.cover} fallbackKey={getPlaylistArt(pl, idx)} />
                      </div>
                      <div className="text-[14px] font-semibold text-[#0F172A] group-hover:text-[#7C3AED] truncate">
                        {pl.name}
                      </div>
                      <div className="text-[12.5px] text-[#64748B] mt-0.5">
                        {pl.item_count || 0} songs
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : currentView === "playlistDetail" && selectedPlaylistDetail ? (
              <>
                <button
                  type="button"
                  onClick={() => navigateTo("playlists")}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-slate-900 mb-4 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Back to Playlists</span>
                </button>

                <div className="flex flex-col sm:flex-row sm:items-end gap-5 mb-7">
                  <div className="w-44 aspect-[16/10] rounded-2xl overflow-hidden shadow-md shrink-0">
                    <TrackArtwork
                      track={selectedPlaylistDetail.items[0]}
                      fallbackKey={getPlaylistArt(selectedPlaylistDetail, 0)}
                    />
                  </div>
                  <div>
                    <span className="text-[11.5px] font-semibold uppercase tracking-wider text-[#7C3AED]">
                      PocketNode Playlist
                    </span>
                    <h1 className="text-[28px] font-bold text-slate-900 leading-tight mt-0.5">
                      {selectedPlaylistDetail.name}
                    </h1>
                    <p className="text-[14px] text-gray-500 mt-1">
                      {selectedPlaylistDetail.items.length} audio tracks
                    </p>
                    <div className="mt-3 flex items-center gap-2.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedPlaylistDetail.items.length) {
                            selectAndPlay(
                              selectedPlaylistDetail.items[0],
                              selectedPlaylistDetail.items
                            );
                          }
                        }}
                        className="px-5 py-2 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-[13.5px] font-semibold inline-flex items-center gap-2 shadow-xs cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>Play Playlist</span>
                      </button>
                      {(isAdmin || selectedPlaylistDetail.created_by === user) && (
                        <button
                          type="button"
                          onClick={() => handleDeletePlaylist(selectedPlaylistDetail)}
                          className="px-4 py-2 rounded-full border border-red-200 text-red-600 hover:bg-red-50 text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Playlist</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {selectedPlaylistDetail.items.length === 0 ? (
                  renderTrackList("Playlist Tracks", [])
                ) : (
                  <div className="bg-white/80 backdrop-blur-md rounded-2xl border border-white/90 overflow-hidden shadow-xs">
                    <div className="divide-y divide-slate-100">
                      {selectedPlaylistDetail.items.map((track, idx) => {
                        const isCurrent = currentTrack?.path === track.path;
                        const canEditPlaylist = isAdmin || selectedPlaylistDetail.created_by === user;
                        return (
                          <div
                            key={track.path}
                            onClick={() => selectAndPlay(track, selectedPlaylistDetail.items)}
                            className={`flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 sm:py-3 hover:bg-white/70 cursor-pointer transition-colors ${
                              isCurrent ? "bg-[#EDE9FE]/55" : ""
                            }`}
                          >
                            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                              <span
                                className={`hidden sm:inline-block w-5 text-center text-[12.5px] font-medium shrink-0 ${
                                  isCurrent ? "text-[#7C3AED] font-bold" : "text-slate-400"
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
                                <TrackArtwork track={track} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div
                                  className={`text-[13.5px] sm:text-[14px] font-semibold truncate ${
                                    isCurrent ? "text-[#7C3AED]" : "text-slate-900"
                                  }`}
                                >
                                  {track.title}
                                </div>
                                <div className="text-[12px] sm:text-[12.5px] text-slate-500 truncate">
                                  {track.artist}
                                  {track.duration ? (
                                    <span className="sm:hidden text-slate-400"> · {formatDuration(track.duration)}</span>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                            <div
                              className="flex items-center gap-1 sm:gap-2 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <a
                                href={mediaUrl(track.path, { download: true })}
                                download={track.name}
                                className="p-1.5 text-slate-400 hover:text-[#7C3AED] transition-colors"
                                title="Download track"
                              >
                                <Download className="w-4 h-4" />
                              </a>
                              {canEditPlaylist && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRemoveTrackFromPlaylist(
                                      selectedPlaylistDetail.id,
                                      track.path
                                    )
                                  }
                                  className="p-1.5 text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                                  title="Remove from playlist"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              )}
                              <span className="hidden sm:inline-block text-[12.5px] text-slate-400 font-medium tabular-nums w-10 text-right">
                                {track.duration ? formatDuration(track.duration) : "—"}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="max-w-2xl space-y-4">
                <h1 className="text-[26px] sm:text-[32px] font-bold tracking-tight text-gray-900 mb-1">Music Settings</h1>
                <p className="text-[14px] text-gray-500 mb-4">
                  Manage your PocketNode Music playback and library storage
                </p>

                <div className="bg-white/80 backdrop-blur-md rounded-2xl border border-white/90 p-5 shadow-xs">
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <span className="text-[14.5px] font-semibold text-slate-900">
                      Server Storage Usage
                    </span>
                    <span className="text-[13px] font-semibold text-[#7C3AED] tabular-nums shrink-0">
                      {storage
                        ? `${formatStorageGb(storage.used_bytes)} / ${formatStorageGb(storage.total_bytes)}`
                        : "—"}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mb-2">
                    <div
                      className="h-full bg-[#7C3AED] rounded-full"
                      style={{ width: `${storagePct}%` }}
                    />
                  </div>
                  <p className="text-[12.5px] text-slate-500">
                    {tracks.length} audio tracks indexed on this server.
                  </p>
                </div>

                <div className="bg-white/80 backdrop-blur-md rounded-2xl border border-white/90 p-5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                  <div>
                    <div className="text-[14px] font-semibold text-slate-900">Cloud Drive</div>
                    <div className="text-[12.5px] text-slate-500">
                      Manage folders and upload any file type
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("/vault")}
                    className="px-4 py-2 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-[13px] font-semibold cursor-pointer shrink-0"
                  >
                    Open Drive
                  </button>
                </div>
              </div>
            )}
      </AppShell>

      {/* ==================== MOBILE BOTTOM NAV (< lg) ==================== */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/85 backdrop-blur-xl border-t border-white/90 shadow-[0_-4px_20px_-4px_rgba(11,15,25,0.08)] px-2 pb-[env(safe-area-inset-bottom,0px)]"
      >
        <div className="h-[60px] grid grid-cols-4 items-center max-w-md mx-auto">
          {[
            { id: "home", label: "Home", icon: Home },
            { id: "songs", label: "Songs", icon: Music },
            { id: "playlists", label: "Playlists", icon: ListMusic },
            { id: "favourites", label: "Favourites", icon: Heart },
          ].map((item) => {
            const Icon = item.icon;
            const active =
              currentView === item.id ||
              (currentView === "playlistDetail" && item.id === "playlists");
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`flex flex-col items-center justify-center py-1 px-1 rounded-xl transition-colors cursor-pointer ${
                  active ? "text-[#7C3AED]" : "text-gray-500 hover:text-gray-800"
                }`}
              >
                <div className={`px-3 py-1 rounded-full ${active ? "bg-[#EDE9FE]" : ""}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <span className={`text-[11px] mt-0.5 leading-none ${active ? "font-semibold" : "font-medium"}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* ==================== MOBILE FLOATING MINI-PLAYER (< lg) ==================== */}
      {currentTrack && (
        <div
          onClick={() => setFullscreenOpen(true)}
          className="lg:hidden fixed bottom-[calc(68px+env(safe-area-inset-bottom,0px))] left-2.5 right-2.5 z-30 h-[58px] bg-white/88 backdrop-blur-xl border border-white/90 rounded-2xl shadow-[0_10px_28px_-4px_rgba(11,15,25,0.16)] flex items-center justify-between px-2.5 overflow-hidden cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1 pr-1.5">
            <div className="w-10 h-10 rounded-xl overflow-hidden shrink-0 shadow-xs">
              <TrackArtwork track={currentTrack} eager />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-slate-900 truncate leading-tight">
                {currentTrack.title}
              </div>
              <div className="text-[11px] text-slate-500 truncate mt-0.5">
                {currentTrack.artist}
              </div>
            </div>
          </div>

          <div
            className="flex items-center gap-0.5 sm:gap-1 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <a
              href={mediaUrl(currentTrack.path, { download: true })}
              download={currentTrack.name}
              className="p-1.5 text-slate-500 hover:text-[#7C3AED] transition-colors"
              aria-label="Download"
              title="Download"
            >
              <Download className="w-4 h-4" />
            </a>
            {canManageMusic && (
              <button
                type="button"
                onClick={() => handleToggleFav(currentTrack)}
                className={`p-1.5 transition-colors ${
                  currentTrack.favorite ? "text-rose-500" : "text-slate-500"
                }`}
                aria-label="Favourite"
              >
                <Heart className={`w-4 h-4 ${currentTrack.favorite ? "fill-rose-500" : ""}`} />
              </button>
            )}
            <button
              type="button"
              onClick={togglePlay}
              className="w-8 h-8 rounded-full bg-[#7C3AED] text-white flex items-center justify-center shadow-xs mx-0.5"
              aria-label="Play or Pause"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-white" />
              ) : (
                <Play className="w-4 h-4 fill-white ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => nextTrack(false)}
              className="p-1.5 text-slate-700"
              aria-label="Next"
            >
              <SkipForward className="w-4 h-4 fill-current" />
            </button>
          </div>

          <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-slate-100 pointer-events-none">
            <div
              className="h-full bg-[#7C3AED] transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* ==================== DESKTOP NOW-PLAYING BAR (>= lg) ==================== */}
      <footer className="hidden lg:block fixed bottom-0 left-0 right-0 z-40 h-[76px] bg-white/80 backdrop-blur-xl border-t border-white/90 shadow-[0_-8px_30px_rgba(11,15,25,0.06)] select-none">
        <div
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            setHoverSeek({
              visible: true,
              pct: ratio * 100,
              time: ratio * activeDuration,
            });
          }}
          onMouseLeave={() => setHoverSeek((s) => ({ ...s, visible: false }))}
          onClick={handleSeekClick}
          className="group relative w-full h-[3px] hover:h-[5px] bg-[#E2E8F0]/80 cursor-pointer transition-all duration-150"
        >
          <div
            className="h-full bg-[#7C3AED] relative transition-[width] duration-75"
            style={{ width: `${progressPct}%` }}
          >
            <div className="w-3 h-3 rounded-full bg-[#7C3AED] ring-2 ring-white shadow-sm absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
          {hoverSeek.visible && (
            <div
              style={{ left: `${hoverSeek.pct}%` }}
              className="pointer-events-none absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10.5px] font-medium tabular-nums shadow-sm"
            >
              {formatDuration(hoverSeek.time)}
            </div>
          )}
        </div>

        <div className="h-[72px] px-5 lg:px-7 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          {/* Zone 1 */}
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              onClick={() => currentTrack && setFullscreenOpen(true)}
              className="w-12 h-12 rounded-xl overflow-hidden shrink-0 shadow-xs cursor-pointer hover:opacity-95 transition-opacity bg-slate-100"
            >
              <TrackArtwork track={currentTrack} eager />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  onClick={() => currentTrack && setFullscreenOpen(true)}
                  className="text-[14px] font-semibold text-[#0F172A] truncate hover:underline cursor-pointer"
                >
                  {currentTrack ? currentTrack.title : "No track selected"}
                </span>
                {currentTrack && (
                  <a
                    href={mediaUrl(currentTrack.path, { download: true })}
                    download={currentTrack.name}
                    className="text-slate-400 hover:text-[#7C3AED] transition-colors p-0.5 shrink-0"
                    title="Download track"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                )}
                {currentTrack && canManageMusic && (
                  <button
                    type="button"
                    onClick={() => handleToggleFav(currentTrack)}
                    className={`transition-colors p-0.5 shrink-0 cursor-pointer ${
                      currentTrack.favorite
                        ? "text-rose-500"
                        : "text-slate-400 hover:text-rose-500"
                    }`}
                    title="Favourite"
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${
                        currentTrack.favorite ? "fill-rose-500" : ""
                      }`}
                    />
                  </button>
                )}
              </div>
              <div className="text-[12.5px] text-[#64748B] truncate mt-0.5">
                {currentTrack ? currentTrack.artist : "Upload audio to begin"}
              </div>
            </div>
          </div>

          {/* Zone 2 */}
          <div className="flex items-center gap-4 lg:gap-5">
            <span className="hidden lg:inline-block w-9 text-right text-[11.5px] font-medium text-slate-400 tabular-nums">
              {formatDuration(currentTime)}
            </span>

            <div className="flex items-center gap-3.5 lg:gap-4">
              <button
                type="button"
                onClick={() => {
                  setIsShuffle((v) => {
                    const next = !v;
                    showToast(next ? "Shuffle On" : "Shuffle Off", "info");
                    return next;
                  });
                }}
                className={`p-1.5 rounded-lg transition-colors relative cursor-pointer ${
                  isShuffle ? "text-[#7C3AED]" : "text-slate-500 hover:text-slate-900"
                }`}
                title="Shuffle"
              >
                <Shuffle className="w-[17px] h-[17px]" />
                {isShuffle && (
                  <span className="w-1 h-1 rounded-full bg-[#7C3AED] absolute bottom-0.5 left-1/2 -translate-x-1/2" />
                )}
              </button>

              <button
                type="button"
                onClick={prevTrack}
                className="p-1.5 rounded-lg text-slate-800 hover:text-[#7C3AED] active:scale-95 transition-all cursor-pointer"
                title="Previous"
              >
                <SkipBack className="w-[18px] h-[18px] fill-current" />
              </button>

              <button
                type="button"
                onClick={togglePlay}
                className="w-[42px] h-[42px] rounded-full bg-gradient-to-br from-[#0B0F19] via-[#6D28D9] to-[#7C3AED] hover:opacity-95 active:scale-95 text-white flex items-center justify-center shadow-md shadow-purple-500/25 transition-all cursor-pointer"
                title="Play / Pause"
              >
                {isPlaying ? (
                  <Pause className="w-5 h-5 fill-white" />
                ) : (
                  <Play className="w-5 h-5 fill-white ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => nextTrack(false)}
                className="p-1.5 rounded-lg text-slate-800 hover:text-[#7C3AED] active:scale-95 transition-all cursor-pointer"
                title="Next"
              >
                <SkipForward className="w-[18px] h-[18px] fill-current" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const order = ["off", "all", "one"];
                  const next = order[(order.indexOf(repeatMode) + 1) % order.length];
                  setRepeatMode(next);
                  showToast(
                    next === "off" ? "Repeat Off" : next === "all" ? "Repeat All" : "Repeat One",
                    "info"
                  );
                }}
                className={`p-1.5 rounded-lg transition-colors relative cursor-pointer ${
                  repeatMode !== "off"
                    ? "text-[#7C3AED]"
                    : "text-slate-500 hover:text-slate-900"
                }`}
                title="Repeat"
              >
                {repeatMode === "one" ? (
                  <Repeat1 className="w-[17px] h-[17px]" />
                ) : (
                  <Repeat className="w-[17px] h-[17px]" />
                )}
                {repeatMode !== "off" && (
                  <span className="w-1 h-1 rounded-full bg-[#7C3AED] absolute bottom-0.5 left-1/2 -translate-x-1/2" />
                )}
              </button>
            </div>

            <span className="hidden lg:inline-block w-9 text-left text-[11.5px] font-medium text-slate-400 tabular-nums">
              {formatDuration(activeDuration)}
            </span>
          </div>

          {/* Zone 3 */}
          <div className="flex items-center justify-end gap-2.5 lg:gap-3">
            <button
              type="button"
              onClick={() => {
                if (isMuted || volume === 0) {
                  setIsMuted(false);
                  setVolume(prevVolume || 75);
                } else {
                  setPrevVolume(volume);
                  setIsMuted(true);
                }
              }}
              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
              title="Mute"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-[18px] h-[18px]" />
              ) : (
                <Volume2 className="w-[18px] h-[18px]" />
              )}
            </button>

            <input
              type="range"
              min="0"
              max="100"
              value={isMuted ? 0 : volume}
              onChange={(e) => {
                const v = Number(e.target.value);
                setVolume(v);
                setIsMuted(v === 0);
              }}
              className="cloud-slider w-[84px] lg:w-[96px]"
              style={{
                background: `linear-gradient(to right, #7C3AED ${
                  isMuted ? 0 : volume
                }%, #E2E8F0 ${isMuted ? 0 : volume}%)`,
                borderRadius: "9999px",
                height: "4px",
              }}
              title="Volume"
            />

            <button
              type="button"
              onClick={() => setQueueDrawerOpen((v) => !v)}
              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              title="Up Next Queue"
            >
              <ListMusic className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => currentTrack && setFullscreenOpen(true)}
              className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
              title="Expand Now Playing"
            >
              <Maximize2 className="w-[17px] h-[17px]" />
            </button>
          </div>
        </div>
      </footer>

      {/* ==================== QUEUE DRAWER ==================== */}
      <div
        className={`fixed top-0 right-0 bottom-0 lg:bottom-[76px] w-full sm:w-80 bg-white/95 backdrop-blur-xl border-l border-gray-200 shadow-2xl z-50 transform transition-transform duration-300 flex flex-col ${
          queueDrawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-[15px] font-bold text-slate-900">Play Queue</h3>
            <p className="text-[11.5px] text-slate-500">PocketNode Stream</p>
          </div>
          <button
            type="button"
            onClick={() => setQueueDrawerOpen(false)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {queueTracks.map((t) => {
            const active = currentTrack?.path === t.path;
            return (
              <div
                key={t.path}
                onClick={() => selectAndPlay(t)}
                className={`flex items-center gap-3 p-2 rounded-xl cursor-pointer transition-colors ${
                  active ? "bg-[#EDE9FE]" : "hover:bg-slate-100"
                }`}
              >
                <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
                  <TrackArtwork track={t} />
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    className={`text-[13px] font-semibold truncate ${
                      active ? "text-[#7C3AED]" : "text-slate-900"
                    }`}
                  >
                    {t.title}
                  </div>
                  <div className="text-[11.5px] text-slate-500 truncate">{t.artist}</div>
                </div>
                <span className="text-[11.5px] text-slate-400 tabular-nums">
                  {t.duration ? formatDuration(t.duration) : "—"}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* ==================== FULLSCREEN PLAYER ==================== */}
      {fullscreenOpen && currentTrack && (
        <div
          style={{ background: APP_THEMES.music.pageBg }}
          className="fixed inset-0 z-50 backdrop-blur-2xl overflow-y-auto flex flex-col justify-between p-4 sm:p-10 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]"
        >
          <div className="flex items-center justify-between max-w-2xl mx-auto w-full shrink-0">
            <button
              type="button"
              onClick={() => setFullscreenOpen(false)}
              className="p-2 rounded-full bg-white/75 hover:bg-white text-slate-700 transition-colors cursor-pointer"
              aria-label="Minimize"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
            <div className="text-center">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                Now Playing
              </span>
              <div className="text-[13px] font-semibold text-slate-700">PocketNode Music</div>
            </div>
            <button
              type="button"
              onClick={() => {
                setFullscreenOpen(false);
                setQueueDrawerOpen(true);
              }}
              className="p-2 rounded-full bg-white/75 hover:bg-white text-slate-700 transition-colors cursor-pointer"
              aria-label="Open Queue"
            >
              <ListMusic className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-[1.8] sm:flex-1 min-h-4 shrink-0" />

          <div className="max-w-sm mx-auto w-full flex flex-col items-center py-2 sm:py-4 shrink-0">
            <div className="w-56 h-56 sm:w-72 sm:h-72 rounded-3xl overflow-hidden shadow-[0_24px_48px_-12px_rgba(15,23,42,0.22)] mb-5 sm:mb-8">
              <TrackArtwork track={currentTrack} size={1280} eager />
            </div>

            <div className="w-full flex items-center justify-between mb-4 sm:mb-5">
              <div className="min-w-0 pr-3">
                <h2 className="text-[20px] sm:text-[22px] font-bold text-slate-900 truncate">
                  {currentTrack.title}
                </h2>
                <p className="text-[14px] sm:text-[15px] text-slate-500 truncate">{currentTrack.artist}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={mediaUrl(currentTrack.path, { download: true })}
                  download={currentTrack.name}
                  className="p-2.5 rounded-full bg-white/80 hover:bg-purple-50 text-slate-600 hover:text-[#7C3AED] transition-colors"
                  title="Download track"
                >
                  <Download className="w-5 h-5" />
                </a>
                {canManageMusic && (
                  <button
                    type="button"
                    onClick={() => handleToggleFav(currentTrack)}
                    className={`p-2.5 rounded-full bg-white/80 hover:bg-rose-50 transition-colors cursor-pointer ${
                      currentTrack.favorite ? "text-rose-500" : "text-slate-500 hover:text-rose-500"
                    }`}
                  >
                    <Heart className={`w-5 h-5 ${currentTrack.favorite ? "fill-rose-500" : ""}`} />
                  </button>
                )}
              </div>
            </div>

            <div className="w-full mb-5 sm:mb-6">
              <div
                onClick={handleSeekClick}
                className="w-full h-1.5 bg-slate-200 rounded-full cursor-pointer overflow-hidden mb-2"
              >
                <div
                  className="h-full bg-[#7C3AED] rounded-full"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[12px] font-medium text-slate-400 tabular-nums">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(activeDuration)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between w-full px-2">
              <button
                type="button"
                onClick={() => setIsShuffle((v) => !v)}
                className={`p-2 cursor-pointer ${
                  isShuffle ? "text-[#7C3AED]" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <Shuffle className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={prevTrack}
                className="p-2 text-slate-900 hover:text-[#7C3AED] cursor-pointer"
              >
                <SkipBack className="w-7 h-7 fill-current" />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                className="w-16 h-16 rounded-full bg-gradient-to-br from-[#0B0F19] via-[#6D28D9] to-[#7C3AED] hover:opacity-95 text-white flex items-center justify-center shadow-lg shadow-purple-500/30 active:scale-95 transition-all cursor-pointer"
              >
                {isPlaying ? (
                  <Pause className="w-7 h-7 fill-white" />
                ) : (
                  <Play className="w-7 h-7 fill-white ml-0.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => nextTrack(false)}
                className="p-2 text-slate-900 hover:text-[#7C3AED] cursor-pointer"
              >
                <SkipForward className="w-7 h-7 fill-current" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const order = ["off", "all", "one"];
                  setRepeatMode(order[(order.indexOf(repeatMode) + 1) % order.length]);
                }}
                className={`p-2 cursor-pointer ${
                  repeatMode !== "off" ? "text-[#7C3AED]" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {repeatMode === "one" ? (
                  <Repeat1 className="w-5 h-5" />
                ) : (
                  <Repeat className="w-5 h-5" />
                )}
              </button>
            </div>
          </div>

          <div className="flex-[0.45] sm:flex-1 min-h-2 shrink-0" />
        </div>
      )}

      {/* ==================== CREATE PLAYLIST MODAL ==================== */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePlaylist}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100"
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[18px] font-bold text-slate-900">New Playlist</h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[12.5px] font-semibold text-slate-700 mb-1.5">
                  Playlist Name
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="e.g., Late Night Drive"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/20 focus:outline-none text-[14px]"
                />
              </div>

              <div>
                <label className="block text-[12.5px] font-semibold text-slate-700 mb-1.5">
                  Cover Theme
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {PLAYLIST_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTheme(t.id)}
                      className={`h-10 rounded-lg bg-gradient-to-br ${t.classes} cursor-pointer ${
                        selectedTheme === t.id ? "ring-2 ring-[#7C3AED]" : ""
                      }`}
                      title={t.label}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-[13.5px] font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-[13.5px] font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white shadow-xs cursor-pointer"
                >
                  Create
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== ADD TO PLAYLIST MODAL ==================== */}
      {addToPlaylistTrack && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[16px] font-bold text-slate-900 truncate pr-2">
                Add to Playlist
              </h3>
              <button
                type="button"
                onClick={() => setAddToPlaylistTrack(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-[12.5px] text-slate-500 truncate mb-4">
              {addToPlaylistTrack.title}
            </p>
            {playlists.filter((pl) => isAdmin || pl.created_by === user).length === 0 ? (
              <div className="text-center py-4 space-y-3">
                <p className="text-[13px] text-slate-500">No editable playlists yet.</p>
                <button
                  type="button"
                  onClick={() => {
                    setAddToPlaylistTrack(null);
                    setCreateModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#7C3AED] text-white text-[13px] font-semibold cursor-pointer"
                >
                  Create Playlist
                </button>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {playlists
                  .filter((pl) => isAdmin || pl.created_by === user)
                  .map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => handleAddTrackToPlaylist(pl.id, addToPlaylistTrack.path)}
                      className="w-full text-left px-3.5 py-2.5 rounded-xl hover:bg-[#EDE9FE] text-[13.5px] font-medium text-slate-800 flex items-center justify-between cursor-pointer"
                    >
                      <span className="truncate">{pl.name}</span>
                      <span className="text-[12px] text-slate-400">{pl.item_count || 0}</span>
                    </button>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
