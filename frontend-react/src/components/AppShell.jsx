import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, Folder, HardDrive, LayoutDashboard, Menu, Music, Search, Settings, Wifi, X } from "lucide-react";
import { MobileModeBar, ModeSwitcher, ProfileDropdown } from "@/components/TopBarControls";
import { useAuth } from "@/lib/auth";
import { formatStorageGb } from "@/lib/format";
import { usePwa } from "@/lib/pwa";

/**
 * App shell — Outlook/AWS-console style fixed panes:
 * the side menu and the main content are SEPARATE regions.
 * The shell fills the viewport (h-dvh, overflow hidden); the menu
 * stays fit to the screen and scrolls independently, while the
 * main pane scrolls on its own under a fixed top bar.
 * The brand row (52px) aligns exactly with the top-bar height.
 */

const HEADER_H = "h-[52px]";

function NavItem({ item, active, accent, onClick, rail = false, compact = false }) {
  const Icon = item.icon;
  const style = active ? { color: accent, boxShadow: `inset 3px 0 0 ${accent}` } : undefined;

  if (rail) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? "page" : undefined}
        title={item.label}
        style={style}
        className={`w-full flex flex-col items-center justify-center gap-1 px-1 py-2 rounded text-[11px] leading-tight transition-colors cursor-pointer ${
          active ? "bg-[#E5F1FB] font-semibold" : "text-[#616161] font-medium hover:bg-[#F5F5F5] hover:text-[#242424]"
        }`}
      >
        <span className="w-6 flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5" />
        </span>
        <span className="truncate max-w-full">{item.label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      style={style}
      className={`w-full ${compact ? "h-9" : "h-10"} flex items-center gap-3 px-3 rounded text-[14px] text-left transition-colors cursor-pointer ${
        active ? "bg-[#E5F1FB] font-semibold" : "text-[#242424] font-medium hover:bg-[#F5F5F5]"
      }`}
    >
      <span className="w-6 flex items-center justify-center shrink-0">
        <Icon style={active ? { color: accent } : undefined} className={`w-5 h-5 ${active ? "" : "text-[#616161]"}`} />
      </span>
      <span className="truncate">{item.label}</span>
    </button>
  );
}

function BrandBlock({ logo, subtitle, onBrandClick, rail = false, trailing = null }) {
  const button = (
    <button
      type="button"
      onClick={onBrandClick}
      title="PocketNode"
      className={`${HEADER_H} flex items-center cursor-pointer text-left min-w-0`}
      style={{ paddingLeft: rail ? 0 : 16, paddingRight: rail ? 0 : 4 }}
    >
      <span className="w-8 h-8 flex items-center justify-center shrink-0">{logo}</span>
      {!rail && (
        <span className="ml-2.5 min-w-0">
          <span className="block font-semibold text-[15px] tracking-tight text-[#242424] leading-tight truncate">
            PocketNode
          </span>
          <span className="block text-[12px] font-normal text-[#616161] leading-tight truncate mt-0.5">
            {subtitle}
          </span>
        </span>
      )}
    </button>
  );

  if (rail) {
    return (
      <div className={`${HEADER_H} shrink-0 flex items-center justify-center border-b border-[#E0E0E0]`}>
        {button}
      </div>
    );
  }

  return (
    <div className="shrink-0 flex items-stretch border-b border-[#E0E0E0]">
      <div className="flex-1 min-w-0">{button}</div>
      {trailing}
    </div>
  );
}

function StorageBlock({ storage, accent, storagePct, compact = false }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex w-6 shrink-0 items-center justify-center pt-px">
        <HardDrive className="h-5 w-5 text-[#616161]" />
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <span className="block truncate font-mono text-[12px] leading-5 text-[#242424]">
          {storage ? `${formatStorageGb(storage.used_bytes)} / ${formatStorageGb(storage.total_bytes)}` : "Loading storage…"}
        </span>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.08]">
          <div
            style={{ width: `${storagePct}%`, backgroundColor: accent }}
            className="h-full rounded-full transition-all duration-300"
          />
        </div>
        {!compact && (
          <div className="text-[12px] leading-5 text-[#616161]">
            {storage ? `${storagePct}% used · ${formatStorageGb(storage.free_bytes)} free` : "No storage data"}
          </div>
        )}
      </div>
    </div>
  );
}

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
  bottomReserveClass = "pb-24 md:pb-8",
  sidebarBottomPadClass = "",
  pageKey = null,
  mobileModeNav = false,
  collapsibleMobileHeader = false,
  fitMenu = false,
  children,
}) {
  const navigate = useNavigate();
  const { isStandalone, promptInstall } = usePwa();
  const { isAdmin } = useAuth();
  const searchRef = useRef(null);
  const mainScrollRef = useRef(null);

  const storagePct = storage?.total_bytes
    ? Math.min(100, Math.round((storage.used_bytes / storage.total_bytes) * 100))
    : 0;

  // Flow shortcut: "/" or Ctrl/Cmd+K focuses search from anywhere.
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target?.tagName || "").toLowerCase();
      const typing = tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable;
      if ((e.key === "/" && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select?.();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Separate scroll regions: switching views/sections returns the
  // MAIN pane to the top; the menu pane never moves.
  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 });
  }, [pageKey]);

  // Optional (mobile only): the top header slides away while scrolling
  // down and returns on scroll-up / near the top. The header is an OVERLAY in this
  // mode (main slides under it via -mt-[52px] below) and is only ever
  // transformed — never resized — so toggling cannot shift the layout,
  // fight scrollTop, or flicker.
  const [mobileHeaderHidden, setMobileHeaderHidden] = useState(false);
  const lastMainScrollTopRef = useRef(0);

  const handleMainScroll = (e) => {
    if (!collapsibleMobileHeader) return;
    if (!window.matchMedia("(max-width: 767px)").matches) return;
    const top = e.currentTarget.scrollTop;
    const delta = top - lastMainScrollTopRef.current;
    lastMainScrollTopRef.current = top;
    if (top < 100 || delta < -8) setMobileHeaderHidden(false);
    else if (top > 160 && delta > 8) setMobileHeaderHidden(true);
  };

  useEffect(() => {
    if (!collapsibleMobileHeader) return;
    const mq = window.matchMedia("(max-width: 767px)");
    const onChange = () => {
      if (!mq.matches) setMobileHeaderHidden(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [collapsibleMobileHeader]);

  const isActive = (item) => activeNav === item.id || (item.matchActive && item.matchActive(activeNav));

  const selectNav = (id) => {
    onSelectNav(id);
    setSidebarOpen?.(false);
  };

  const mobileModeItems = [
    { id: "drive", label: "Drive", path: "/vault", icon: Folder },
    { id: "music", label: "Music", path: "/music", icon: Music },
    ...(isAdmin ? [{ id: "admin", label: "Admin", path: "/admin", icon: LayoutDashboard }] : []),
  ];

  const settingsItem = {
    id: "Settings",
    label: "Settings",
    icon: Settings,
    matchActive: () => activeNav === "Settings",
  };

  const fullFooter = (handleSettings, compact = false) => (
    <div
      className={`shrink-0 border-t border-[#E0E0E0] px-3 space-y-3 ${
        compact ? "pt-2.5 pb-3" : "pt-3 pb-4"
      }`}
    >
      <div className="px-3">
        <StorageBlock storage={storage} accent={theme.accentSolid} storagePct={storagePct} compact={compact} />
      </div>
      <div className="space-y-0.5">
        {!isStandalone && (
          <button
            type="button"
            onClick={promptInstall}
            style={{ color: theme.accent }}
            className={`w-full ${compact ? "h-9" : "h-10"} flex items-center gap-3 px-3 rounded text-[14px] font-semibold hover:bg-[#F5F5F5] transition-colors cursor-pointer text-left`}
          >
            <span className="w-6 flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </span>
            <span className="truncate">Install App</span>
          </button>
        )}
        {showSettingsFooter ? (
          <NavItem item={settingsItem} active={activeNav === "Settings"} accent={theme.accent} onClick={handleSettings} compact={compact} />
        ) : (
          <div className="px-3 py-1">{adminFooter}</div>
        )}
      </div>
    </div>
  );

  const fullNav = (onNavigate, compact = false) => (
    <>
      {navItems.map((item) => (
        <NavItem key={item.id} item={item} active={isActive(item)} accent={theme.accent} onClick={() => onNavigate(item.id)} compact={compact} />
      ))}
      {secondaryLinks.length > 0 && (
        <div className={`border-t border-[#E0E0E0] space-y-0.5 ${compact ? "mt-2 pt-2" : "mt-3 pt-3"}`}>
          {secondaryLinks.map((link) => (
            <NavItem
              key={link.path}
              item={{ ...link, icon: link.icon }}
              active={false}
              accent={link.accentColor || theme.accent}
              compact={compact}
              onClick={() => {
                onNavigate(null);
                navigate(link.path);
              }}
            />
          ))}
        </div>
      )}
    </>
  );

  return (
    <div
      style={{ backgroundColor: theme.pageBg }}
      className="text-[#242424] flex h-dvh w-full overflow-hidden"
    >
      {/* Mobile drawer overlay */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/30 z-40 md:hidden"
          aria-hidden="true"
        />
      )}

      {/* ==================== MOBILE SLIDE-OVER DRAWER (< md) ==================== */}
      <aside
        aria-label="Mobile menu"
        style={{ backgroundColor: theme.sidebarBg, borderColor: theme.borderSubtle }}
        className={`fixed inset-y-0 left-0 z-50 w-64 max-w-[85vw] border-r flex flex-col h-full transition-transform duration-200 ease-out md:hidden ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } ${sidebarBottomPadClass}`}
      >
        <BrandBlock
          logo={logo}
          subtitle={subtitle}
          onBrandClick={() => {
            onBrandClick?.();
            setSidebarOpen?.(false);
          }}
          trailing={
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="w-[52px] shrink-0 flex items-center justify-center text-[#616161] hover:text-[#242424] hover:bg-[#F5F5F5] cursor-pointer transition-colors"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          }
        />

        {/* fitMenu (Admin mobile): panel is fixed to the screen — no
            internal scrolling, compact rows so everything fits. */}
        <div className={`flex-1 min-h-0 ${fitMenu ? "overflow-hidden" : "overflow-y-auto"}`}>
          <div className={fitMenu ? "pt-2 [&>div]:pb-2" : "pt-3"}>
            <MobileModeBar current={mode} theme={theme} onSelect={() => setSidebarOpen(false)} />
          </div>
          <nav className={`px-3 space-y-0.5 ${fitMenu ? "pb-2" : "pb-3"}`} aria-label="Primary">
            {fullNav(
              (id) => {
                if (id) selectNav(id);
                else setSidebarOpen?.(false);
              },
              fitMenu
            )}
          </nav>
        </div>

        {fullFooter(() => selectNav("Settings"), fitMenu)}
      </aside>

      {/* ==================== TABLET SIDE NAVIGATION RAIL (md to lg) ==================== */}
      <aside
        style={{ backgroundColor: theme.sidebarBg, borderColor: theme.borderSubtle }}
        className={`hidden md:flex lg:hidden w-24 border-r flex-col h-full shrink-0 ${sidebarBottomPadClass}`}
        aria-label="Tablet navigation"
      >
        <BrandBlock logo={logo} subtitle={subtitle} onBrandClick={onBrandClick} rail />

        <nav className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-2 py-3 space-y-1" aria-label="Primary">
          {navItems.map((item) => (
            <NavItem key={item.id} item={item} active={isActive(item)} accent={theme.accent} onClick={() => onSelectNav(item.id)} rail />
          ))}
        </nav>

        <div className="shrink-0 border-t border-[#E0E0E0] px-2 py-3 space-y-1">
          {secondaryLinks.map((link) => (
            <NavItem
              key={link.path}
              item={{ ...link, label: link.label.split(" ")[0] }}
              active={false}
              accent={link.accentColor || theme.accent}
              onClick={() => navigate(link.path)}
              rail
            />
          ))}
          {showSettingsFooter && (
            <NavItem item={settingsItem} active={activeNav === "Settings"} accent={theme.accent} onClick={() => onSelectNav("Settings")} rail />
          )}
        </div>
      </aside>

      {/* ==================== DESKTOP FULL SIDEBAR (>= lg) ==================== */}
      <aside
        style={{ backgroundColor: theme.sidebarBg, borderColor: theme.borderSubtle }}
        className={`hidden lg:flex w-64 border-r flex-col h-full shrink-0 ${sidebarBottomPadClass}`}
        aria-label="Primary sidebar"
      >
        <BrandBlock logo={logo} subtitle={subtitle} onBrandClick={onBrandClick} />

        <nav className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-0.5" aria-label="Primary">
          {fullNav((id) => {
            if (id) onSelectNav(id);
          })}
        </nav>

        {fullFooter(() => onSelectNav("Settings"))}
      </aside>

      {/* ==================== MAIN COLUMN (fixed top bar + own scroll) ==================== */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full">
        <div
          style={{ backgroundColor: theme.headerBg }}
          className={`shrink-0 border-b border-black/30 shadow-[0_1px_0_rgba(0,0,0,0.2)] ${
            collapsibleMobileHeader ? "relative z-30 transition-transform duration-300 ease-out" : ""
          } ${mobileHeaderHidden ? "-translate-y-full pointer-events-none" : ""}`}
        >
          <header className="h-[52px] max-w-[1440px] w-full mx-auto px-3 sm:px-4 md:px-6 lg:px-8 flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden w-9 h-9 -ml-1 rounded-md bg-white/10 text-white hover:bg-white/20 transition-colors shrink-0 flex items-center justify-center cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative flex-1 min-w-0 max-w-xl">
              <Search className="w-4 h-4 text-[#605E5C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchRef}
                type="search"
                aria-label={searchPlaceholder}
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    onSearchChange("");
                    e.currentTarget.blur();
                  }
                }}
                placeholder={searchPlaceholder}
                style={{ backgroundColor: theme.searchBg }}
                className="w-full min-w-0 h-9 pl-9 pr-10 bg-white focus:bg-white border border-transparent focus:border-[#0F6CBD] shadow-[inset_0_-1px_0_rgba(0,0,0,0.25)] focus:shadow-[inset_0_-2px_0_#0F6CBD] rounded text-[14px] text-[#242424] placeholder-[#605E5C] outline-none transition-all"
              />
              {!searchQuery && (
                <kbd
                  aria-hidden="true"
                  title="Press / to search"
                  className="hidden lg:flex pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 items-center px-1.5 py-0.5 rounded border border-black/[0.1] bg-white/70 text-[11px] font-mono text-[#616161]"
                >
                  /
                </kbd>
              )}
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  className="w-9 h-9 absolute right-0 top-1/2 -translate-y-1/2 text-[#616161] hover:text-[#242424] flex items-center justify-center cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-3 sm:gap-4 shrink-0 ml-auto">
              <ModeSwitcher current={mode} theme={theme} />

              <div className="hidden xl:flex items-center gap-2 text-[13px] font-medium text-[#C3CFDA]">
                <Wifi className="w-4 h-4 text-[#4CC38A]" />
                <span>Online</span>
              </div>

              <div className="h-6 w-px bg-white/15 hidden sm:block" />

              <ProfileDropdown serverInfo={serverInfo} theme={theme} />
            </div>
          </header>
        </div>

        <main
          ref={mainScrollRef}
          onScroll={handleMainScroll}
          className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden ${collapsibleMobileHeader ? "max-md:-mt-[52px]" : ""}`}
        >
          <div
            key={pageKey ?? "page"}
            className={`pn-page-in max-w-[1440px] w-full mx-auto px-2.5 sm:px-4 md:px-6 lg:px-8 pt-3 sm:pt-5 ${bottomReserveClass} ${
              collapsibleMobileHeader ? "max-md:[padding-top:calc(52px_+_0.75rem_+_env(safe-area-inset-top,0px))]" : ""
            }`}
          >
            {children}
          </div>
        </main>
      </div>

      {/* Optional mobile mode switcher (opt-in per page). */}
      {mobileModeNav && (
        <nav
          aria-label="Switch mode"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-black/[0.08] px-4 pt-2 pb-safe"
        >
          <div
            className="grid gap-2 items-center max-w-md mx-auto"
            style={{ gridTemplateColumns: `repeat(${mobileModeItems.length}, minmax(0, 1fr))` }}
          >
            {mobileModeItems.map((item) => {
              const Icon = item.icon;
              const active = mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => navigate(item.path)}
                  style={active ? { color: theme.accent } : undefined}
                  className={`min-h-10 flex flex-col items-center justify-center gap-1 px-2 transition-colors cursor-pointer ${
                    active ? "" : "text-[#616161] hover:text-[#242424]"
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
      )}
    </div>
  );
}
