import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Share, Smartphone, X } from "lucide-react";

const PwaContext = createContext(null);

function detectStandalone() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

export function PwaProvider({ children }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isStandalone, setIsStandalone] = useState(detectStandalone);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setGuideOpen(false);
    };

    const mediaQuery = window.matchMedia?.("(display-mode: standalone)");
    const onDisplayChange = () => setIsStandalone(detectStandalone());

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    mediaQuery?.addEventListener?.("change", onDisplayChange);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      mediaQuery?.removeEventListener?.("change", onDisplayChange);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === "accepted") {
          setDeferredPrompt(null);
          return "accepted";
        }
        return "dismissed";
      } catch {
        setGuideOpen(true);
        return "guide";
      }
    }
    setGuideOpen(true);
    return "guide";
  }, [deferredPrompt]);

  const isIos =
    typeof navigator !== "undefined" && /iPad|iPhone|iPod/i.test(navigator.userAgent);
  const isSecure = typeof window !== "undefined" && window.isSecureContext;

  return (
    <PwaContext.Provider
      value={{
        canNativeInstall: Boolean(deferredPrompt),
        isStandalone,
        promptInstall,
      }}
    >
      {children}

      {guideOpen && (
        <div
          onClick={() => setGuideOpen(false)}
          className="fixed inset-0 z-50 bg-[#0B0F19]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white/95 backdrop-blur-xl border border-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/icons/icon.svg"
                  alt="PocketNode"
                  className="w-11 h-11 rounded-2xl shadow-xs shrink-0"
                />
                <div>
                  <h3 className="text-[16.5px] font-bold text-[#0B0F19]">Install PocketNode</h3>
                  <p className="text-[12.5px] text-gray-500">Add as a standalone app on your device</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="p-1.5 rounded-xl text-gray-400 hover:bg-gray-100 hover:text-gray-700 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIos ? (
              <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-4 space-y-2 text-[13px] text-slate-700">
                <div className="font-semibold text-[#0B0F19] flex items-center gap-2">
                  <Share className="w-4 h-4 text-[#0066FF]" />
                  <span>iPhone / iPad (Safari)</span>
                </div>
                <p>1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</p>
                <p>2. Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</p>
              </div>
            ) : (
              <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-4 space-y-2 text-[13px] text-slate-700">
                <div className="font-semibold text-[#0B0F19] flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#0066FF]" />
                  <span>Android / Desktop Browser</span>
                </div>
                <p>1. Open your browser menu (<strong>⋮</strong>) or address-bar install icon.</p>
                <p>2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
                {!isSecure && (
                  <p className="text-[12px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mt-2">
                    Note: Over plain <code>http://</code> Wi-Fi IP, Chrome only shows a shortcut until accessed via <code>https://</code> or <code>localhost</code>.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-[#0B0F19] via-[#0052CC] to-[#0066FF] text-white text-[14px] font-semibold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </PwaContext.Provider>
  );
}

export function usePwa() {
  const ctx = useContext(PwaContext);
  if (!ctx) throw new Error("usePwa must be used within PwaProvider");
  return ctx;
}
