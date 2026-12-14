import React from "react";
import { useNavigate } from "react-router-dom";
import { Download, HardDrive, Menu, Search, Settings, X } from "lucide-react";
import { MobileModeBar, ModeSwitcher, ProfileDropdown } from "@/components/TopBarControls";
import { formatStorageGb } from "@/lib/format";
import { usePwa } from "@/lib/pwa";

export function AppShell({
  theme,
  mode,
  subtitle,
  logo,
  onBrandClick,
  navItems,
  activeNav,
  onSelectNav,
  secondaryLinks = [],
  storage,
  showSettingsFooter = true,
  adminFooter = null,
  searchQuery,
  onSearchChange,
  searchPlaceholder = "Search...",
  sidebarOpen,
  setSidebarOpen,
  serverInfo = null,
  bottomReserveClass = "pb-28 lg:pb-12",
  sidebarBottomPadClass = "",
  children,
}) {
  const navigate = useNavigate();
  const { isStandalone, promptInstall } = usePwa();
  const storagePct = storage?.total_bytes
    ? Math.min(100, Math.round((storage.used_bytes / storage.total_bytes) * 100))
    : 0;

  return (
    <div
      style={{ background: theme.pageBg }}
      className="text-[#0B0F19] min-h-screen flex w-full overflow-x-hidden"
    >
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-[#0B0F19]/45 z-40 lg:hidden backdrop-blur-xs"
        />
      )}

      {/* ==================== SIDEBAR (Subtle Glass) ==================== */}
      <aside
        style={{ backgroundColor: theme.sidebarBg, borderColor: theme.borderSubtle }}
        className={`fixed inset-y-0 left-0 z-50 w-[264px] max-w-[82vw] backdrop-blur-xl border-r flex flex-col justify-between transition-transform duration-300 ease-in-out lg:static lg:translate-x-0 shrink-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } ${sidebarBottomPadClass}`}
      >
        <div className="flex-1 overflow-y-auto no-scrollbar">
          <div className="h-16 sm:h-20 px-5 sm:px-6 flex items-center justify-between">
            <button
              type="button"
              onClick={onBrandClick}
              className="flex items-center gap-3 cursor-pointer text-left"
            >
              <div className="w-9 h-9 flex items-center justify-center shrink-0">{logo}</div>
              <div>
                <div className="font-bold text-[19px] tracking-tight text-[#0B0F19] leading-tight">
                  PocketNode
                </div>
                <div className="text-[12px] font-medium text-gray-500">{subtitle}</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-gray-500 hover:bg-white/70"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <MobileModeBar current={mode} theme={theme} onSelect={() => setSidebarOpen(false)} />

          <nav className="px-3 mt-1 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                activeNav === item.id || (item.matchActive && item.matchActive(activeNav));
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectNav(item.id);
                    setSidebarOpen(false);
                  }}
                  style={
                    isActive
                      ? { backgroundColor: theme.accentSoft, color: theme.accent }
                      : undefined
                  }
                  className={`relative w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-[14.5px] transition-all cursor-pointer ${
                    isActive
                      ? "font-semibold shadow-2xs"
                      : "text-[#0B0F19]/80 font-medium hover:bg-white/65"
                  }`}
                >
                  {isActive && (
                    <span
                      style={{ background: theme.accentGradient }}
                      className="absolute -left-3 top-1/2 -translate-y-1/2 w-1.5 h-6 rounded-r-full"
                    />
                  )}
                  <Icon
                    style={isActive ? { color: theme.accent } : undefined}
                    className={`w-[19px] h-[19px] ${isActive ? "" : "text-[#0B0F19]/65"}`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}

            {secondaryLinks.length > 0 && (
              <div className="hidden sm:block pt-2 mt-2 border-t border-gray-200/70 space-y-1">
                {secondaryLinks.map((link) => {
                  const Icon = link.icon;
                  return (
                    <button
                      key={link.path}
                      type="button"
                      onClick={() => {
                        setSidebarOpen(false);
                        navigate(link.path);
                      }}
                      className="w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-[14.5px] font-medium text-[#0B0F19]/80 hover:bg-white/65 transition-all cursor-pointer"
                    >
                      <Icon
                        style={{ color: link.accentColor || theme.accent }}
                        className="w-[19px] h-[19px]"
                      />
                      <span>{link.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </nav>
        </div>

        <div className="p-4 sm:p-5 space-y-4 shrink-0">
          <div className="px-3 py-3 rounded-2xl bg-white/65 backdrop-blur-md border border-white/80 shadow-2xs">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#0B0F19]/85 mb-2">
              <HardDrive className="w-4 h-4 text-[#0B0F19]/65 shrink-0" />
              <span className="truncate">
                {storage
                  ? `${formatStorageGb(storage.used_bytes)} / ${formatStorageGb(storage.total_bytes)}`
                  : "Loading storage..."}
              </span>
            </div>
            <div className="w-full h-2 bg-gray-200/80 rounded-full overflow-hidden">
              <div
                style={{ width: `${storagePct}%`, background: theme.accentGradient }}
                className="h-full rounded-full transition-all duration-500"
              />
            </div>
            <div className="text-[11.5px] text-gray-500 mt-1.5 font-medium">
              {storage ? `${storagePct}% used · ${formatStorageGb(storage.free_bytes)} free` : "—"}
            </div>
          </div>

          <div className="border-t border-gray-200/70 pt-3 space-y-1">
            {!isStandalone && (
              <button
                type="button"
                onClick={() => {
                  setSidebarOpen(false);
                  promptInstall();
                }}
                style={{ color: theme.accent }}
                className="w-full flex items-center gap-3.5 px-3 py-2 rounded-xl text-[14px] font-semibold hover:bg-white/65 transition-colors cursor-pointer"
              >
                <Download className="w-[18px] h-[18px]" />
                <span>Install App</span>
              </button>
            )}
            {showSettingsFooter ? (
              <button
                type="button"
                onClick={() => {
                  onSelectNav("Settings");
                  setSidebarOpen(false);
                }}
                style={
                  activeNav === "Settings"
                    ? { backgroundColor: theme.accentSoft, color: theme.accent }
                    : undefined
                }
                className={`w-full flex items-center gap-3.5 px-3 py-2.5 rounded-xl text-[14px] font-medium transition-colors cursor-pointer ${
                  activeNav === "Settings"
                    ? "font-semibold"
                    : "text-[#0B0F19]/80 hover:bg-white/65"
                }`}
              >
                <Settings
                  style={activeNav === "Settings" ? { color: theme.accent } : undefined}
                  className={`w-[18px] h-[18px] ${
                    activeNav === "Settings" ? "" : "text-[#0B0F19]/65"
                  }`}
                />
                <span>Settings</span>
              </button>
            ) : (
              adminFooter
            )}
          </div>
        </div>
      </aside>

      {/* ==================== MAIN CONTENT ==================== */}
      <div className="flex-1 flex flex-col min-w-0">
        <div
          style={{ backgroundColor: theme.headerBg, borderColor: theme.borderSubtle }}
          className="sticky top-0 z-20 backdrop-blur-md border-b"
        >
          <header className="h-16 sm:h-20 px-3.5 sm:px-8 flex items-center justify-between gap-2.5 sm:gap-4">
            <div className="flex items-center gap-2.5 flex-1 min-w-0 max-w-xl">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="lg:hidden p-2 rounded-xl bg-white/85 border border-gray-200/70 text-[#0B0F19] hover:bg-white transition-colors shrink-0 cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="relative flex-1 min-w-0">
                <Search className="w-[17px] h-[17px] text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={searchPlaceholder}
                  style={{ backgroundColor: theme.searchBg }}
                  className="w-full min-w-0 h-10 sm:h-11 pl-10 pr-8 focus:bg-white/95 border border-white/80 focus:border-gray-300 rounded-xl text-[13.5px] sm:text-[14px] text-[#0B0F19] placeholder-gray-500 outline-none transition-all backdrop-blur-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => onSearchChange("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#0B0F19] cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-5 shrink-0">
              <ModeSwitcher current={mode} theme={theme} />

              <div className="hidden md:flex items-center gap-2 text-[13.5px] font-medium text-[#0B0F19]/80">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
                <span>Online</span>
              </div>

              <div className="h-6 w-px bg-gray-200/80 hidden sm:block" />

              <ProfileDropdown serverInfo={serverInfo} theme={theme} />
            </div>
          </header>
        </div>

        <main className={`flex-1 px-3.5 sm:px-6 lg:px-8 pt-3.5 sm:pt-5 max-w-[1400px] w-full ${bottomReserveClass}`}>
          {children}
        </main>
      </div>
    </div>
  );
}
