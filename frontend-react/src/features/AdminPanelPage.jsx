import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  Cloud,
  Eye,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Home,
  Lock,
  Menu,
  Music,
  Pencil,
  RefreshCw,
  Search,
  Server,
  Settings,
  Shield,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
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

  // Admin FS browser state
  const [fsScope, setFsScope] = useState("media");
  const [fsDir, setFsDir] = useState("");
  const [fsFolders, setFsFolders] = useState([]);
  const [fsFiles, setFsFiles] = useState([]);
  const [fsLoading, setFsLoading] = useState(false);

  const [publishUrl, setPublishUrl] = useState("");
  const [publishing, setPublishing] = useState(false);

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
    if (!window.confirm(`Delete user "${targetUser.username}"?`)) return;
    try {
      await apiJson("/api/admin/users/delete", {
        method: "POST",
        body: JSON.stringify({ username: targetUser.username }),
      });
      showToast(`Deleted user ${targetUser.username}`, "success");
      loadAdminData();
    } catch (err) {
      showToast(err.message || "Delete user failed", "error");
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

  const handleFsMkdir = async () => {
    const name = window.prompt("New folder name:");
    if (!name || !name.trim()) return;
    try {
      await apiJson("/api/admin/fs/mkdir", {
        method: "POST",
        body: JSON.stringify({ scope: fsScope, dir: fsDir, name: name.trim() }),
      });
      showToast(`Created folder "${name.trim()}"`, "success");
      loadFs(fsScope, fsDir);
    } catch (err) {
      showToast(err.message || "Create folder failed", "error");
    }
  };

  const handleFsDelete = async (item) => {
    if (!window.confirm(`Delete "${item.name}"?`)) return;
    try {
      await apiJson("/api/admin/fs/delete", {
        method: "POST",
        body: JSON.stringify({ scope: fsScope, path: item.path }),
      });
      showToast(`Deleted "${item.name}"`, "success");
      loadFs(fsScope, fsDir);
    } catch (err) {
      showToast(err.message || "Delete failed", "error");
    }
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
  const donutCircumference = 2 * Math.PI * 48; // ~301.59
  const donutOffset = donutCircumference * (1 - storagePct / 100);

  const musicCount = counts.audio || 0;
  const otherFilesCount = (counts.image || 0) + (counts.video || 0) + (counts.file || 0);
  const totalUsersCount = (overview?.users?.length || 0) + 1; // + primary .env admin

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

  return (
    <AppShell
      theme={APP_THEMES.admin}
      mode="admin"
      subtitle="Admin Panel"
      logo={<CloudLogo className="w-9 h-9" />}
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
        <div className="px-2 py-1">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-gray-800">
            <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A] inline-block" />
            <span>Server Online</span>
          </div>
          <div className="text-[11.5px] text-gray-500 pl-4 mt-0.5">
            Uptime: {server ? formatUptime(server.uptime_seconds) : "—"}
          </div>
        </div>
      }
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search in admin panel..."
      sidebarOpen={sidebarOpen}
      setSidebarOpen={setSidebarOpen}
      serverInfo={server}
    >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-7">
            <div>
              <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-gray-900">
                {activeNav}
              </h1>
              <p className="text-[14.5px] text-gray-500 mt-0.5">
                {activeNav === "Dashboard"
                  ? "Your PocketNode server overview"
                  : `Manage PocketNode ${activeNav.toLowerCase()}`}
              </p>
            </div>

            <div className="bg-white/75 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl px-4 py-2.5 self-start sm:self-auto">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-gray-900">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
                <span>Online</span>
              </div>
              <div className="text-[12px] text-gray-500 mt-0.5">
                {server
                  ? `${server.system} · ${server.hostname} (${server.arch})`
                  : "PocketNode Host"}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="py-16 text-center text-[14px] text-gray-500">
              Loading server telemetry...
            </div>
          ) : activeNav === "Dashboard" ? (
            <>
              {/* Row 1: 4 Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5 mb-6">
                <div className="bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-5 flex items-center gap-4 hover:border-gray-300/80 transition-colors">
                  <div className="w-12 h-12 rounded-xl bg-blue-50/70 flex items-center justify-center text-[#0066FF] shrink-0">
                    <Users className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-[26px] font-bold text-gray-900 leading-none">
                      {totalUsersCount}
                    </div>
                    <div className="text-[13px] font-medium text-gray-500 mt-1.5">Total Users</div>
                  </div>
                </div>

                <div className="bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-5 flex items-center gap-4 hover:border-gray-300/80 transition-colors">
                  <div className="w-12 h-12 rounded-xl bg-blue-50/70 flex items-center justify-center text-[#0066FF] shrink-0">
                    <Music className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-[26px] font-bold text-gray-900 leading-none">
                      {musicCount}
                    </div>
                    <div className="text-[13px] font-medium text-gray-500 mt-1.5">Music Files</div>
                  </div>
                </div>

                <div className="bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-5 flex items-center gap-4 hover:border-gray-300/80 transition-colors">
                  <div className="w-12 h-12 rounded-xl bg-blue-50/70 flex items-center justify-center text-[#0066FF] shrink-0">
                    <FileText className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="text-[26px] font-bold text-gray-900 leading-none">
                      {otherFilesCount}
                    </div>
                    <div className="text-[13px] font-medium text-gray-500 mt-1.5">
                      Files &amp; Media
                    </div>
                  </div>
                </div>

                <div className="bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-5 flex flex-col justify-between hover:border-gray-300/80 transition-colors">
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-blue-50/70 flex items-center justify-center text-[#0066FF] shrink-0">
                      <HardDrive className="w-6 h-6" />
                    </div>
                    <div>
                      <div className="text-[24px] font-bold text-gray-900 leading-none">
                        {storagePct}%
                      </div>
                      <div className="text-[12.5px] font-medium text-gray-500 mt-1">
                        Storage Used
                      </div>
                    </div>
                  </div>
                  <div className="w-full h-2 bg-gray-200/90 rounded-full overflow-hidden mt-3.5">
                    <div
                      className="h-full bg-[#0066FF] rounded-full"
                      style={{ width: `${storagePct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Row 2: Storage Usage Donut + Services Status */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
                <div className="lg:col-span-5 bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-6 flex flex-col justify-between">
                  <h2 className="text-[17px] font-semibold text-gray-900 mb-4">Storage Usage</h2>

                  <div className="flex flex-col sm:flex-row items-center justify-center gap-8 my-auto py-2">
                    <div className="relative w-40 h-40 shrink-0">
                      <svg className="w-full h-full -rotate-90" viewBox="0 0 120 120">
                        <circle
                          cx="60"
                          cy="60"
                          r="48"
                          fill="none"
                          stroke="#E5E9F0"
                          strokeWidth="13"
                        />
                        <circle
                          cx="60"
                          cy="60"
                          r="48"
                          fill="none"
                          stroke="#0066FF"
                          strokeWidth="13"
                          strokeDasharray={donutCircumference}
                          strokeDashoffset={donutOffset}
                          strokeLinecap="butt"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-[24px] font-bold text-gray-900 leading-tight">
                          {storagePct}%
                        </span>
                        <span className="text-[13px] text-gray-500 font-medium">Used</span>
                      </div>
                    </div>

                    <div className="space-y-4 w-full sm:w-auto min-w-[140px]">
                      <div className="flex items-center justify-between gap-6">
                        <div className="flex items-center gap-2.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#0066FF]" />
                          <span className="text-[14px] text-gray-700 font-medium">Used</span>
                        </div>
                        <span className="text-[14px] font-semibold text-gray-900">
                          {storage ? formatStorageGb(storage.used_bytes) : "—"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-6">
                        <div className="flex items-center gap-2.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-gray-300" />
                          <span className="text-[14px] text-gray-700 font-medium">Free</span>
                        </div>
                        <span className="text-[14px] font-semibold text-gray-900">
                          {storage ? formatStorageGb(storage.free_bytes) : "—"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-4 sm:p-6 flex flex-col justify-between">
                  <h2 className="text-[17px] font-semibold text-gray-900 mb-4">Services Status</h2>

                  <div className="divide-y divide-gray-200/80">
                    <div className="py-4 first:pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                      <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-xl bg-blue-50/70 flex items-center justify-center text-[#0066FF] shrink-0">
                          <Music className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[15px] font-semibold text-gray-900 truncate">
                            Music &amp; Media Indexer
                          </div>
                          <div className="text-[13px] text-gray-500 truncate">
                            {library?.index?.scanning ? "Scanning files..." : "PocketNode Index"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-4 shrink-0">
                        <div className="flex items-center gap-2 text-[13.5px] sm:text-[14px] font-medium text-gray-800">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
                          <span>{library?.total || 0} indexed</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleTriggerScan}
                          className="px-3.5 sm:px-4 py-1.5 rounded-lg border border-[#0066FF]/40 text-[#0066FF] hover:bg-blue-50 text-[13px] sm:text-[13.5px] font-medium transition-colors cursor-pointer"
                        >
                          Rescan
                        </button>
                      </div>
                    </div>

                    <div className="py-4 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
                      <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-xl bg-blue-50/70 flex items-center justify-center text-[#0066FF] shrink-0">
                          <Cloud className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[15px] font-semibold text-gray-900 truncate">
                            Cloud Drive &amp; Cache
                          </div>
                          <div className="text-[13px] text-gray-500 truncate">
                            FFmpeg: {server?.ffmpeg ? "Available" : "Direct stream"}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-4 shrink-0">
                        <div className="flex items-center gap-2 text-[13.5px] sm:text-[14px] font-medium text-gray-800">
                          <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
                          <span>Running</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleClearThumbs}
                          className="px-3.5 sm:px-4 py-1.5 rounded-lg border border-[#0066FF]/40 text-[#0066FF] hover:bg-blue-50 text-[13px] sm:text-[13.5px] font-medium transition-colors cursor-pointer"
                        >
                          Clear Cache
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 3: Server Summary + Quick Actions */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-4 sm:p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-[17px] font-semibold text-gray-900">Server Details</h2>
                    <button
                      type="button"
                      onClick={loadAdminData}
                      className="inline-flex items-center gap-1 text-[13.5px] font-medium text-[#0066FF] hover:underline cursor-pointer"
                    >
                      <span>Refresh</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-3.5 text-[14px]">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-gray-500 shrink-0">Media Root</span>
                      <span className="text-gray-800 font-mono text-[12.5px] truncate min-w-0 flex-1 text-right">
                        {storage?.media_root || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-gray-500 shrink-0">Primary Admin</span>
                      <span className="text-gray-800 font-medium truncate min-w-0 text-right">
                        {overview?.primary_admin || user}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-gray-500 shrink-0">Port / Version</span>
                      <span className="text-gray-800 font-medium truncate min-w-0 text-right">
                        :{server?.port || 8080} · {server?.version || "dev"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-gray-500 shrink-0">Public Registration</span>
                      <span className="text-gray-800 font-medium shrink-0">
                        {server?.allow_registration ? "Enabled" : "Disabled"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-6 flex flex-col justify-between">
                  <h2 className="text-[17px] font-semibold text-gray-900 mb-4">Quick Actions</h2>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-2 my-auto">
                    <button
                      type="button"
                      onClick={() => navigate("/vault")}
                      className="flex flex-col items-center justify-center gap-2.5 py-4 px-2 hover:bg-gray-50 rounded-xl transition-colors cursor-pointer group"
                    >
                      <Folder className="w-6 h-6 text-[#0066FF] group-hover:scale-110 transition-transform" />
                      <span className="text-[13px] font-medium text-gray-800 text-center">
                        Cloud Drive
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate("/music")}
                      className="flex flex-col items-center justify-center gap-2.5 py-4 px-2 hover:bg-gray-50 rounded-xl transition-colors cursor-pointer group"
                    >
                      <Music className="w-6 h-6 text-[#0066FF] group-hover:scale-110 transition-transform" />
                      <span className="text-[13px] font-medium text-gray-800 text-center">
                        Music Player
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveNav("Users")}
                      className="flex flex-col items-center justify-center gap-2.5 py-4 px-2 hover:bg-gray-50 rounded-xl transition-colors cursor-pointer group"
                    >
                      <Users className="w-6 h-6 text-[#0066FF] group-hover:scale-110 transition-transform" />
                      <span className="text-[13px] font-medium text-gray-800 text-center">
                        Manage Users
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveNav("Settings")}
                      className="flex flex-col items-center justify-center gap-2.5 py-4 px-2 hover:bg-gray-50 rounded-xl transition-colors cursor-pointer group"
                    >
                      <Settings className="w-6 h-6 text-[#0066FF] group-hover:scale-110 transition-transform" />
                      <span className="text-[13px] font-medium text-gray-800 text-center">
                        Settings
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Row 4: User Access Policy Control */}
              <div className="mt-6 bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-4 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
                  <div>
                    <h2 className="text-[17px] font-semibold text-gray-900">
                      User Access Policy (Cloud &amp; Music)
                    </h2>
                    <p className="text-[13px] text-gray-500 mt-0.5">
                      Standard users have full Drive access by default. Only Music Player stays Read &amp; Download only for users.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-[12px] font-semibold self-start sm:self-auto">
                    <Lock className="w-3.5 h-3.5 text-[#0066FF]" />
                    <span>Music: Read-Only</span>
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    {
                      key: "read",
                      title: "Read",
                      desc: "Browse folders, preview & download files",
                      icon: Eye,
                    },
                    {
                      key: "write",
                      title: "Write",
                      desc: "Upload new files & create folders",
                      icon: FilePlus2,
                    },
                    {
                      key: "update",
                      title: "Update",
                      desc: "Rename, move, star & delete items",
                      icon: Pencil,
                    },
                  ].map((perm) => {
                    const Icon = perm.icon;
                    const active = Boolean(overview?.cloud_policy?.[perm.key]);
                    return (
                      <button
                        key={perm.key}
                        type="button"
                        onClick={() => handleToggleCloudPolicy(perm.key)}
                        className={`text-left rounded-2xl border p-4 flex items-center justify-between gap-3 transition-all cursor-pointer ${
                          active
                            ? "border-[#0066FF]/40 bg-[#E5F0FF]/40"
                            : "border-gray-200/80 bg-[#F8FAFC] hover:border-gray-300"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                              active
                                ? "bg-[#0066FF] text-white"
                                : "bg-gray-200/80 text-gray-500"
                            }`}
                          >
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[14.5px] font-semibold text-gray-900">
                              {perm.title}
                            </div>
                            <div className="text-[12px] text-gray-500 leading-snug">{perm.desc}</div>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold shrink-0 ${
                            active
                              ? "bg-[#16A34A]/15 text-[#16A34A]"
                              : "bg-gray-200 text-gray-600"
                          }`}
                        >
                          {active ? "Allowed" : "Off"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : activeNav === "Users" ? (
            <div className="bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-gray-100 flex items-center justify-between">
                <div className="min-w-0">
                  <h2 className="text-[17px] font-semibold text-gray-900">Registered Accounts</h2>
                  <p className="text-[13px] text-gray-500 truncate">
                    Primary .env admin: <span className="font-medium">{overview?.primary_admin}</span>
                  </p>
                </div>
              </div>
              {usersList.length === 0 ? (
                <div className="p-10 text-center text-gray-500 text-[14px]">
                  No additional registered users yet.
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {usersList.map((u) => (
                    <div
                      key={u.username}
                      className="px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-9 h-9 rounded-full bg-[#E5F0FF] text-[#0066FF] font-semibold flex items-center justify-center shrink-0">
                          {u.username.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[14.5px] font-semibold text-gray-900 truncate">
                            {u.username}
                          </div>
                          <div className="text-[12px] text-gray-500">Role: {u.role}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleRole(u)}
                          className="px-3.5 py-1.5 rounded-lg border border-gray-200 text-[13px] font-medium text-gray-700 hover:bg-gray-50 cursor-pointer"
                        >
                          Make {u.role === "admin" ? "User" : "Admin"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u)}
                          className="px-3.5 py-1.5 rounded-lg border border-red-200 text-[13px] font-medium text-red-600 hover:bg-red-50 cursor-pointer"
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
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: "Audio Tracks", value: counts.audio || 0 },
                  { label: "Images", value: counts.image || 0 },
                  { label: "Videos", value: counts.video || 0 },
                  { label: "Documents", value: counts.file || 0 },
                ].map((c) => (
                  <div
                    key={c.label}
                    className="bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-5"
                  >
                    <div className="text-[24px] font-bold text-gray-900">{c.value}</div>
                    <div className="text-[13px] text-gray-500 mt-1">{c.label}</div>
                  </div>
                ))}
              </div>

              <div className="bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-[16px] font-semibold text-gray-900">Index &amp; Thumbnails</h3>
                  <p className="text-[13px] text-gray-500 mt-0.5">
                    {library?.total || 0} indexed items · {formatBytes(library?.total_size || 0)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={handleTriggerScan}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0B0F19] via-[#0052CC] to-[#0066FF] hover:opacity-95 text-white shadow-sm shadow-blue-600/20 text-[13.5px] font-medium cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Rescan Library</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearThumbs}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-700 text-[13.5px] font-medium cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Clear Thumbs</span>
                  </button>
                </div>
              </div>
            </div>
          ) : activeNav === "Storage" ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 bg-[#F1F3F6] p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setFsScope("media");
                      setFsDir("");
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold cursor-pointer ${
                      fsScope === "media" ? "bg-white text-[#0066FF] shadow-xs" : "text-gray-600"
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
                    className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold cursor-pointer ${
                      fsScope === "mobile" ? "bg-white text-[#0066FF] shadow-xs" : "text-gray-600"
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
                    className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl bg-gradient-to-r from-[#0B0F19] via-[#0052CC] to-[#0066FF] hover:opacity-95 text-white shadow-sm shadow-blue-600/20 text-[13px] sm:text-[13.5px] font-medium cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Upload</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleFsMkdir}
                    className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl border border-gray-200 hover:bg-gray-50 text-gray-800 text-[13px] sm:text-[13.5px] font-medium cursor-pointer"
                  >
                    <FolderPlus className="w-4 h-4" />
                    <span>New Folder</span>
                  </button>
                </div>
              </div>

              {fsBreadcrumbs.length > 0 && (
                <div className="flex items-center flex-wrap gap-1 text-sm text-gray-500">
                  <button
                    type="button"
                    onClick={() => setFsDir("")}
                    className="hover:text-[#0066FF] cursor-pointer px-1.5 py-0.5 rounded hover:bg-blue-50"
                  >
                    Root
                  </button>
                  {fsBreadcrumbs.map((b) => (
                    <React.Fragment key={b.path}>
                      <ChevronRight className="w-3.5 h-3.5 text-gray-400" />
                      <button
                        type="button"
                        onClick={() => setFsDir(b.path)}
                        className="hover:text-[#0066FF] cursor-pointer px-1.5 py-0.5 rounded hover:bg-blue-50"
                      >
                        {b.label}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              )}

              <div className="bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl divide-y divide-gray-100">
                {fsLoading ? (
                  <div className="p-8 text-center text-gray-500 text-[14px]">Loading...</div>
                ) : filteredFsItems.length === 0 ? (
                  <div className="p-8 text-center text-gray-500 text-[14px]">
                    Directory is empty.
                  </div>
                ) : (
                  filteredFsItems.map((item) => (
                    <div
                      key={`${item.isDir ? "d" : "f"}-${item.path}`}
                      onClick={() => item.isDir && setFsDir(item.path)}
                      className={`px-3.5 sm:px-4 py-3 flex items-center justify-between gap-3 ${
                        item.isDir ? "hover:bg-gray-50 cursor-pointer" : ""
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <FileTypeIcon file={item} />
                        <div className="min-w-0 flex-1">
                          <div className="text-[14px] font-medium text-gray-900 truncate">
                            {item.name}
                          </div>
                          <div className="text-[12px] text-gray-500 truncate">
                            {item.isDir
                              ? "Folder"
                              : `${formatBytes(item.size)} · ${formatRelativeTime(item.modified)}`}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleFsDelete(item);
                        }}
                        className="p-2 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="max-w-2xl space-y-5">
              <form
                onSubmit={handlePublish}
                className="bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-4 sm:p-6 space-y-4"
              >
                <div className="flex items-center gap-3">
                  <Server className="w-5 h-5 text-[#0066FF] shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-[16px] font-semibold text-gray-900">
                      Publish Server URL
                    </h3>
                    <p className="text-[13px] text-gray-500">
                      Update `public/config.js` and configured Gist discovery URL
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="url"
                    value={publishUrl}
                    onChange={(e) => setPublishUrl(e.target.value)}
                    placeholder="https://your-tunnel.trycloudflare.com"
                    className="w-full min-w-0 flex-1 h-11 px-3.5 rounded-xl border border-gray-200 text-[14px] outline-none focus:border-[#0066FF]"
                  />
                  <button
                    type="submit"
                    disabled={publishing}
                    className="w-full sm:w-auto px-5 h-11 rounded-xl bg-gradient-to-r from-[#0B0F19] via-[#0052CC] to-[#0066FF] hover:opacity-95 text-white shadow-sm shadow-blue-600/20 text-[14px] font-semibold cursor-pointer shrink-0"
                  >
                    {publishing ? "Publishing..." : "Publish"}
                  </button>
                </div>
              </form>

              <div className="bg-white/80 backdrop-blur-md border border-white/90 shadow-xs rounded-2xl p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <BookOpen className="w-5 h-5 text-[#0066FF] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[15px] font-semibold text-gray-900">
                      Offline Admin Guide
                    </div>
                    <div className="text-[13px] text-gray-500">
                      Termux, LAN, and hotspot troubleshooting guide
                    </div>
                  </div>
                </div>
                <a
                  href="/admin-guide.html"
                  className="px-4 py-2 rounded-xl border border-gray-200 hover:bg-gray-50 text-[13.5px] font-medium text-gray-800 shrink-0"
                >
                  Open Guide
                </a>
              </div>
            </div>
          )}
    </AppShell>
  );
}
