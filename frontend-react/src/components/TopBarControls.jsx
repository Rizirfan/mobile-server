import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Activity, ChevronDown, Download, Folder, LayoutDashboard, LogOut, Music } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { usePwa } from "@/lib/pwa";
import { APP_THEMES } from "@/lib/theme";
import { useToast } from "@/lib/toast";

export function ModeSwitcher({ current, theme = APP_THEMES.cloud }) {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();

  const items = [
    { id: "drive", label: "Cloud Drive", path: "/vault" },
    { id: "music", label: "Music Player", path: "/music" },
    ...(isAdmin ? [{ id: "admin", label: "Admin Panel", path: "/admin" }] : []),
  ];

  return (
    <div
      className="hidden sm:flex items-center p-1 rounded-xl border border-white/70 backdrop-blur-md shadow-2xs"
      style={{ backgroundColor: theme.searchBg }}
    >
      {items.map((item) => {
        const active = current === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => navigate(item.path)}
            style={active ? { color: theme.accent } : undefined}
            className={`px-3 py-1.5 rounded-lg text-[12.5px] font-semibold transition-all cursor-pointer ${
              active
                ? "bg-white/95 shadow-xs"
                : "text-[#0B0F19]/65 hover:text-[#0B0F19]"
            }`}
          >
            {item.label}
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
    <div className="sm:hidden px-3 pb-3">
      <div
        style={{ backgroundColor: theme.searchBg }}
        className="p-1 rounded-xl border border-white/80 backdrop-blur-md flex items-center gap-1 shadow-2xs"
      >
        {items.map((item) => {
          const active = current === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect?.();
                navigate(item.path);
              }}
              style={
                active
                  ? { background: theme.accentGradient }
                  : undefined
              }
              className={`flex-1 py-2 px-2 rounded-lg text-[12.5px] font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                active
                  ? "text-white shadow-xs"
                  : "text-[#0B0F19]/75 hover:bg-white/60 hover:text-[#0B0F19]"
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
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
        className="flex items-center gap-1.5 focus:outline-none group cursor-pointer"
        title="Account Profile"
      >
        <div
          style={{ background: theme.avatarBg }}
          className="w-9 h-9 rounded-full text-white font-semibold text-[15px] flex items-center justify-center shadow-sm ring-2 ring-white/80 transition-all"
        >
          {initial}
        </div>
        <ChevronDown className="w-4 h-4 text-[#0B0F19]/70 hidden sm:block" />
      </button>

      {open && (
        <div className="absolute right-0 mt-2.5 w-60 bg-white/90 backdrop-blur-xl rounded-2xl shadow-xl border border-gray-200/80 py-2 z-50">
          <div className="px-4 py-2.5 border-b border-gray-100">
            <div className="text-[14px] font-semibold text-[#0B0F19] truncate">
              {user || "User"} {isAdmin ? "(Admin)" : ""}
            </div>
            <div className="text-[12px] text-gray-500 capitalize">
              PocketNode · {role || "user"}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate("/vault");
            }}
            className="w-full text-left px-4 py-2 text-[13.5px] text-gray-700 hover:bg-gray-50/90 flex items-center gap-2.5 cursor-pointer"
          >
            <Folder className="w-4 h-4 text-gray-500" />
            <span>Cloud Drive</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate("/music");
            }}
            className="w-full text-left px-4 py-2 text-[13.5px] text-gray-700 hover:bg-gray-50/90 flex items-center gap-2.5 cursor-pointer"
          >
            <Music className="w-4 h-4 text-gray-500" />
            <span>Music Player</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate("/admin");
              }}
              className="w-full text-left px-4 py-2 text-[13.5px] text-gray-700 hover:bg-gray-50/90 flex items-center gap-2.5 cursor-pointer"
            >
              <LayoutDashboard className="w-4 h-4 text-gray-500" />
              <span>Admin Panel</span>
            </button>
          )}

          {!isStandalone && (
            <>
              <div className="border-t border-gray-100 my-1" />
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  promptInstall();
                }}
                style={{ color: theme.accent }}
                className="w-full text-left px-4 py-2 text-[13.5px] font-medium hover:bg-gray-50/90 flex items-center gap-2.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Install App</span>
              </button>
            </>
          )}

          {serverInfo && (
            <>
              <div className="border-t border-gray-100 my-1" />
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  showToast(
                    `Server Online (${serverInfo.system || "Host"} · ${serverInfo.arch || "ARM"})`,
                    "success"
                  );
                }}
                style={{ color: theme.accent }}
                className="w-full text-left px-4 py-2 text-[13.5px] font-medium hover:bg-gray-50/90 flex items-center gap-2.5 cursor-pointer"
              >
                <Activity className="w-4 h-4" />
                <span>Server Info</span>
              </button>
            </>
          )}

          <div className="border-t border-gray-100 my-1" />
          <button
            type="button"
            onClick={handleLogout}
            className="w-full text-left px-4 py-2 text-[13.5px] text-red-600 font-medium hover:bg-red-50 flex items-center gap-2.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      )}
    </div>
  );
}
