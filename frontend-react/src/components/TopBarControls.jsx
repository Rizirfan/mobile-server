import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Activity, ChevronDown, Download, Folder, LayoutDashboard, LogOut, Music } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { usePwa } from "@/lib/pwa";
import { APP_THEMES } from "@/lib/theme";
import { useToast } from "@/lib/toast";
import { AnimatedMenu } from "@/components/ui";

export function ModeSwitcher({ current, theme = APP_THEMES.cloud }) {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();

  const items = [
    { id: "drive", label: "Cloud Drive", short: "Drive", path: "/vault" },
    { id: "music", label: "Music Player", short: "Music", path: "/music" },
    ...(isAdmin ? [{ id: "admin", label: "Admin Panel", short: "Admin", path: "/admin" }] : []),
  ];

  return (
    <div className="hidden sm:flex items-center gap-0.5" role="tablist" aria-label="Switch workspace">
      {items.map((item) => {
        const active = current === item.id;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={item.label}
            onClick={() => navigate(item.path)}
            className={`h-8 px-2.5 rounded text-[13px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              active
                ? "bg-white/10 text-white shadow-[inset_0_-2px_0_#FF9900]"
                : "text-[#C3CFDA] hover:bg-white/5 hover:text-white"
            }`}
          >
            <span className="md:hidden">{item.short}</span>
            <span className="hidden md:inline">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function MobileModeBar({ current, theme = APP_THEMES.cloud, onSelect }) {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();

  const items = [
    { id: "drive", label: "Drive", path: "/vault", icon: Folder },
    { id: "music", label: "Music", path: "/music", icon: Music },
    ...(isAdmin ? [{ id: "admin", label: "Admin", path: "/admin", icon: LayoutDashboard }] : []),
  ];

  return (
    <div className="sm:hidden px-3 pb-2">
      <div
        style={{ backgroundColor: "rgba(15, 23, 42, 0.05)" }}
        className="p-0.5 rounded flex items-center gap-1"
      >
        {items.map((item) => {
          const active = current === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => {
                onSelect?.();
                navigate(item.path);
              }}
              style={
                active
                  ? { backgroundColor: "#FFFFFF", color: theme.accent }
                  : undefined
              }
              className={`flex-1 h-8 px-1.5 rounded text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                active
                  ? "shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                  : "text-[#616161] hover:text-[#242424]"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ProfileDropdown({ serverInfo, theme = APP_THEMES.cloud }) {
  const { user, role, isAdmin, logout } = useAuth();
  const { isStandalone, promptInstall } = usePwa();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const onDocClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, []);

  const initial = (user || "U").slice(0, 1).toUpperCase();

  const handleLogout = async () => {
    setOpen(false);
    await logout();
    showToast("Signed out of PocketNode", "info");
    navigate("/login");
  };

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="min-h-10 min-w-10 px-2 rounded-md flex items-center justify-center gap-2 hover:bg-white/10 focus:outline-none cursor-pointer transition-colors"
        title="Account Profile"
        aria-label="Account Profile"
      >
        <div
          style={{ backgroundColor: theme.avatarBg }}
          className="w-8 h-8 rounded-full text-white font-semibold text-[14px] flex items-center justify-center shrink-0"
        >
          {initial}
        </div>
        <ChevronDown className="w-4 h-4 text-[#C3CFDA] hidden sm:block" />
      </button>

      <AnimatedMenu
        open={open}
        placement="top-right"
        className="absolute right-0 mt-2 w-64 surface-elevated rounded-md p-2 z-50 space-y-2"
      >
          <div className="px-4 py-2 border-b border-black/[0.06] text-left">
            <div className="text-[14px] font-semibold text-[#242424] truncate">
              {user || "User"} {isAdmin ? "(Admin)" : ""}
            </div>
            <div className="text-[12px] text-[#616161] capitalize mt-1">
              PocketNode ({role || "user"})
            </div>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate("/vault");
              }}
              className="w-full min-h-10 text-left px-4 rounded-md text-[14px] font-medium text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Folder className="w-4 h-4 text-[#616161] shrink-0" />
              <span>Cloud Drive</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate("/music");
              }}
              className="w-full min-h-10 text-left px-4 rounded-md text-[14px] font-medium text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Music className="w-4 h-4 text-[#616161] shrink-0" />
              <span>Music Player</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate("/admin");
                }}
                className="w-full min-h-10 text-left px-4 rounded-md text-[14px] font-medium text-[#242424] hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <LayoutDashboard className="w-4 h-4 text-[#616161] shrink-0" />
                <span>Admin Panel</span>
              </button>
            )}
          </div>

          {!isStandalone && (
            <div className="border-t border-black/[0.06] pt-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  promptInstall();
                }}
                style={{ color: theme.accent }}
                className="w-full min-h-10 text-left px-4 rounded-md text-[14px] font-medium hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Install App</span>
              </button>
            </div>
          )}

          {serverInfo && (
            <div className="border-t border-black/[0.06] pt-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  showToast(
                    `Server Online (${serverInfo.system || "Host"}, ${serverInfo.arch || "ARM"})`,
                    "success"
                  );
                }}
                style={{ color: theme.accent }}
                className="w-full min-h-10 text-left px-4 rounded-md text-[14px] font-medium hover:bg-[#F5F5F5] flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Activity className="w-4 h-4 shrink-0" />
                <span>Server Info</span>
              </button>
            </div>
          )}

          <div className="border-t border-black/[0.06] pt-2">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full min-h-10 text-left px-4 rounded-md text-[14px] text-red-600 font-medium hover:bg-red-50 flex items-center gap-2 cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Sign Out</span>
            </button>
          </div>
      </AnimatedMenu>
    </div>
  );
}
