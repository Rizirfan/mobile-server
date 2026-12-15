import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

const ToastContext = createContext(null);

// Minimal professional (Fluent) status colors
const STATUS = {
  error: { icon: AlertCircle, accent: "#D13438" },
  success: { icon: CheckCircle2, accent: "#107C10" },
  info: { icon: Info, accent: "#0F6CBD" },
};

export function ToastProvider({ children }) {
  const [toast, setToast] = useState({ visible: false, message: "", type: "info" });
  const timerRef = useRef(null);

  const dismiss = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setToast((prev) => ({ ...prev, visible: false }));
  }, []);

  const showToast = useCallback((message, type = "info", duration = 3000) => {
    setToast({ visible: true, message, type });
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, duration);
  }, []);

  const { icon: Icon, accent } = STATUS[toast.type] || STATUS.info;
  const isError = toast.type === "error";

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        className={`fixed bottom-24 lg:bottom-6 right-4 left-4 sm:left-auto z-[70] flex justify-center sm:justify-end transition-all duration-200 pointer-events-none ${
          toast.visible ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
        }`}
      >
        {toast.visible && (
          <div
            role={isError ? "alert" : "status"}
            aria-live={isError ? "assertive" : "polite"}
            style={{ borderLeftColor: accent }}
            className="pointer-events-auto flex items-center gap-2.5 w-full sm:w-auto max-w-sm bg-white border border-[#E0E0E0] border-l-[3px] rounded shadow-[0_0.6px_1.8px_rgba(0,0,0,0.08),0_3.2px_7.2px_rgba(0,0,0,0.07)] pl-3 pr-1.5 py-2.5"
          >
            <Icon className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden="true" />
            <span className="flex-1 min-w-0 text-[13px] font-medium leading-snug text-[#242424]">
              {toast.message}
            </span>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss"
              className="w-7 h-7 shrink-0 rounded text-[#616161] hover:text-[#242424] hover:bg-[#F5F5F5] flex items-center justify-center cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return { showToast: () => {} };
  }
  return ctx;
}
