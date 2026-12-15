import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

/**
 * Shared flow primitives — one consistent way to confirm, prompt,
 * show progress, and represent empty/loading states across every
 * surface (Drive, Music, Admin, Auth). Replaces native
 * window.confirm / window.prompt which break the visual flow,
 * cannot be styled for touch, and trap keyboard focus.
 */

/**
 * Dropdown wrapper with enter/exit animation anchored at the trigger:
 * placement "top-right" grows from the top-right corner (menus that
 * open downward), "bottom-right" grows from the bottom-right corner
 * (menus flipped upward near the screen bottom). On close it plays
 * the reverse animation, then unmounts.
 */
/**
 * Keeps a conditionally-rendered layer mounted briefly after `open`
 * becomes false so its exit animation can play. Returns
 * { render, closing } — render while mounted, closing during exit.
 */
export function useExiting(open, ms = 150) {
  const [render, setRender] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRender(true);
      setClosing(false);
      return;
    }
    if (render) {
      setClosing(true);
      const t = setTimeout(() => {
        setRender(false);
        setClosing(false);
      }, ms);
      return () => clearTimeout(t);
    }
  }, [open, render, ms]);

  return { render, closing };
}

export function AnimatedMenu({ open, placement = "top-right", className = "", style, children, ...rest }) {
  const { render, closing } = useExiting(open, 150);

  if (!render) return null;

  const up = placement === "bottom-right";
  return (
    <div
      {...rest}
      style={{
        transformOrigin: up ? "bottom right" : "top right",
        animation: closing
          ? `${up ? "pnMenuOutUp" : "pnMenuOut"} 0.15s ease-in both`
          : `${up ? "pnMenuInUp" : "pnMenuIn"} 0.18s cubic-bezier(0.22, 1, 0.36, 1) both`,
        ...style,
      }}
      className={className}
    >
      {children}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  danger = true,
  busy = false,
  onConfirm,
  onClose,
}) {
  const cancelRef = useRef(null);
  const { render, closing } = useExiting(open, 150);

  useEffect(() => {
    if (!open) return;
    // Safe default: destructive actions start focused on Cancel.
    cancelRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!render) return null;

  return (
    <div
      className={`${closing ? "pn-overlay-out" : "pn-overlay"} fixed inset-0 z-[80] bg-black/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-6`}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose?.();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pn-confirm-title"
        aria-describedby="pn-confirm-desc"
        className={`${closing ? "pn-dialog-out" : "pn-dialog"} w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-lg shadow-2xl overflow-hidden`}
      >
        <div className="p-6 space-y-4 text-left">
          <div className="flex items-start gap-4">
            <div
              className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 ${
                danger ? "bg-[#FDE7E9] text-[#D13438]" : "bg-[#EFF6FC] text-[#0F6CBD]"
              }`}
            >
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="min-w-0 space-y-1 pt-1">
              <h2 id="pn-confirm-title" className="text-[15px] font-semibold tracking-tight text-[#242424]">
                {title}
              </h2>
              {description && (
                <p id="pn-confirm-desc" className="text-[14px] leading-relaxed text-[#616161]">
                  {description}
                </p>
              )}
            </div>
          </div>
        </div>
        <div className="px-6 pb-6 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={onClose}
            className="btn-secondary flex-1 sm:flex-none sm:min-w-28"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-10 px-4 rounded-md inline-flex items-center justify-center gap-2 text-[14px] font-semibold cursor-pointer transition-all flex-1 sm:flex-none sm:min-w-28 active:scale-[0.98] disabled:opacity-60 ${
              danger
                ? "bg-red-600 hover:bg-red-700 text-white shadow-[0_1px_2px_rgba(220,38,38,0.3)]"
                : "bg-[#0F6CBD] hover:bg-[#115EA3] text-white"
            }`}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PromptDialog({
  open,
  title,
  label = "Name",
  placeholder = "",
  confirmLabel = "Create",
  busy = false,
  onSubmit,
  onClose,
}) {
  const [value, setValue] = React.useState("");
  const inputRef = useRef(null);
  const { render, closing } = useExiting(open, 150);

  useEffect(() => {
    if (!open) return;
    setValue("");
    const t = setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, busy, onClose]);

  if (!render) return null;

  const submit = (e) => {
    e.preventDefault();
    const v = value.trim();
    if (v && !busy) onSubmit?.(v);
  };

  return (
    <div
      className={`${closing ? "pn-overlay-out" : "pn-overlay"} fixed inset-0 z-[80] bg-black/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-6`}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose?.();
      }}
    >
      <form
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pn-prompt-title"
        className={`${closing ? "pn-dialog-out" : "pn-dialog"} w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-lg shadow-2xl overflow-hidden`}
      >
        <div className="p-6 space-y-4 text-left">
          <h2 id="pn-prompt-title" className="text-[15px] font-semibold tracking-tight text-[#242424]">
            {title}
          </h2>
          <div className="space-y-2">
            <label htmlFor="pn-prompt-input" className="block text-[13px] font-medium text-[#242424]">
              {label}
            </label>
            <input
              id="pn-prompt-input"
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={placeholder}
              disabled={busy}
              className="input-modern"
            />
          </div>
        </div>
        <div className="px-6 pb-6 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
          <button type="button" disabled={busy} onClick={onClose} className="btn-secondary flex-1 sm:flex-none sm:min-w-28">
            Cancel
          </button>
          <button type="submit" disabled={busy || !value.trim()} className="btn-primary flex-1 sm:flex-none sm:min-w-28">
            {busy ? "Creating…" : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

// Minimal professional inline status (Fluent MessageBar style):
// soft tinted surface, semantic icon, neutral dark text — no heavy borders.
const STATUS_STYLES = {
  success: { icon: CheckCircle2, bg: "#DFF6DD", color: "#107C10" },
  error: { icon: AlertCircle, bg: "#FDE7E9", color: "#D13438" },
  warning: { icon: AlertTriangle, bg: "#FFF4CE", color: "#8A6D00" },
  info: { icon: Info, bg: "#EFF6FC", color: "#0F6CBD" },
};

export function StatusMessage({ variant = "info", onClose, className = "", children }) {
  const s = STATUS_STYLES[variant] || STATUS_STYLES.info;
  const Icon = s.icon;
  return (
    <div
      role={variant === "error" || variant === "warning" ? "alert" : "status"}
      style={{ backgroundColor: s.bg }}
      className={`flex items-start gap-2.5 px-3.5 py-3 rounded text-[13px] leading-snug text-[#242424] ${className}`}
    >
      <Icon className="w-4 h-4 shrink-0 mt-px" style={{ color: s.color }} aria-hidden="true" />
      <span className="flex-1 min-w-0">{children}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss"
          className="w-6 h-6 -mr-1 -mt-0.5 shrink-0 rounded text-[#616161] hover:text-[#242424] hover:bg-black/[0.06] flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, children }) {
  return (
    <div className="py-12 space-y-4 text-left max-w-[68ch]">
      {Icon && (
        <div className="w-10 h-10 rounded-md bg-[#F5F5F5] text-[#616161] flex items-center justify-center">
          <Icon className="w-6 h-6" />
        </div>
      )}
      <div className="space-y-2">
        <h2 className="text-[16px] font-semibold tracking-tight text-[#242424]">{title}</h2>
        {description && <p className="text-[14px] leading-relaxed text-[#616161]">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function SkeletonRows({ rows = 6, label = "Loading…" }) {
  return (
    <div className="py-2 space-y-1" role="status" aria-label={label}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3 min-h-11">
          <div className="pn-skeleton w-10 h-10 rounded-md shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="pn-skeleton h-3.5 rounded-full" style={{ width: `${55 - (i % 3) * 12}%` }} />
            <div className="pn-skeleton h-3 rounded-full w-1/3" />
          </div>
          <div className="pn-skeleton h-3.5 rounded-full w-16 hidden sm:block" />
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function ProgressBanner({ visible, title, detail, pct }) {
  if (!visible) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="surface-grouped rounded-md px-5 py-4 space-y-3 text-left"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-[#242424] truncate">{title}</div>
          {detail && <div className="text-[13px] text-[#616161] truncate">{detail}</div>}
        </div>
        <span className="text-[13px] font-mono tabular-nums text-[#616161] shrink-0">
          {pct != null ? `${Math.round(pct)}%` : ""}
        </span>
      </div>
      <div className="w-full h-2 bg-black/[0.08] rounded-full overflow-hidden">
        <div
          className="h-full rounded-full bg-[#0F6CBD] transition-all duration-300"
          style={{ width: `${pct ?? 0}%` }}
        />
      </div>
    </div>
  );
}
