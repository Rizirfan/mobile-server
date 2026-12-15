import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Eye,
  FilePlus2,
  Folder,
  FolderPlus,
  HardDrive,
  Home,
  Lock,
  Music,
  Pencil,
  RefreshCw,
  Server,
  Settings,
  Trash2,
  Upload,
  Users,
  Wifi,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ConfirmDialog, PromptDialog, SkeletonRows } from "@/components/ui";
import { CloudLogo } from "@/components/BrandLogo";
import { FileTypeIcon } from "@/components/FileIcons";
import { apiFetch, apiJson, useAuth } from "@/lib/auth";
import { formatBytes, formatRelativeTime, formatStorageGb, formatUptime } from "@/lib/format";
import { APP_THEMES } from "@/lib/theme";
import { useToast } from "@/lib/toast";

const ADMIN_NAV = [
  { id: "Dashboard", label: "Dashboard", icon: Home },
  { id: "Users", label: "Users", icon: Users },
  { id: "Music & Library", label: "Music & Library", icon: Music },
  { id: "Storage", label: "Storage", icon: HardDrive },
  { id: "Settings", label: "Settings", icon: Settings },
];

export function AdminPanelPage() {
  const { user, isAdmin, loading: authLoading, refresh: refreshAuth } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const uploadRef = useRef(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeNav, setActiveNav] = useState("Dashboard");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);

  const [overview, setOverview] = useState(null);
  const [library, setLibrary] = useState(null);

  const [fsScope, setFsScope] = useState("media");
  const [fsDir, setFsDir] = useState("");
  const [fsFolders, setFsFolders] = useState([]);
  const [fsFiles, setFsFiles] = useState([]);
  const [fsLoading, setFsLoading] = useState(false);

  const [publishUrl, setPublishUrl] = useState("");
  const [publishing, setPublishing] = useState(false);

  // Unified destructive-action + prompt flow (replaces window.confirm/prompt)
  const [confirmTarget, setConfirmTarget] = useState(null); // { kind: "user" | "fs", item }
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [mkdirBusy, setMkdirBusy] = useState(false);

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      navigate("/vault", { replace: true });
    }
  }, [authLoading, isAdmin, navigate]);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, lib] = await Promise.all([
        apiJson("/api/admin/overview"),
        apiJson("/api/admin/library"),
      ]);
      setOverview(ov);
      setLibrary(lib);
      setPublishUrl(ov?.discovery?.tunnel_url || "");
    } catch (err) {
      showToast(err.message || "Failed to load admin overview", "error");
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  const loadFs = useCallback(
    async (scope = fsScope, dir = fsDir) => {
      setFsLoading(true);
      try {
        const qs = new URLSearchParams({ scope, dir });
        const data = await apiJson(`/api/admin/fs/list?${qs.toString()}`);
        setFsFolders((data.folders || []).map((f) => ({ ...f, isDir: true, kind: "folder" })));
        setFsFiles((data.files || []).map((f) => ({ ...f, isDir: false })));
      } catch (err) {
        showToast(err.message || "Failed to list directory", "error");
      } finally {
        setFsLoading(false);
      }
    },
    [fsScope, fsDir, showToast]
  );

  useEffect(() => {
    if (isAdmin) {
      loadAdminData();
    }
  }, [isAdmin, loadAdminData]);

  useEffect(() => {
    if (isAdmin && activeNav === "Storage") {
      loadFs(fsScope, fsDir);
    }
  }, [isAdmin, activeNav, fsScope, fsDir, loadFs]);

  const handleTriggerScan = async () => {
    try {
      await apiJson("/api/admin/library/scan", { method: "POST", body: "{}" });
      showToast("Media library rescan started", "success");
      setTimeout(loadAdminData, 1000);
    } catch (err) {
      showToast(err.message || "Scan failed", "error");
    }
  };

  const handleClearThumbs = async () => {
    try {
      const res = await apiJson("/api/admin/library/thumbs", { method: "POST", body: "{}" });
      showToast(`Cleared ${res.removed || 0} cached thumbnails`, "success");
      loadAdminData();
    } catch (err) {
      showToast(err.message || "Failed to clear thumbnails", "error");
    }
  };

  const handleToggleRole = async (targetUser) => {
    const nextRole = targetUser.role === "admin" ? "user" : "admin";
    try {
      await apiJson("/api/admin/users/role", {
        method: "POST",
        body: JSON.stringify({ username: targetUser.username, role: nextRole }),
      });
      showToast(`Updated ${targetUser.username} to ${nextRole}`, "success");
      loadAdminData();
    } catch (err) {
      showToast(err.message || "Role update failed", "error");
    }
  };

  const handleDeleteUser = async (targetUser) => {
    await apiJson("/api/admin/users/delete", {
      method: "POST",
      body: JSON.stringify({ username: targetUser.username }),
    });
    showToast(`Deleted user ${targetUser.username}`, "success");
    loadAdminData();
  };

  const handleConfirmAction = async () => {
    if (!confirmTarget) return;
    setConfirmBusy(true);
    try {
      if (confirmTarget.kind === "user") {
        await handleDeleteUser(confirmTarget.item);
      } else {
        await handleFsDelete(confirmTarget.item);
      }
      setConfirmTarget(null);
    } catch (err) {
      showToast(
        err.message || (confirmTarget.kind === "user" ? "Delete user failed" : "Delete failed"),
        "error"
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleFsUpload = async (e) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = "";
    if (!selected.length) return;
    try {
      for (const file of selected) {
        const qs = new URLSearchParams({ scope: fsScope, dir: fsDir, name: file.name });
        const res = await apiFetch(`/api/admin/fs/upload?${qs.toString()}`, {
          method: "POST",
          headers: { "Content-Type": file.type || "application/octet-stream" },
          body: file,
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Upload failed");
        }
      }
      showToast(`Uploaded ${selected.length} file(s)`, "success");
      loadFs(fsScope, fsDir);
    } catch (err) {
      showToast(err.message || "Upload failed", "error");
    }
  };

  const handleFsMkdir = async (name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setMkdirBusy(true);
    try {
      await apiJson("/api/admin/fs/mkdir", {
        method: "POST",
        body: JSON.stringify({ scope: fsScope, dir: fsDir, name: trimmed }),
      });
      showToast(`Created folder "${trimmed}"`, "success");
      setMkdirOpen(false);
      loadFs(fsScope, fsDir);
    } catch (err) {
      showToast(err.message || "Create folder failed", "error");
    } finally {
      setMkdirBusy(false);
    }
  };

  const handleFsDelete = async (item) => {
    await apiJson("/api/admin/fs/delete", {
      method: "POST",
      body: JSON.stringify({ scope: fsScope, path: item.path }),
    });
    showToast(`Deleted "${item.name}"`, "success");
    loadFs(fsScope, fsDir);
  };

  const handlePublish = async (e) => {
    e.preventDefault();
    setPublishing(true);
    try {
      await apiJson("/api/admin/publish", {
        method: "POST",
        body: JSON.stringify({ url: publishUrl.trim() }),
      });
      showToast("Published server URL", "success");
      loadAdminData();
    } catch (err) {
      showToast(err.message || "Publish failed", "error");
    } finally {
      setPublishing(false);
    }
  };

  const handleToggleCloudPolicy = async (key) => {
    const current = overview?.cloud_policy || { read: true, write: true, update: true };
    const next = { ...current, [key]: !current[key] };
    try {
      const res = await apiJson("/api/admin/policy", {
        method: "POST",
        body: JSON.stringify(next),
      });
      setOverview((prev) => (prev ? { ...prev, cloud_policy: res.cloud_policy } : prev));
      await refreshAuth();
      showToast(
        `Cloud ${key} access ${res.cloud_policy[key] ? "enabled" : "disabled"} for standard users`,
        "success"
      );
    } catch (err) {
      showToast(err.message || "Could not update policy", "error");
    }
  };

  const storage = overview?.storage;
  const server = overview?.server;
  const counts = library?.counts || { image: 0, video: 0, audio: 0, file: 0 };
  const usersList = useMemo(() => {
    const list = overview?.users || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((u) => u.username.toLowerCase().includes(q));
  }, [overview, searchQuery]);

  const storagePct = storage?.total_bytes
    ? Math.min(100, Math.round((storage.used_bytes / storage.total_bytes) * 100))
    : 0;
  const donutCircumference = 2 * Math.PI * 48;
  const donutOffset = donutCircumference * (1 - storagePct / 100);

  const musicCount = counts.audio || 0;
  const otherFilesCount = (counts.image || 0) + (counts.video || 0) + (counts.file || 0);
  const totalUsersCount = (overview?.users?.length || 0) + 1;

  const filteredFsItems = useMemo(() => {
    const all = [...fsFolders, ...fsFiles];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter((i) => i.name.toLowerCase().includes(q));
  }, [fsFolders, fsFiles, searchQuery]);

  const fsBreadcrumbs = useMemo(() => {
    if (!fsDir) return [];
    const parts = fsDir.split("/").filter(Boolean);
    return parts.map((p, idx) => ({
      label: p,
      path: parts.slice(0, idx + 1).join("/"),
    }));
  }, [fsDir]);

  const hostSummaryText = server
    ? `${server.system}, ${server.hostname} (${server.arch})`
    : "PocketNode Host";

  return (
    <>
      <AppShell
        theme={APP_THEMES.admin}
        mode="admin"
        subtitle="Admin Panel"
        logo={<CloudLogo className="w-8 h-8" />}
        onBrandClick={() => setActiveNav("Dashboard")}
        navItems={ADMIN_NAV}
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        secondaryLinks={[
          { label: "Cloud Drive", path: "/vault", icon: Folder, accentColor: APP_THEMES.cloud.accent },
          { label: "Music Player", path: "/music", icon: Music, accentColor: APP_THEMES.music.accent },
        ]}
        storage={storage}
        showSettingsFooter={false}
        adminFooter={
          <div className="space-y-1 text-left">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#201F1E]">
              <Wifi className="w-4 h-4 text-[#16A34A] shrink-0" />
              <span>Server Online</span>
            </div>
            <div className="text-[12px] text-slate-500 font-mono">
              Uptime: {server ? formatUptime(server.uptime_seconds) : "-"}
            </div>
          </div>
        }
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search in admin panel..."
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        serverInfo={server}
        bottomReserveClass="pb-24 md:pb-8"
        pageKey={activeNav}
        fitMenu
      >
        <div className="space-y-6">
          {/* Page Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-black/[0.06] pb-6">
            <div className="space-y-2 text-left max-w-[68ch]">
              <h1 className="text-[clamp(1.5rem,2.5vw,2rem)] font-semibold tracking-[-0.02em] text-[#242424]">
                {activeNav}
              </h1>
              <p className="text-[14px] text-[#616161]">
                {activeNav === "Dashboard"
                  ? "Your PocketNode server overview"
                  : `Manage PocketNode ${activeNav.toLowerCase()}`}
              </p>
            </div>

            <div className="flex items-center gap-2 text-left self-start sm:self-auto bg-[#F5F5F5] rounded-md px-4 py-2 min-h-10">
              <Wifi className="w-4 h-4 text-[#16A34A] shrink-0" />
              <div className="space-y-1">
                <div className="text-[13px] font-semibold text-[#242424] leading-none">Online</div>
                <div className="text-[12px] text-[#616161] font-mono leading-none">
                  {hostSummaryText}
                </div>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="surface-grouped rounded-md p-2">
              <SkeletonRows rows={5} label="Loading server telemetry" />
            </div>
          ) : activeNav === "Dashboard" ? (
            /* 4-col mobile, 8-col tablet split, 12-col desktop */
            <div className="grid grid-cols-4 md:grid-cols-8 lg:grid-cols-12 gap-6 items-start">
              {/* Primary Column */}
              <div className="col-span-4 md:col-span-5 lg:col-span-8 space-y-6">
                {/* Key Metrics Strip */}
                <section className="surface-grouped rounded-md p-6">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 text-left">
                    <div className="space-y-2">
                      <div className="text-[13px] font-medium text-[#616161]">Total Users</div>
                      <div className="text-[28px] font-semibold font-mono tabular-nums text-[#242424] leading-none">
                        {totalUsersCount}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="text-[13px] font-medium text-[#616161]">Music Files</div>
                      <div className="text-[28px] font-semibold font-mono tabular-nums text-[#242424] leading-none">
                        {musicCount}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="text-[13px] font-medium text-[#616161]">Files and Media</div>
                      <div className="text-[28px] font-semibold font-mono tabular-nums text-[#242424] leading-none">
                        {otherFilesCount}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="text-[13px] font-medium text-[#616161]">Storage Used</div>
                      <div className="text-[28px] font-semibold font-mono tabular-nums text-[#0F6CBD] leading-none">
                        {storagePct}%
                      </div>
                    </div>
                  </div>
                </section>

                {/* Services Status */}
                <section className="surface-grouped rounded-md p-6 space-y-4 text-left">
                  <h2 className="text-[16px] font-semibold text-[#242424]">Services Status</h2>

                  <div className="divide-y divide-black/[0.06]">
                    <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-4 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-md bg-[#0F6CBD]/10 flex items-center justify-center text-[#0F6CBD] shrink-0">
                          <Music className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="text-[15px] font-semibold text-[#242424] truncate">
                            Music and Media Indexer
                          </div>
                          <div className="text-[13px] text-[#616161] truncate">
                            {library?.index?.scanning ? "Scanning files..." : "PocketNode Index"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="flex items-center gap-2 text-[13px] font-medium text-[#242424]">
                          <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                          <span className="font-mono">{library?.total || 0} indexed</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleTriggerScan}
                          className="btn-secondary text-[#0F6CBD]"
                        >
                          Rescan
                        </button>
                      </div>
                    </div>

                    <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-4 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-md bg-[#0F6CBD]/10 flex items-center justify-center text-[#0F6CBD] shrink-0">
                          <Cloud className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="text-[15px] font-semibold text-[#242424] truncate">
                            Cloud Drive and Cache
                          </div>
                          <div className="text-[13px] text-[#616161] truncate">
                            FFmpeg: {server?.ffmpeg ? "Available" : "Direct stream"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="flex items-center gap-2 text-[13px] font-medium text-[#242424]">
                          <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                          <span>Running</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleClearThumbs}
                          className="btn-secondary text-[#0F6CBD]"
                        >
                          Clear Cache
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* User Access Policy Control (Apple/Windows System Settings Switch Rows) */}
                <section className="surface-grouped rounded-md p-6 space-y-6 text-left">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-2 max-w-[68ch]">
                      <h2 className="text-[16px] font-semibold text-[#242424]">
                        User Access Policy (Cloud and Music)
                      </h2>
                      <p className="text-[14px] text-[#616161]">
                        Standard users have full Drive access by default. Music Player remains read and download only for standard users.
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#F5F5F5] text-[#242424] text-[12px] font-semibold self-start sm:self-auto shrink-0">
                      <Lock className="w-4 h-4 text-[#0F6CBD]" />
                      <span>Music: Read-Only</span>
                    </span>
                  </div>

                  <div className="divide-y divide-black/[0.06] border-t border-black/[0.06]">
                    {[
                      {
                        key: "read",
                        title: "Read",
                        desc: "Browse folders, preview, and download files",
                        icon: Eye,
                      },
                      {
                        key: "write",
                        title: "Write",
                        desc: "Upload new files and create folders",
                        icon: FilePlus2,
                      },
                      {
                        key: "update",
                        title: "Update",
                        desc: "Rename, move, star, and delete items",
                        icon: Pencil,
                      },
                    ].map((perm) => {
                      const Icon = perm.icon;
                      const active = Boolean(overview?.cloud_policy?.[perm.key]);
                      return (
                        <div
                          key={perm.key}
                          className="py-4 flex items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-4 min-w-0">
                            <div
                              className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 ${
                                active
                                  ? "bg-[#0F6CBD]/10 text-[#0F6CBD]"
                                  : "bg-[#F5F5F5] text-[#616161]"
                              }`}
                            >
                              <Icon className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 space-y-1">
                              <div className="text-[15px] font-semibold text-[#242424]">
                                {perm.title}
                              </div>
                              <div className="text-[13px] text-[#616161]">{perm.desc}</div>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={active}
                            aria-label={`${perm.title} permission`}
                            onClick={() => handleToggleCloudPolicy(perm.key)}
                            className="min-h-10 px-2 flex items-center gap-2 cursor-pointer shrink-0 rounded-md hover:bg-[#F5F5F5] transition-colors"
                          >
                            <span className="text-[13px] font-medium text-[#616161]">
                              {active ? "Allowed" : "Off"}
                            </span>
                            <span
                              className={`w-12 h-7 rounded-full p-1 transition-colors flex items-center ${
                                active ? "bg-[#0F6CBD] justify-end" : "bg-black/[0.16] justify-start"
                              }`}
                            >
                              <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>

              {/* Detail / Telemetry Column (Tablet md:col-span-3, Desktop lg:col-span-4) */}
              <aside className="col-span-4 md:col-span-3 lg:col-span-4 space-y-6 text-left">
                {/* Storage Usage Donut */}
                <section className="surface-grouped rounded-md p-6 space-y-6">
                  <h2 className="text-[16px] font-semibold text-[#242424]">Storage Usage</h2>

                  <div className="flex flex-col sm:flex-row md:flex-col xl:flex-row items-center gap-6">
                    <div className="relative w-36 h-36 shrink-0">
                      <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                        <circle
                          cx="60"
                          cy="60"
                          r="48"
                          fill="none"
                          stroke="#E5E5EA"
                          strokeWidth="12"
                        />
                        <circle
                          cx="60"
                          cy="60"
                          r="48"
                          fill="none"
                          stroke="#0F6CBD"
                          strokeWidth="12"
                          strokeDasharray={donutCircumference}
                          strokeDashoffset={donutOffset}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-[22px] font-semibold font-mono text-[#242424] leading-tight">
                          {storagePct}%
                        </span>
                        <span className="text-[12px] text-[#616161] font-medium">Used</span>
                      </div>
                    </div>

                    <div className="space-y-4 w-full">
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-[14px] text-[#616161] font-medium">Used</span>
                        <span className="text-[14px] font-mono font-semibold text-[#242424]">
                          {storage ? formatStorageGb(storage.used_bytes) : "-"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="text-[14px] text-[#616161] font-medium">Free</span>
                        <span className="text-[14px] font-mono font-semibold text-[#242424]">
                          {storage ? formatStorageGb(storage.free_bytes) : "-"}
                        </span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Server Details */}
                <section className="surface-grouped rounded-md p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[16px] font-semibold text-[#242424]">Server Details</h2>
                    <button
                      type="button"
                      onClick={loadAdminData}
                      className="min-h-10 px-4 rounded-md text-[14px] font-semibold text-[#0F6CBD] hover:bg-[#0F6CBD]/10 cursor-pointer transition-colors"
                    >
                      Refresh
                    </button>
                  </div>

                  <div className="space-y-4 text-[14px] border-t border-black/[0.06] pt-4">
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-[#616161] shrink-0">Media Root</span>
                      <span className="text-[#242424] font-mono text-[12px] truncate min-w-0 flex-1 text-right">
                        {storage?.media_root || "-"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-[#616161] shrink-0">Primary Admin</span>
                      <span className="text-[#242424] font-medium truncate min-w-0 text-right">
                        {overview?.primary_admin || user}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-[#616161] shrink-0">Port and Version</span>
                      <span className="text-[#242424] font-mono text-[13px] truncate min-w-0 text-right">
                        :{server?.port || 8080} ({server?.version || "dev"})
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-[#616161] shrink-0">Public Registration</span>
                      <span className="text-[#242424] font-medium shrink-0">
                        {server?.allow_registration ? "Enabled" : "Disabled"}
                      </span>
                    </div>
                  </div>
                </section>

                {/* Quick Actions */}
                <section className="surface-grouped rounded-md p-6 space-y-4">
                  <h2 className="text-[16px] font-semibold text-[#242424]">Quick Actions</h2>

                  <div className="divide-y divide-black/[0.06]">
                    {[
                      { label: "Cloud Drive", icon: Folder, onClick: () => navigate("/vault") },
                      { label: "Music Player", icon: Music, onClick: () => navigate("/music") },
                      { label: "Manage Users", icon: Users, onClick: () => setActiveNav("Users") },
                      { label: "Settings", icon: Settings, onClick: () => setActiveNav("Settings") },
                    ].map((action) => {
                      const Icon = action.icon;
                      return (
                        <button
                          key={action.label}
                          type="button"
                          onClick={action.onClick}
                          className="w-full min-h-10 px-2 rounded-md hover:bg-[#F5F5F5] flex items-center justify-between gap-2 transition-colors cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-2">
                            <Icon className="w-4 h-4 text-[#0F6CBD]" />
                            <span className="text-[14px] font-medium text-[#242424]">
                              {action.label}
                            </span>
                          </div>
                          <ChevronRight className="w-4 h-4 text-[#616161]" />
                        </button>
                      );
                    })}
                  </div>
                </section>
              </aside>
            </div>
          ) : activeNav === "Users" ? (
            <div className="surface-grouped rounded-md overflow-hidden text-left">
              <div className="p-6 border-b border-black/[0.06] space-y-2">
                <h2 className="text-[18px] font-semibold text-[#242424]">Registered Accounts</h2>
                <p className="text-[14px] text-[#616161]">
                  Primary .env admin: <span className="font-mono font-medium text-[#242424]">{overview?.primary_admin}</span>
                </p>
              </div>
              {usersList.length === 0 ? (
                <div className="p-6 text-left text-[#616161] text-[14px]">
                  No additional registered users yet.
                </div>
              ) : (
                <div className="divide-y divide-black/[0.06]">
                  {usersList.map((u) => (
                    <div
                      key={u.username}
                      className="p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-full bg-[#0F6CBD]/10 text-[#0F6CBD] font-semibold flex items-center justify-center shrink-0">
                          {u.username.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="text-[15px] font-semibold text-[#242424] truncate">
                            {u.username}
                          </div>
                          <div className="text-[13px] text-[#616161]">Role: {u.role}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleRole(u)}
                          className="btn-secondary text-[13px]"
                        >
                          Make {u.role === "admin" ? "User" : "Admin"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmTarget({ kind: "user", item: u })}
                          className="btn-danger text-[13px]"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeNav === "Music & Library" ? (
            <div className="space-y-6 text-left">
              <div className="surface-grouped rounded-md p-6">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
                  {[
                    { label: "Audio Tracks", value: counts.audio || 0 },
                    { label: "Images", value: counts.image || 0 },
                    { label: "Videos", value: counts.video || 0 },
                    { label: "Documents", value: counts.file || 0 },
                  ].map((c) => (
                    <div key={c.label} className="space-y-2">
                      <div className="text-[28px] font-semibold font-mono tabular-nums text-[#242424] leading-none">
                        {c.value}
                      </div>
                      <div className="text-[13px] text-[#616161]">{c.label}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="surface-grouped rounded-md p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-2 max-w-[68ch]">
                  <h3 className="text-[16px] font-semibold text-[#242424]">Index and Thumbnails</h3>
                  <p className="text-[14px] text-[#616161] font-mono">
                    {library?.total || 0} indexed items, {formatBytes(library?.total_size || 0)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleTriggerScan}
                    className="btn-primary"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Rescan Library</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearThumbs}
                    className="btn-secondary"
                  >
                    <Trash2 className="w-4 h-4 text-[#616161]" />
                    <span>Clear Thumbs</span>
                  </button>
                </div>
              </div>
            </div>
          ) : activeNav === "Storage" ? (
            <div className="space-y-6 text-left">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="inline-flex items-center gap-2 bg-[#F5F5F5] p-1 rounded-md">
                  <button
                    type="button"
                    onClick={() => {
                      setFsScope("media");
                      setFsDir("");
                    }}
                    className={`h-12 px-4 rounded-lg text-[14px] font-semibold cursor-pointer transition-all ${
                      fsScope === "media"
                        ? "bg-white text-[#0F6CBD] shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                        : "text-[#616161] hover:text-[#242424]"
                    }`}
                  >
                    Media Root
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFsScope("mobile");
                      setFsDir("");
                    }}
                    className={`h-12 px-4 rounded-lg text-[14px] font-semibold cursor-pointer transition-all ${
                      fsScope === "mobile"
                        ? "bg-white text-[#0F6CBD] shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                        : "text-[#616161] hover:text-[#242424]"
                    }`}
                  >
                    Mobile Root
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={uploadRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={handleFsUpload}
                  />
                  <button
                    type="button"
                    onClick={() => uploadRef.current?.click()}
                    className="btn-primary"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Upload</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMkdirOpen(true)}
                    className="btn-secondary"
                  >
                    <FolderPlus className="w-4 h-4 text-[#616161]" />
                    <span>New Folder</span>
                  </button>
                </div>
              </div>

              {fsBreadcrumbs.length > 0 && (
                <div className="flex items-center flex-wrap gap-2 text-[14px] text-[#616161]">
                  <button
                    type="button"
                    onClick={() => setFsDir("")}
                    className="min-h-10 px-2 rounded-md hover:text-[#0F6CBD] hover:bg-[#0F6CBD]/10 cursor-pointer"
                  >
                    Root
                  </button>
                  {fsBreadcrumbs.map((b) => (
                    <React.Fragment key={b.path}>
                      <ChevronRight className="w-4 h-4 text-[#616161]" />
                      <button
                        type="button"
                        onClick={() => setFsDir(b.path)}
                        className="min-h-10 px-2 rounded-md hover:text-[#0F6CBD] hover:bg-[#0F6CBD]/10 cursor-pointer"
                      >
                        {b.label}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              )}

              <div className="surface-grouped rounded-md divide-y divide-black/[0.06]">
                {fsLoading ? (
                  <div className="p-6 text-left text-[#616161] text-[14px]">Loading...</div>
                ) : filteredFsItems.length === 0 ? (
                  <div className="p-6 text-left text-[#616161] text-[14px]">
                    Directory is empty.
                  </div>
                ) : (
                  filteredFsItems.map((item) => (
                    <div
                      key={`${item.isDir ? "d" : "f"}-${item.path}`}
                      onClick={() => item.isDir && setFsDir(item.path)}
                      className={`px-4 py-2 min-h-11 flex items-center justify-between gap-4 ${
                        item.isDir ? "hover:bg-[#F5F5F5] cursor-pointer" : ""
                      }`}
                    >
                      <div className="flex items-center gap-4 min-w-0 flex-1">
                        <FileTypeIcon file={item} />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-[14px] font-medium text-[#242424] truncate">
                            {item.name}
                          </div>
                          <div className="text-[12px] text-[#616161] truncate">
                            {item.isDir
                              ? "Folder"
                              : `${formatBytes(item.size)}, ${formatRelativeTime(item.modified)}`}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmTarget({ kind: "fs", item });
                        }}
                        className="w-10 h-10 rounded-md text-[#616161] hover:text-red-600 hover:bg-red-50 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                        title="Delete"
                        aria-label={`Delete ${item.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="max-w-[68ch] space-y-6 text-left">
              <form
                onSubmit={handlePublish}
                className="surface-grouped rounded-md p-6 space-y-4"
              >
                <div className="flex items-start gap-4">
                  <Server className="w-5 h-5 text-[#0F6CBD] shrink-0 mt-1" />
                  <div className="min-w-0 space-y-2">
                    <h3 className="text-[16px] font-semibold text-[#242424]">
                      Publish Server URL
                    </h3>
                    <p className="text-[14px] text-[#616161]">
                      Update `public/config.js` and configured Gist discovery URL
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={publishUrl}
                    onChange={(e) => setPublishUrl(e.target.value)}
                    placeholder="https://your-tunnel.trycloudflare.com"
                    className="input-modern flex-1"
                  />
                  <button
                    type="submit"
                    disabled={publishing}
                    className="btn-primary w-full sm:w-auto px-6 shrink-0"
                  >
                    {publishing ? "Publishing..." : "Publish"}
                  </button>
                </div>
              </form>

              <div className="surface-grouped rounded-md p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <BookOpen className="w-5 h-5 text-[#0F6CBD] shrink-0 mt-1" />
                  <div className="min-w-0 space-y-1">
                    <div className="text-[15px] font-semibold text-[#242424]">
                      Offline Admin Guide
                    </div>
                    <div className="text-[14px] text-[#616161]">
                      Termux, LAN, and hotspot troubleshooting guide
                    </div>
                  </div>
                </div>
                <a
                  href="/admin-guide.html"
                  className="btn-secondary shrink-0"
                >
                  Open Guide
                </a>
              </div>
            </div>
          )}
        </div>
      </AppShell>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={
          confirmTarget?.kind === "user"
            ? `Delete user "${confirmTarget.item.username}"?`
            : confirmTarget
            ? `Delete "${confirmTarget.item.name}"?`
            : ""
        }
        description={
          confirmTarget?.kind === "user"
            ? "This permanently removes the account and signs that user out everywhere. This cannot be undone."
            : "This permanently deletes the item from the server filesystem. This cannot be undone."
        }
        confirmLabel="Delete"
        busy={confirmBusy}
        onConfirm={handleConfirmAction}
        onClose={() => setConfirmTarget(null)}
      />
      <PromptDialog
        open={mkdirOpen}
        title="New folder"
        label="Folder name"
        placeholder="e.g. Archive 2026"
        confirmLabel="Create folder"
        busy={mkdirBusy}
        onSubmit={handleFsMkdir}
        onClose={() => setMkdirOpen(false)}
      />

      {/* ==================== MOBILE BOTTOM NAV (< md) ==================== */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E0E0E0] px-4 pt-2 pb-safe"
      >
        <div className="grid grid-cols-5 gap-2 items-center max-w-md mx-auto">
          {[
            { id: "Dashboard", label: "Overview", icon: Home },
            { id: "Users", label: "Users", icon: Users },
            { id: "Music & Library", label: "Library", icon: Music },
            { id: "Storage", label: "Storage", icon: HardDrive },
            { id: "Settings", label: "Settings", icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => setActiveNav(item.id)}
                className={`min-h-10 flex flex-col items-center justify-center gap-1 px-1 transition-colors cursor-pointer ${
                  active ? "text-[#0F6CBD]" : "text-[#616161] hover:text-[#242424]"
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className={`text-[11px] leading-none truncate max-w-full ${active ? "font-semibold" : "font-medium"}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
