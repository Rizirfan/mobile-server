import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ChevronDown,
  ChevronLeft,
  Clock,
  Disc,
  Download,
  Folder,
  Heart,
  Home,
  ListMusic,
  Maximize2,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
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
import { ConfirmDialog, useExiting } from "@/components/ui";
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
  { id: "chillVibes", label: "Sunset", colorClass: "bg-amber-400" },
  { id: "focus", label: "Ocean", colorClass: "bg-sky-600" },
  { id: "workout", label: "Midnight", colorClass: "bg-slate-900" },
  { id: "myFavourites", label: "Lavender", colorClass: "bg-purple-300" },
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
  // True when the queue was opened from the fullscreen player: closing
  // the queue then returns to the player instead of the library page.
  const [queueReturnToPlayer, setQueueReturnToPlayer] = useState(false);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [selectedTheme, setSelectedTheme] = useState("chillVibes");
  const [hoverSeek, setHoverSeek] = useState({ visible: false, pct: 0, time: 0 });
  const [addToPlaylistTrack, setAddToPlaylistTrack] = useState(null);
  const [deletePlaylistTarget, setDeletePlaylistTarget] = useState(null);
  const [deletePlaylistBusy, setDeletePlaylistBusy] = useState(false);
  const [lastAddTrack, setLastAddTrack] = useState(null);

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

  // Enter/exit animations for overlay layers (fullscreen, modals).
  // NOTE: must stay below currentTrack — referencing it above caused
  // a TDZ ReferenceError that prevented the page from opening.
  const fullscreenAnim = useExiting(fullscreenOpen && Boolean(currentTrack));
  const createModalAnim = useExiting(createModalOpen);
  useEffect(() => {
    if (addToPlaylistTrack) setLastAddTrack(addToPlaylistTrack);
  }, [addToPlaylistTrack]);
  const addTrackShown = addToPlaylistTrack || lastAddTrack;
  const addToPlaylistAnim = useExiting(Boolean(addToPlaylistTrack));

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
    // Drop the previous playlist's detail so opening another playlist
    // shows its loading state instead of stale tracks (or Settings).
    if (view === "playlistDetail") setSelectedPlaylistDetail(null);
    setSearchQuery("");
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const closeQueueDrawer = () => {
    setQueueDrawerOpen(false);
    if (queueReturnToPlayer) {
      setQueueReturnToPlayer(false);
      setFullscreenOpen(true);
    }
  };

  const saveProgress = useCallback(
    (path, pos, dur) => {
      if (!canManageMusic || !path || !Number.isFinite(pos)) return;
      apiFetch("/api/media/progress", {
        method: "POST",
        body: JSON.stringify({ path, position: pos, duration: dur || 0 }),
      }).catch(() => {});
    },
    [canManageMusic]
  );

  // Start playback synchronously inside the tap/click handler.
  // Calling play() only from useEffect loses the user activation
  // on mobile browsers, so selecting a track while paused silently
  // failed to play there.
  const playTrackNow = useCallback((track) => {
    const audio = audioRef.current;
    if (!audio || !track) return;
    if (audio.getAttribute("data-path") !== track.path) {
      audio.src = mediaUrl(track.path);
      audio.setAttribute("data-path", track.path);
    }
    audio.play().catch(() => {
      setIsPlaying(false);
    });
  }, []);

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
      playTrackNow(track);

      setRecentTracks((prev) => {
        const filtered = prev.filter((t) => t.path !== track.path);
        return [track, ...filtered].slice(0, 20);
      });
    },
    [queuePaths.length, tracks, playTrackNow]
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
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      playTrackNow(currentTrack);
    }
  }, [currentTrack, isPlaying, playTrackNow]);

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

  // Keep the latest playback position reachable from the unmount cleanup.
  const latestPlaybackRef = useRef({ track: null, time: 0, duration: 0, saveProgress: null });
  useEffect(() => {
    latestPlaybackRef.current = {
      track: currentTrack,
      time: currentTime,
      duration: duration || currentTrack?.duration || 0,
      saveProgress,
    };
  });

  // Stop the song when the user leaves the Music page (e.g. switches to
  // Drive). A detached <audio> element can keep sounding after React
  // removes it from the DOM, so pause explicitly and unload the src
  // instead of relying on unmount — saving the position first.
  useEffect(() => {
    return () => {
      const audio = audioRef.current;
      if (!audio) return;
      const { track, time, duration: dur, saveProgress: save } = latestPlaybackRef.current;
      if (track && save) save(track.path, time, dur);
      try {
        audio.pause();
        audio.removeAttribute("src");
        audio.removeAttribute("data-path");
        audio.load();
      } catch {
        // element already gone — nothing left to stop
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      // A focused button already activates on Space — toggling too would cancel it out.
      if (e.code === "Space" && document.activeElement?.tagName === "BUTTON") return;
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

  const handleDeletePlaylist = async () => {
    const album = deletePlaylistTarget;
    if (!album) return;
    setDeletePlaylistBusy(true);
    try {
      await apiJson(`/api/photos/albums/${album.id}/delete`, {
        method: "POST",
        body: "{}",
      });
      showToast(`Deleted playlist "${album.name}"`, "info");
      setDeletePlaylistTarget(null);
      await loadLibrary();
      navigateTo("playlists");
    } catch (err) {
      showToast(err.message || "Could not delete playlist", "error");
    } finally {
      setDeletePlaylistBusy(false);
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
        className="art-card group min-w-0 cursor-pointer space-y-2 text-left"
      >
        <div className="relative w-full aspect-square rounded-[14px] overflow-hidden bg-[#F5F5F5] shadow-[0_4px_16px_rgba(15,23,42,0.08)]">
          <TrackArtwork track={track} />
          <div
            className={`absolute inset-0 bg-black/20 ${
              isCurrent ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            } transition-opacity flex items-end justify-between p-2 gap-2`}
          >
            <a
              href={mediaUrl(track.path, { download: true })}
              download={track.name}
              onClick={(e) => e.stopPropagation()}
              title="Download"
              aria-label={`Download ${track.title}`}
              className="w-10 h-10 rounded-full bg-white/95 hover:bg-white text-[#1d1d1f] flex items-center justify-center shadow-sm transition-all active:scale-95"
            >
              <Download className="w-4 h-4" />
            </a>
            <div className="w-10 h-10 rounded-full bg-white/95 text-[#1d1d1f] flex items-center justify-center shadow-md">
              {playingNow ? (
                <div className="flex items-end gap-1 h-4">
                  <span className="w-1 bg-[#1d1d1f] rounded-full eq-bar-1" />
                  <span className="w-1 bg-[#1d1d1f] rounded-full eq-bar-2" />
                  <span className="w-1 bg-[#1d1d1f] rounded-full eq-bar-3" />
                </div>
              ) : (
                <Play className="w-4 h-4 fill-[#1d1d1f] translate-x-[1px]" />
              )}
            </div>
          </div>
        </div>
        <div className="space-y-1">
          <div
            className={`text-[14px] font-semibold truncate leading-snug ${
              isCurrent ? "text-[#0F6CBD]" : "text-[#242424]"
            }`}
          >
            {track.title}
          </div>
          <div className="text-[12px] text-[#616161] truncate">{track.artist}</div>
        </div>
      </div>
    );
  };

  const renderTrackList = (title, list) => (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-black/[0.06] pb-6">
        <div className="min-w-0 space-y-2 text-left max-w-[68ch]">
          <h1 className="text-[clamp(1.5rem,2.5vw,2rem)] font-semibold tracking-[-0.02em] text-[#242424] truncate">
            {title}
          </h1>
          <p className="text-[14px] text-[#616161]">{list.length} tracks in PocketNode</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {canManageMusic && (
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="btn-music-secondary"
            >
              <Upload className="w-4 h-4 text-[#616161]" />
              <span>Upload</span>
            </button>
          )}
          {list.length > 0 && (
            <button
              type="button"
              onClick={() => selectAndPlay(list[0], list)}
              className="btn-primary-music"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Play All</span>
            </button>
          )}
        </div>
      </div>

      {list.length === 0 ? (
        <div className="py-12 text-left space-y-4 max-w-[68ch]">
          <Music className="w-8 h-8 text-[#616161]" />
          <div className="space-y-2">
            <p className="text-[#242424] text-[15px] font-medium">No tracks found in {title}.</p>
            <p className="text-[#616161] text-[14px]">
              Upload `.mp3`, `.m4a`, `.flac`, `.wav`, or `.ogg` audio files to stream them here.
            </p>
          </div>
        </div>
      ) : (
        <div className="divide-y divide-black/[0.05]">
          {list.map((track, idx) => {
            const isCurrent = currentTrack?.path === track.path;
            return (
              <div
                key={track.path}
                onClick={() => selectAndPlay(track, list)}
                className={`flex items-center justify-between gap-2 px-4 py-2 rounded-xl hover:bg-black/[0.04] cursor-pointer transition-colors min-h-11 ${
                  isCurrent ? "bg-black/[0.05]" : ""
                }`}
              >
                <div className="flex items-center gap-4 min-w-0 flex-1 text-left">
                  <span
                    className={`hidden sm:inline-block w-6 text-left font-mono text-[12px] font-medium shrink-0 ${
                      isCurrent ? "text-[#0F6CBD] font-bold" : "text-[#616161]"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 shadow-xs">
                    <TrackArtwork track={track} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div
                      className={`text-[14px] font-semibold truncate ${
                        isCurrent ? "text-[#0F6CBD]" : "text-[#242424]"
                      }`}
                    >
                      {track.title}
                    </div>
                    <div className="text-[12px] text-[#616161] truncate">
                      <span>{track.artist}</span>
                      {track.album ? <span className="hidden sm:inline">, {track.album}</span> : null}
                      {track.duration ? (
                        <span className="sm:hidden text-[#616161] font-mono"> ({formatDuration(track.duration)})</span>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div
                  className="flex items-center gap-2 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <a
                    href={mediaUrl(track.path, { download: true })}
                    download={track.name}
                    className="w-10 h-10 rounded-full text-[#86868b] hover:text-[#1d1d1f] hover:bg-black/[0.06] flex items-center justify-center transition-colors"
                    title="Download track"
                    aria-label={`Download ${track.title}`}
                  >
                    <Download className="w-4 h-4" />
                  </a>
                  {canCreatePlaylist && (
                    <button
                      type="button"
                      onClick={() => setAddToPlaylistTrack(track)}
                      className="w-10 h-10 rounded-full text-[#86868b] hover:text-[#1d1d1f] hover:bg-black/[0.06] flex items-center justify-center transition-colors cursor-pointer"
                      title="Add to playlist"
                      aria-label={`Add ${track.title} to playlist`}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                  {canManageMusic && (
                    <button
                      type="button"
                      onClick={() => handleToggleFav(track)}
                      className="w-10 h-10 rounded-full text-[#86868b] hover:text-rose-500 hover:bg-black/[0.06] flex items-center justify-center transition-colors cursor-pointer"
                      title="Favourite"
                      aria-label={`Favourite ${track.title}`}
                    >
                      <Heart
                        className={`w-4 h-4 ${
                          track.favorite ? "fill-rose-500 text-rose-500" : ""
                        }`}
                      />
                    </button>
                  )}
                  <span className="hidden sm:inline-block text-[12px] text-[#616161] font-mono tabular-nums w-12 text-right">
                    {track.duration ? formatDuration(track.duration) : "-"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  const mainLibraryView = loading ? (
    <div className="py-12 text-left text-slate-500 text-[14px]">Loading your music library...</div>
  ) : searchQuery.trim() ? (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigateTo(currentView)}
        aria-label="Back to previous page"
        className="min-h-10 px-4 rounded-full bg-black/[0.05] hover:bg-black/[0.1] inline-flex items-center gap-1.5 text-[14px] font-medium text-[#1d1d1f] cursor-pointer transition-colors"
      >
        <ChevronLeft className="w-4 h-4" />
        <span>Back</span>
      </button>
      <div className="space-y-2 text-left max-w-[68ch]">
        <h1 className="text-[22px] font-bold text-[#201F1E]">
          Search results for &ldquo;{searchQuery.trim()}&rdquo;
        </h1>
        <p className="text-[14px] text-slate-500">
          {searchResults.length} matching songs in PocketNode
        </p>
      </div>
      {searchResults.length === 0 ? (
        <div className="py-8 text-left text-slate-500 text-[14px]">
          No songs, artists, or albums matched your search.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {searchResults.map(renderSongCard)}
        </div>
      )}
    </div>
  ) : currentView === "home" ? (
    <div className="space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E0E0E0] pb-6">
        <div className="space-y-2 text-left max-w-[68ch]">
          <h1 className="text-[clamp(1.5rem,2.5vw,2rem)] font-bold tracking-tight text-[#201F1E]">
            {getGreeting()}
          </h1>
          <p className="text-[14px] text-slate-500">Enjoy your music with PocketNode</p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {tracks.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                selectAndPlay(tracks[0], tracks);
                showToast("Playing all songs", "info");
              }}
              className="btn-primary-music"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Play All</span>
            </button>
          ) : canManageMusic ? (
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              className="btn-primary-music"
            >
              <Upload className="w-4 h-4" />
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
            className="btn-music-secondary"
          >
            <Shuffle className="w-4 h-4 text-[#616161]" />
            <span>Shuffle</span>
          </button>

          <button
            type="button"
            onClick={() => {
                setQueueReturnToPlayer(false);
                setQueueDrawerOpen((v) => !v);
              }}
            className="btn-music-secondary"
            title="Play Queue"
          >
            <ListMusic className="w-4 h-4 text-[#616161]" />
            <span className="hidden sm:inline">Queue</span>
          </button>
        </div>
      </section>

      {/* Recently Played / Songs */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[18px] font-semibold tracking-tight text-[#242424]">
            {recentTracks.length ? "Recently Played" : "Your Music"}
          </h2>
          <button
            type="button"
            onClick={() => navigateTo(recentTracks.length ? "recent" : "songs")}
            className="min-h-10 px-4 rounded-full text-[14px] font-semibold text-[#0F6CBD] hover:bg-black/[0.05] cursor-pointer transition-colors"
          >
            See all
          </button>
        </div>

        {(recentTracks.length ? recentTracks : tracks).length === 0 ? (
          <div className="bg-[#F5F5F5] rounded-md p-6 text-left space-y-4 max-w-[68ch]">
            <Music className="w-8 h-8 text-[#616161]" />
            <div className="space-y-2">
              <div className="text-[15px] font-semibold text-[#242424]">
                Your PocketNode Music library is empty
              </div>
              <p className="text-[14px] text-[#616161]">
                {canManageMusic
                  ? "Upload audio files here or place `.mp3`, `.m4a`, or `.flac` files into your server media folder."
                  : "No audio tracks are available yet. Ask an administrator to add music."}
              </p>
            </div>
            {canManageMusic && (
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="h-11 inline-flex items-center gap-2 px-5 rounded-full bg-[#1d1d1f] hover:bg-[#333336] text-white text-[14px] font-semibold cursor-pointer transition-all active:scale-[0.98]"
              >
                <Upload className="w-4 h-4" />
                <span>Upload Audio</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {(recentTracks.length ? recentTracks : tracks).slice(0, 5).map(renderSongCard)}
          </div>
        )}
      </section>

      {/* Your Playlists */}
      <section className="space-y-4 pt-2 border-t border-black/[0.06]">
        <div className="flex items-center justify-between gap-2 pt-2">
          <h2 className="text-[18px] font-semibold tracking-tight text-[#242424]">Your Playlists</h2>
          <button
            type="button"
            onClick={() => navigateTo("playlists")}
            className="min-h-10 px-4 rounded-full text-[14px] font-semibold text-[#0F6CBD] hover:bg-black/[0.05] cursor-pointer transition-colors"
          >
            See all
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {canCreatePlaylist && (
            <button
              type="button"
              onClick={() => setCreateModalOpen(true)}
              className="group min-w-0 cursor-pointer text-left space-y-2"
            >
              <div className="w-full aspect-[16/10] rounded-[14px] bg-black/[0.05] group-hover:bg-black/[0.09] transition-colors flex items-center justify-center">
                <Plus className="w-8 h-8 text-[#86868b]" />
              </div>
              <div className="space-y-1">
                <div className="text-[14px] font-semibold text-[#242424] group-hover:text-[#0F6CBD] transition-colors truncate leading-snug">
                  Create Playlist
                </div>
                <div className="text-[12px] text-[#616161]">New playlist</div>
              </div>
            </button>
          )}

          {playlists.map((pl, idx) => (
            <div
              key={pl.id}
              onClick={() => navigateTo("playlistDetail", pl.id)}
              className="art-card group min-w-0 cursor-pointer space-y-2 text-left"
            >
              <div className="relative w-full aspect-[16/10] rounded-[14px] overflow-hidden bg-[#F5F5F5] shadow-[0_4px_16px_rgba(15,23,42,0.08)]">
                <TrackArtwork track={pl.cover} fallbackKey={getPlaylistArt(pl, idx)} />
                <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-end p-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      playPlaylist(pl.id);
                    }}
                    className="w-10 h-10 rounded-full bg-white/95 text-[#1d1d1f] flex items-center justify-center shadow-md cursor-pointer transition-all active:scale-95"
                    aria-label={`Play ${pl.name}`}
                  >
                    <Play className="w-4 h-4 fill-[#1d1d1f] translate-x-[1px]" />
                  </button>
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-[14px] font-semibold text-[#242424] group-hover:text-[#0F6CBD] transition-colors truncate leading-snug">
                  {pl.name}
                </div>
                <div className="text-[12px] text-[#616161]">
                  {pl.item_count || 0} songs
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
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
    <div className="space-y-6">
      <div className="space-y-2 text-left border-b border-black/[0.06] pb-6 max-w-[68ch]">
        <h1 className="text-[clamp(1.5rem,2.5vw,2rem)] font-semibold tracking-[-0.02em] text-[#242424]">Albums</h1>
        <p className="text-[14px] text-[#616161]">
          {albumsList.length} folders / albums in PocketNode
        </p>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {albumsList.map((al) => (
          <div
            key={al.album}
            onClick={() => selectAndPlay(al.tracks[0], al.tracks)}
            className="art-card group min-w-0 cursor-pointer space-y-2 text-left"
          >
            <div className="w-full aspect-square rounded-[14px] overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.08)] bg-[#F5F5F5]">
              <TrackArtwork track={al.tracks[0]} />
            </div>
            <div className="space-y-1">
              <div className="text-[14px] font-semibold text-[#242424] group-hover:text-[#0F6CBD] truncate leading-snug">
                {al.album}
              </div>
              <div className="text-[12px] text-[#616161] truncate">
                {al.tracks.length} track{al.tracks.length === 1 ? "" : "s"}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  ) : currentView === "artists" ? (
    <div className="space-y-6">
      <div className="space-y-2 text-left border-b border-black/[0.06] pb-6 max-w-[68ch]">
        <h1 className="text-[clamp(1.5rem,2.5vw,2rem)] font-semibold tracking-[-0.02em] text-[#242424]">Artists</h1>
        <p className="text-[14px] text-[#616161]">
          {artistsList.length} artists in your music library
        </p>
      </div>
      <div className="divide-y divide-black/[0.05]">
        {artistsList.map((ar) => (
          <button
            key={ar.name}
            type="button"
            onClick={() => selectAndPlay(ar.tracks[0], ar.tracks)}
            className="w-full min-h-11 px-4 py-2 rounded-xl flex items-center justify-between gap-4 hover:bg-black/[0.04] transition-colors cursor-pointer text-left"
          >
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-10 h-10 rounded-[10px] overflow-hidden shrink-0 shadow-xs">
                <TrackArtwork track={ar.tracks[0]} />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="text-[15px] font-semibold text-[#242424] truncate">
                  {ar.name}
                </div>
                <div className="text-[12px] text-[#616161]">
                  {ar.tracks.length} {ar.tracks.length === 1 ? "song" : "songs"}
                </div>
              </div>
            </div>
            <span className="text-[13px] font-semibold text-[#0F6CBD] shrink-0">Play</span>
          </button>
        ))}
      </div>
    </div>
  ) : currentView === "playlists" ? (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-black/[0.06] pb-6">
        <div className="space-y-2 text-left max-w-[68ch]">
          <h1 className="text-[clamp(1.5rem,2.5vw,2rem)] font-semibold tracking-[-0.02em] text-[#242424]">
            Your Playlists
          </h1>
          <p className="text-[14px] text-[#616161]">
            Server-synced collections in PocketNode
          </p>
        </div>
        {canCreatePlaylist && (
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="h-11 px-5 rounded-full bg-[#1d1d1f] hover:bg-[#333336] text-white text-[14px] font-semibold cursor-pointer inline-flex items-center gap-2 transition-all active:scale-[0.98]"
          >
            <Plus className="w-4 h-4" />
            <span>New Playlist</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {canCreatePlaylist && (
          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="group min-w-0 cursor-pointer text-left space-y-2"
          >
            <div className="w-full aspect-[16/10] rounded-[14px] bg-black/[0.05] group-hover:bg-black/[0.09] transition-colors flex items-center justify-center">
              <Plus className="w-8 h-8 text-[#86868b]" />
            </div>
            <div className="space-y-1">
              <div className="text-[14px] font-semibold text-[#242424] group-hover:text-[#0F6CBD] transition-colors truncate leading-snug">
                Create Playlist
              </div>
              <div className="text-[12px] text-[#616161]">New playlist</div>
            </div>
          </button>
        )}
        {playlists.map((pl, idx) => (
          <div
            key={pl.id}
            onClick={() => navigateTo("playlistDetail", pl.id)}
            className="art-card group min-w-0 cursor-pointer space-y-2 text-left"
          >
            <div className="relative w-full aspect-[16/10] rounded-[14px] overflow-hidden bg-[#F5F5F5] shadow-[0_4px_16px_rgba(15,23,42,0.08)]">
              <TrackArtwork track={pl.cover} fallbackKey={getPlaylistArt(pl, idx)} />
            </div>
            <div className="space-y-1">
              <div className="text-[14px] font-semibold text-[#242424] group-hover:text-[#0F6CBD] truncate leading-snug">
                {pl.name}
              </div>
              <div className="text-[12px] text-[#616161]">
                {pl.item_count || 0} songs
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  ) : currentView === "playlistDetail" && selectedPlaylistDetail ? (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigateTo("playlists")}
        className="min-h-10 px-4 rounded-full bg-black/[0.05] hover:bg-black/[0.1] inline-flex items-center gap-1.5 text-[14px] font-medium text-[#1d1d1f] cursor-pointer transition-colors"
      >
        <ChevronLeft className="w-4 h-4" />
        <span>Back to Playlists</span>
      </button>

      <div className="flex flex-col sm:flex-row sm:items-end gap-6 border-b border-black/[0.06] pb-6 text-left">
        <div className="w-48 aspect-[16/10] rounded-[16px] overflow-hidden shadow-[0_8px_24px_rgba(15,23,42,0.10)] shrink-0">
          <TrackArtwork
            track={selectedPlaylistDetail.items[0]}
            fallbackKey={getPlaylistArt(selectedPlaylistDetail, 0)}
          />
        </div>
        <div className="space-y-2">
          <h1 className="text-[clamp(1.5rem,2.5vw,2rem)] font-semibold tracking-[-0.02em] text-[#242424] leading-tight">
            {selectedPlaylistDetail.name}
          </h1>
          <p className="text-[14px] text-[#616161]">
            {selectedPlaylistDetail.items.length} audio tracks
          </p>
          <div className="pt-2 flex items-center gap-2 flex-wrap">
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
              className="h-11 px-6 rounded-full bg-[#1d1d1f] hover:bg-[#333336] text-white text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Play Playlist</span>
            </button>
            {(isAdmin || selectedPlaylistDetail.created_by === user) && (
              <button
                type="button"
                onClick={() => setDeletePlaylistTarget(selectedPlaylistDetail)}
                className="h-11 px-5 rounded-full bg-red-50 text-red-600 hover:bg-red-100 text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Playlist</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {selectedPlaylistDetail.items.length === 0 ? (
        renderTrackList("Playlist Tracks", [])
      ) : (
        <div className="divide-y divide-black/[0.05]">
          {selectedPlaylistDetail.items.map((track, idx) => {
            const isCurrent = currentTrack?.path === track.path;
            const canEditPlaylist = isAdmin || selectedPlaylistDetail.created_by === user;
            return (
              <div
                key={track.path}
                onClick={() => selectAndPlay(track, selectedPlaylistDetail.items)}
                className={`flex items-center justify-between gap-2 px-4 py-2 rounded-xl hover:bg-black/[0.04] cursor-pointer transition-colors min-h-11 ${
                  isCurrent ? "bg-black/[0.05]" : ""
                }`}
              >
                <div className="flex items-center gap-4 min-w-0 flex-1 text-left">
                  <span
                    className={`hidden sm:inline-block w-6 text-left font-mono text-[12px] font-medium shrink-0 ${
                      isCurrent ? "text-[#0F6CBD] font-bold" : "text-[#616161]"
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 shadow-xs">
                    <TrackArtwork track={track} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div
                      className={`text-[14px] font-semibold truncate ${
                        isCurrent ? "text-[#0F6CBD]" : "text-[#242424]"
                      }`}
                    >
                      {track.title}
                    </div>
                    <div className="text-[12px] text-[#616161] truncate">
                      <span>{track.artist}</span>
                      {track.duration ? (
                        <span className="sm:hidden text-[#616161] font-mono"> ({formatDuration(track.duration)})</span>
                      ) : null}
                    </div>
                  </div>
                </div>
                <div
                  className="flex items-center gap-2 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <a
                    href={mediaUrl(track.path, { download: true })}
                    download={track.name}
                    className="w-10 h-10 rounded-full text-[#86868b] hover:text-[#1d1d1f] hover:bg-black/[0.06] flex items-center justify-center transition-colors"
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
                      className="w-10 h-10 rounded-full text-[#86868b] hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer"
                      title="Remove from playlist"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                  <span className="hidden sm:inline-block text-[12px] text-[#616161] font-mono tabular-nums w-12 text-right">
                    {track.duration ? formatDuration(track.duration) : "-"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  ) : currentView === "playlistDetail" ? (
    // Detail still loading (or failed): stay on a playlist page with a way back,
    // instead of falling through to Music Settings.
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigateTo("playlists")}
        className="min-h-10 px-4 rounded-full bg-black/[0.05] hover:bg-black/[0.1] inline-flex items-center gap-1.5 text-[14px] font-medium text-[#1d1d1f] cursor-pointer transition-colors"
      >
        <ChevronLeft className="w-4 h-4" />
        <span>Back to Playlists</span>
      </button>
      <p className="text-[14px] text-[#86868b]">Loading playlist…</p>
    </div>
  ) : (
    <div className="max-w-[68ch] space-y-6 text-left">
      <button
        type="button"
        onClick={() => navigateTo("home")}
        aria-label="Back to Home"
        className="min-h-10 px-4 rounded-full bg-black/[0.05] hover:bg-black/[0.1] inline-flex items-center gap-1.5 text-[14px] font-medium text-[#1d1d1f] cursor-pointer transition-colors"
      >
        <ChevronLeft className="w-4 h-4" />
        <span>Back to Home</span>
      </button>
      <div className="space-y-2 border-b border-black/[0.06] pb-6">
        <h1 className="text-[clamp(1.5rem,2.5vw,2rem)] font-semibold tracking-[-0.02em] text-[#242424]">
          Music Settings
        </h1>
        <p className="text-[14px] text-[#616161]">
          Manage your PocketNode Music playback and library storage
        </p>
      </div>

      <section className="surface-grouped rounded-[16px] p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[15px] font-semibold text-[#242424]">
            Server Storage Usage
          </span>
          <span className="text-[13px] font-mono font-semibold text-[#0F6CBD] tabular-nums shrink-0">
            {storage
              ? `${formatStorageGb(storage.used_bytes)} / ${formatStorageGb(storage.total_bytes)}`
              : "-"}
          </span>
        </div>
        <div className="w-full h-2 bg-black/[0.06] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#1d1d1f] rounded-full"
            style={{ width: `${storagePct}%` }}
          />
        </div>
        <p className="text-[13px] text-[#616161]">
          {tracks.length} audio tracks indexed on this server.
        </p>
      </section>

      <section className="surface-grouped rounded-[16px] p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[15px] font-semibold text-[#242424]">Cloud Drive</div>
          <div className="text-[14px] text-[#616161]">
            Manage folders and upload any file type
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate("/vault")}
          className="h-11 px-5 rounded-full bg-[#1d1d1f] hover:bg-[#333336] text-white text-[14px] font-semibold cursor-pointer shrink-0 transition-all active:scale-[0.98]"
        >
          Open Drive
        </button>
      </section>
    </div>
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
        logo={<MusicLogo className="w-8 h-8" />}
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
        bottomReserveClass="pb-40 md:pb-8 lg:pb-24"
        sidebarBottomPadClass="lg:pb-20"
        pageKey={`${currentView}:${selectedPlaylistId ?? ""}`}
        collapsibleMobileHeader
      >
        {/* 4-col mobile, 8-col tablet split (library + now playing detail), 12-col desktop */}
        <div className="grid grid-cols-4 md:grid-cols-8 lg:grid-cols-12 gap-6 items-start">
          <div className="col-span-4 md:col-span-5 lg:col-span-12">{mainLibraryView}</div>

          {/* Tablet Split Detail Panel (md to lg): Now Playing + Up Next */}
          <aside className="hidden md:block lg:hidden md:col-span-3 bg-white border border-black/[0.06] rounded-[20px] shadow-[0_4px_24px_rgba(0,0,0,0.05)] p-6 space-y-6 sticky top-6 text-left">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-[#242424]">Now Playing</h2>
              {currentTrack && (
                <button
                  type="button"
                  onClick={() => setFullscreenOpen(true)}
                  className="w-10 h-10 rounded-full bg-black/[0.05] text-[#616161] hover:bg-black/[0.1] hover:text-[#1d1d1f] flex items-center justify-center cursor-pointer transition-all active:scale-95"
                  title="Expand player"
                  aria-label="Expand player"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              )}
            </div>

            {currentTrack ? (
              <div className="space-y-4">
                <div className="w-full aspect-square rounded-[20px] overflow-hidden shadow-[0_8px_24px_rgba(15,23,42,0.10)] bg-white">
                  <TrackArtwork track={currentTrack} size={640} eager />
                </div>

                <div className="space-y-1">
                  <div className="text-[15px] font-semibold text-[#242424] truncate">
                    {currentTrack.title}
                  </div>
                  <div className="text-[13px] text-[#616161] truncate">{currentTrack.artist}</div>
                </div>

                <div className="space-y-2">
                  <div
                    onClick={handleSeekClick}
                    className="w-full h-2 bg-black/[0.1] rounded-full cursor-pointer overflow-hidden"
                  >
                    <div
                      className="h-full bg-[#1d1d1f] rounded-full"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[12px] tabular-nums text-[#86868b]">
                    <span>{formatDuration(currentTime)}</span>
                    <span>{formatDuration(activeDuration)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-center gap-5">
                  <button
                    type="button"
                    onClick={prevTrack}
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#FA2D48] shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition-all hover:scale-105 active:scale-95 cursor-pointer"
                    aria-label="Previous"
                  >
                    <SkipBack className="h-6 w-6 fill-current" strokeWidth={1} />
                  </button>
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#FA2D48] text-white transition-all hover:scale-105 hover:bg-[#FC3A52] active:scale-95 cursor-pointer"
                    aria-label={isPlaying ? "Pause" : "Play"}
                  >
                    {isPlaying ? (
                      <Pause className="h-6 w-6 fill-white" strokeWidth={1} />
                    ) : (
                      <Play className="h-6 w-6 translate-x-[2px] fill-white" strokeWidth={1} />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => nextTrack(false)}
                    className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#FA2D48] shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition-all hover:scale-105 active:scale-95 cursor-pointer"
                    aria-label="Next"
                  >
                    <SkipForward className="h-6 w-6 fill-current" strokeWidth={1} />
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[14px] text-[#616161]">Select a song to start playback.</p>
            )}

            <div className="border-t border-black/[0.06] pt-4 space-y-2">
              <div className="text-[14px] font-semibold text-[#242424]">Up Next</div>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {queueTracks.slice(0, 8).map((t) => {
                  const active = currentTrack?.path === t.path;
                  return (
                    <button
                      key={t.path}
                      type="button"
                      onClick={() => selectAndPlay(t)}
                      className={`w-full min-h-10 px-2 rounded-xl flex items-center gap-2 text-left cursor-pointer transition-colors ${
                        active ? "bg-black/[0.05] text-[#0F6CBD]" : "hover:bg-black/[0.04] text-[#242424]"
                      }`}
                    >
                      <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0">
                        <TrackArtwork track={t} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold truncate">{t.title}</div>
                        <div className="text-[11px] text-[#616161] truncate">{t.artist}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      </AppShell>

      {/* ==================== MOBILE BOTTOM NAV (< md) ==================== */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-black/[0.08] px-4 pt-2 pb-safe"
      >
        <div className="grid grid-cols-4 gap-2 items-center max-w-md mx-auto">
          {[
            { id: "home", label: "Home", icon: Home },
            { id: "songs", label: "Songs", icon: Music },
            { id: "playlists", label: "Playlists", icon: ListMusic },
            { id: "favourites", label: "Favourites", icon: Heart },
          ].map((item) => {
            const Icon = item.icon;
            const active =
              currentView === item.id ||
              (currentView === "playlistDetail" && item.id === "playlists") ||
              ((currentView === "albums" || currentView === "artists") && item.id === "songs") ||
              (currentView === "recent" && item.id === "home");
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => navigateTo(item.id)}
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

      {/* ==================== MOBILE FLOATING MINI-PLAYER (< md) ==================== */}
      {currentTrack && (
        <div
          onClick={() => setFullscreenOpen(true)}
          className="md:hidden fixed bottom-[calc(72px+env(safe-area-inset-bottom,0px))] left-4 right-4 z-30 h-16 bg-white/90 backdrop-blur-md border border-black/[0.06] shadow-[0_10px_32px_rgba(0,0,0,0.12)] rounded-[20px] flex items-center justify-between px-2 overflow-hidden cursor-pointer gap-2"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1 pl-2 text-left">
            <div className="w-10 h-10 rounded-[10px] overflow-hidden shrink-0 shadow-xs">
              <TrackArtwork track={currentTrack} eager />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-[13px] font-semibold text-[#242424] truncate leading-tight">
                {currentTrack.title}
              </div>
              <div className="text-[11px] text-[#616161] truncate">
                {currentTrack.artist}
              </div>
            </div>
          </div>

          <div
            className="flex items-center gap-2 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={togglePlay}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FA2D48] text-white transition-all hover:scale-105 hover:bg-[#FC3A52] active:scale-95 cursor-pointer"
              aria-label={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 fill-white" strokeWidth={1} />
              ) : (
                <Play className="h-5 w-5 translate-x-[1px] fill-white" strokeWidth={1} />
              )}
            </button>
            <button
              type="button"
              onClick={() => nextTrack(false)}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#FA2D48] shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition-all hover:scale-105 active:scale-95 cursor-pointer"
              aria-label="Next"
            >
              <SkipForward className="h-5 w-5 fill-current" strokeWidth={1} />
            </button>
          </div>

          <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/[0.06] pointer-events-none">
            <div
              className="h-full bg-[#1d1d1f] transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* ==================== DESKTOP NOW-PLAYING BAR (>= lg) ==================== */}
      <footer className="hidden lg:block fixed bottom-0 left-0 right-0 z-40 h-20 bg-white/95 backdrop-blur-md border-t border-black/[0.08] shadow-[0_-4px_24px_rgba(15,23,42,0.05)] select-none">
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
          className="group relative w-full h-1 hover:h-2 bg-[#E0E0E0] cursor-pointer transition-all duration-150"
        >
          <div
            className="h-full bg-[#1d1d1f] relative transition-[width] duration-75"
            style={{ width: `${progressPct}%` }}
          />
          {hoverSeek.visible && (
            <div
              style={{ left: `${hoverSeek.pct}%` }}
              className="pointer-events-none absolute -top-8 -translate-x-1/2 px-2.5 py-1 rounded-full bg-[#1d1d1f] text-white text-[11px] tabular-nums"
            >
              {formatDuration(hoverSeek.time)}
            </div>
          )}
        </div>

        <div className="h-[76px] px-8 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          {/* Zone 1 */}
          <div className="flex items-center gap-4 min-w-0 text-left">
            <button
              type="button"
              onClick={() => currentTrack && setFullscreenOpen(true)}
              className="w-10 h-10 rounded-[10px] overflow-hidden shrink-0 cursor-pointer bg-black/[0.05]"
              aria-label="Expand Now Playing"
            >
              <TrackArtwork track={currentTrack} eager />
            </button>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => currentTrack && setFullscreenOpen(true)}
                  className="text-[14px] font-semibold text-[#201F1E] truncate hover:underline cursor-pointer text-left"
                >
                  {currentTrack ? currentTrack.title : "No track selected"}
                </button>
              </div>
              <div className="text-[12px] text-slate-500 truncate">
                {currentTrack ? currentTrack.artist : "Upload audio to begin"}
              </div>
            </div>
            {currentTrack && (
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={mediaUrl(currentTrack.path, { download: true })}
                  download={currentTrack.name}
                  className="w-10 h-10 rounded-full text-[#86868b] hover:text-[#1d1d1f] hover:bg-black/[0.05] flex items-center justify-center transition-colors"
                  title="Download track"
                  aria-label="Download track"
                >
                  <Download className="w-4 h-4" />
                </a>
                {canManageMusic && (
                  <button
                    type="button"
                    onClick={() => handleToggleFav(currentTrack)}
                    className={`w-10 h-10 rounded-full hover:bg-black/[0.05] flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
                      currentTrack.favorite
                        ? "text-rose-500"
                        : "text-[#86868b] hover:text-rose-500"
                    }`}
                    title="Favourite"
                    aria-label="Favourite"
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        currentTrack.favorite ? "fill-rose-500" : ""
                      }`}
                    />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Zone 2 */}
          <div className="flex items-center gap-4">
            <span className="w-12 text-right text-[12px] tabular-nums text-[#86868b]">
              {formatDuration(currentTime)}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsShuffle((v) => {
                    const next = !v;
                    showToast(next ? "Shuffle On" : "Shuffle Off", "info");
                    return next;
                  });
                }}
                className={`relative w-10 h-10 rounded-full transition-all active:scale-95 flex items-center justify-center cursor-pointer ${
                  isShuffle ? "text-[#FA2D48]" : "text-[#86868b] hover:bg-black/[0.05] hover:text-[#1d1d1f]"
                }`}
                title="Shuffle"
                aria-label="Shuffle"
                aria-pressed={isShuffle}
              >
                <Shuffle className="w-4 h-4" />
                {isShuffle && (
                  <span className="absolute bottom-1 w-1 h-1 rounded-full bg-[#FA2D48]" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={prevTrack}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#FA2D48] shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition-all hover:scale-105 active:scale-95 cursor-pointer"
                title="Previous"
                aria-label="Previous"
              >
                <SkipBack className="h-6 w-6 fill-current" strokeWidth={1} />
              </button>

              <button
                type="button"
                onClick={togglePlay}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FA2D48] text-white transition-all hover:scale-105 hover:bg-[#FC3A52] active:scale-95 cursor-pointer"
                title={isPlaying ? "Pause" : "Play"}
                aria-label={isPlaying ? "Pause" : "Play"}
              >
                {isPlaying ? (
                  <Pause className="h-6 w-6 fill-white" strokeWidth={1} />
                ) : (
                  <Play className="h-6 w-6 translate-x-[2px] fill-white" strokeWidth={1} />
                )}
              </button>

              <button
                type="button"
                onClick={() => nextTrack(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#FA2D48] shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition-all hover:scale-105 active:scale-95 cursor-pointer"
                title="Next"
                aria-label="Next"
              >
                <SkipForward className="h-6 w-6 fill-current" strokeWidth={1} />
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
                className={`relative w-10 h-10 rounded-full transition-all active:scale-95 flex items-center justify-center cursor-pointer ${
                  repeatMode !== "off"
                    ? "text-[#FA2D48]"
                    : "text-[#86868b] hover:bg-black/[0.05] hover:text-[#1d1d1f]"
                }`}
                title="Repeat"
                aria-label="Repeat"
                aria-pressed={repeatMode !== "off"}
              >
                {repeatMode === "one" ? (
                  <Repeat1 className="w-4 h-4" />
                ) : (
                  <Repeat className="w-4 h-4" />
                )}
                {repeatMode !== "off" && (
                  <span className="absolute bottom-1 w-1 h-1 rounded-full bg-[#FA2D48]" aria-hidden="true" />
                )}
              </button>
            </div>

            <span className="w-12 text-left text-[12px] tabular-nums text-[#86868b]">
              {formatDuration(activeDuration)}
            </span>
          </div>

          {/* Zone 3 */}
          <div className="flex items-center justify-end gap-2">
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
              className="w-10 h-10 rounded-full text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-black/[0.05] flex items-center justify-center transition-all active:scale-95 cursor-pointer"
              title="Mute"
              aria-label="Mute"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-5 h-5" />
              ) : (
                <Volume2 className="w-5 h-5" />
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
              className="cloud-slider w-24"
              style={{
                background: `linear-gradient(to right, #1d1d1f ${
                  isMuted ? 0 : volume
                }%, #E0E0E0 ${isMuted ? 0 : volume}%)`,
                borderRadius: "9999px",
                height: "4px",
              }}
              title="Volume"
              aria-label="Volume"
            />

            <button
              type="button"
              onClick={() => {
                setQueueReturnToPlayer(false);
                setQueueDrawerOpen((v) => !v);
              }}
              className="w-10 h-10 rounded-full text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-black/[0.05] flex items-center justify-center transition-all active:scale-95 cursor-pointer"
              title="Up Next Queue"
              aria-label="Up Next Queue"
            >
              <ListMusic className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => currentTrack && setFullscreenOpen(true)}
              className="w-10 h-10 rounded-full text-[#6e6e73] hover:text-[#1d1d1f] hover:bg-black/[0.05] flex items-center justify-center transition-all active:scale-95 cursor-pointer"
              title="Expand Now Playing"
              aria-label="Expand Now Playing"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </footer>

      {/* ==================== QUEUE DRAWER ==================== */}
      <div
        className={`fixed top-0 right-0 bottom-0 lg:bottom-20 w-full sm:w-80 bg-white border-l border-[#E0E0E0] shadow-2xl z-50 transform transition-transform duration-300 flex flex-col ${
          queueDrawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        <div className="p-4 border-b border-[#E0E0E0] flex items-center justify-between gap-2 text-left">
          <div className="space-y-1">
            <h3 className="text-[16px] font-bold text-[#201F1E]">Play Queue</h3>
            <p className="text-[12px] text-slate-500">PocketNode Stream</p>
          </div>
          <button
            type="button"
            onClick={closeQueueDrawer}
            className="w-10 h-10 rounded-full bg-black/[0.05] text-[#86868b] hover:text-[#1d1d1f] hover:bg-black/[0.1] flex items-center justify-center transition-all active:scale-95 cursor-pointer"
            aria-label="Close queue"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {queueTracks.map((t) => {
            const active = currentTrack?.path === t.path;
            return (
              <button
                key={t.path}
                type="button"
                onClick={() => selectAndPlay(t)}
                className={`w-full min-h-10 flex items-center gap-4 p-2 rounded-xl cursor-pointer transition-colors text-left ${
                  active ? "bg-black/[0.05]" : "hover:bg-black/[0.04]"
                }`}
              >
                <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0">
                  <TrackArtwork track={t} />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div
                    className={`text-[13px] font-semibold truncate ${
                      active ? "text-[#0F6CBD]" : "text-[#201F1E]"
                    }`}
                  >
                    {t.title}
                  </div>
                  <div className="text-[12px] text-slate-500 truncate">{t.artist}</div>
                </div>
                <span className="text-[12px] text-slate-400 font-mono tabular-nums">
                  {t.duration ? formatDuration(t.duration) : "-"}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ==================== FULLSCREEN PLAYER ==================== */}
      {fullscreenAnim.render && currentTrack && (
        <div
          className={`fs-player fixed inset-0 z-50 flex h-dvh flex-col justify-between overflow-hidden bg-[#FBFBFD] p-4 pb-safe max-md:[padding-top:max(1rem,env(safe-area-inset-top))] md:overflow-y-auto md:p-8 ${
            fullscreenAnim.closing ? "pn-overlay-out" : "pn-page-in"
          }`}
        >
          <div className="flex items-center justify-between max-w-2xl mx-auto w-full shrink-0 gap-4">
            <button
              type="button"
              onClick={() => setFullscreenOpen(false)}
              className="w-10 h-10 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#1d1d1f] flex items-center justify-center transition-all active:scale-95 cursor-pointer"
              aria-label="Minimize"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
            <div className="text-left flex-1">
              <div className="text-[14px] font-semibold text-[#242424]">PocketNode Music</div>
            </div>
            <button
              type="button"
              onClick={() => {
                setFullscreenOpen(false);
                setQueueReturnToPlayer(true);
                setQueueDrawerOpen(true);
              }}
              className="w-10 h-10 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#1d1d1f] flex items-center justify-center transition-all active:scale-95 cursor-pointer"
              aria-label="Open Queue"
            >
              <ListMusic className="w-5 h-5" />
            </button>
          </div>

          <div className="fs-player-middle mx-auto flex w-full max-w-sm min-h-0 flex-1 flex-col items-stretch justify-center gap-4 overflow-hidden py-3 md:gap-6 md:py-6">
            <div className="fs-player-art mx-auto aspect-square w-full min-h-0 max-w-[min(24rem,max(170px,calc(100dvh-360px)))] overflow-hidden rounded-[20px] bg-white shadow-[0_16px_40px_rgba(0,0,0,0.14)]">
              <TrackArtwork track={currentTrack} size={1280} eager />
            </div>

            <div className="fs-player-title flex w-full shrink-0 items-center justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-2 text-left">
                <h2 className="text-[22px] font-semibold tracking-tight text-[#242424] truncate">
                  {currentTrack.title}
                </h2>
                <p className="text-[14px] text-[#616161] truncate">{currentTrack.artist}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={mediaUrl(currentTrack.path, { download: true })}
                  download={currentTrack.name}
                  className="w-10 h-10 rounded-full bg-black/[0.05] hover:bg-black/[0.1] text-[#616161] hover:text-[#1d1d1f] flex items-center justify-center transition-all active:scale-95"
                  title="Download track"
                  aria-label="Download track"
                >
                  <Download className="w-5 h-5" />
                </a>
                {canManageMusic && (
                  <button
                    type="button"
                    onClick={() => handleToggleFav(currentTrack)}
                    className={`w-10 h-10 rounded-full bg-black/[0.05] hover:bg-black/[0.1] flex items-center justify-center transition-all active:scale-95 cursor-pointer ${
                      currentTrack.favorite ? "text-rose-500" : "text-[#616161] hover:text-rose-500"
                    }`}
                    aria-label="Favourite"
                  >
                    <Heart className={`w-5 h-5 ${currentTrack.favorite ? "fill-rose-500" : ""}`} />
                  </button>
                )}
              </div>
            </div>

            <div className="fs-player-progress w-full shrink-0 space-y-2">
              <div
                onClick={handleSeekClick}
                className="w-full h-2 bg-black/[0.1] rounded-full cursor-pointer overflow-hidden"
              >
                <div
                  className="h-full bg-[#1d1d1f] rounded-full"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <div className="flex justify-between text-[12px] tabular-nums text-[#86868b]">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(activeDuration)}</span>
              </div>
            </div>

            <div className="fs-player-controls flex w-full shrink-0 items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsShuffle((v) => !v)}
                className={`relative w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95 ${
                  isShuffle ? "text-[#FA2D48]" : "text-[#86868b] hover:bg-black/[0.05] hover:text-[#1d1d1f]"
                }`}
                aria-label="Shuffle"
                aria-pressed={isShuffle}
              >
                <Shuffle className="w-5 h-5" />
                {isShuffle && (
                  <span className="absolute bottom-1.5 w-1 h-1 rounded-full bg-[#FA2D48]" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={prevTrack}
                className="fs-player-skip flex h-14 w-14 items-center justify-center rounded-full bg-white text-[#FA2D48] shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition-all hover:scale-105 active:scale-95 cursor-pointer"
                aria-label="Previous"
              >
                <SkipBack className="h-7 w-7 fill-current" strokeWidth={1} />
              </button>
              <button
                type="button"
                onClick={togglePlay}
                className="fs-player-play flex h-[72px] w-[72px] shrink-0 items-center justify-center rounded-full bg-[#FA2D48] text-white transition-all hover:scale-105 hover:bg-[#FC3A52] active:scale-95 cursor-pointer"
                aria-label={isPlaying ? "Pause" : "Play"}
              >
                {isPlaying ? (
                  <Pause className="h-8 w-8 fill-white" strokeWidth={1} />
                ) : (
                  <Play className="h-8 w-8 translate-x-[3px] fill-white" strokeWidth={1} />
                )}
              </button>
              <button
                type="button"
                onClick={() => nextTrack(false)}
                className="fs-player-skip flex h-14 w-14 items-center justify-center rounded-full bg-white text-[#FA2D48] shadow-[0_2px_10px_rgba(0,0,0,0.08)] transition-all hover:scale-105 active:scale-95 cursor-pointer"
                aria-label="Next"
              >
                <SkipForward className="h-7 w-7 fill-current" strokeWidth={1} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const order = ["off", "all", "one"];
                  setRepeatMode(order[(order.indexOf(repeatMode) + 1) % order.length]);
                }}
                className={`relative w-11 h-11 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-95 ${
                  repeatMode !== "off" ? "text-[#FA2D48]" : "text-[#86868b] hover:bg-black/[0.05] hover:text-[#1d1d1f]"
                }`}
                aria-label="Repeat"
                aria-pressed={repeatMode !== "off"}
              >
                {repeatMode === "one" ? (
                  <Repeat1 className="w-5 h-5" />
                ) : (
                  <Repeat className="w-5 h-5" />
                )}
                {repeatMode !== "off" && (
                  <span className="absolute bottom-1.5 w-1 h-1 rounded-full bg-[#FA2D48]" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="h-0 shrink-0 md:h-4" />
        </div>
      )}

      {/* ==================== CREATE PLAYLIST MODAL ==================== */}
      {createModalAnim.render && (
        <div
          className={`fixed inset-0 z-50 bg-black/35 backdrop-blur-xs flex items-center justify-center p-4 ${
            createModalAnim.closing ? "pn-overlay-out" : "pn-overlay"
          }`}
        >
          <form
            onSubmit={handleCreatePlaylist}
            className={`surface-elevated rounded-md max-w-md w-full p-6 space-y-6 text-left ${
              createModalAnim.closing ? "pn-dialog-out" : "pn-dialog"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[18px] font-semibold tracking-tight text-[#242424]">New Playlist</h3>
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="w-10 h-10 rounded-full bg-black/[0.05] text-[#616161] hover:text-[#1d1d1f] hover:bg-black/[0.1] flex items-center justify-center transition-all active:scale-95 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-6">
              <div className="space-y-2">
                <label className="block text-[13px] font-semibold text-[#242424]">
                  Playlist Name
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="e.g., Late Night Drive"
                  className="input-modern focus:border-[#0F6CBD] focus:ring-[#0F6CBD]/15"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-[13px] font-semibold text-[#242424]">
                  Cover Theme
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {PLAYLIST_THEMES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTheme(t.id)}
                      className={`h-12 rounded-xl ${t.colorClass} cursor-pointer transition-transform active:scale-[0.97] ${
                        selectedTheme === t.id ? "ring-2 ring-offset-2 ring-[#1d1d1f]" : ""
                      }`}
                      title={t.label}
                      aria-label={t.label}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="btn-subtle"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary-music px-6"
                >
                  Create
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== ADD TO PLAYLIST MODAL ==================== */}
      {addToPlaylistAnim.render && addTrackShown && (
        <div
          className={`fixed inset-0 z-50 bg-black/35 backdrop-blur-xs flex items-center justify-center p-4 ${
            addToPlaylistAnim.closing ? "pn-overlay-out" : "pn-overlay"
          }`}
        >
          <div
            className={`surface-elevated rounded-md max-w-sm w-full p-6 space-y-4 text-left ${
              addToPlaylistAnim.closing ? "pn-dialog-out" : "pn-dialog"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <h3 className="text-[16px] font-semibold text-[#242424] truncate">
                  Add to Playlist
                </h3>
                <p className="text-[13px] text-[#616161] truncate">
                  {addTrackShown.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddToPlaylistTrack(null)}
                className="w-10 h-10 rounded-full bg-black/[0.05] text-[#616161] hover:text-[#1d1d1f] hover:bg-black/[0.1] flex items-center justify-center shrink-0 transition-all active:scale-95 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {playlists.filter((pl) => isAdmin || pl.created_by === user).length === 0 ? (
              <div className="py-4 space-y-4">
                <p className="text-[14px] text-[#616161]">No editable playlists yet.</p>
                <button
                  type="button"
                  onClick={() => {
                    setAddToPlaylistTrack(null);
                    setCreateModalOpen(true);
                  }}
                  className="btn-primary-music w-full"
                >
                  Create Playlist
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {playlists
                  .filter((pl) => isAdmin || pl.created_by === user)
                  .map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => handleAddTrackToPlaylist(pl.id, addTrackShown.path)}
                      className="btn-secondary w-full justify-between"
                    >
                      <span className="truncate">{pl.name}</span>
                      <span className="text-[12px] font-mono text-[#616161]">{pl.item_count || 0}</span>
                    </button>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletePlaylistTarget)}
        title={deletePlaylistTarget ? `Delete playlist "${deletePlaylistTarget.name}"?` : ""}
        description="The playlist will be removed for everyone who can see it. Its tracks stay in your library."
        confirmLabel="Delete playlist"
        busy={deletePlaylistBusy}
        onConfirm={handleDeletePlaylist}
        onClose={() => setDeletePlaylistTarget(null)}
      />
    </>
  );
}
