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
          className="fixed inset-0 z-50 bg-[#201F1E]/45 flex items-end sm:items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#E0E0E0] rounded-md max-w-md w-full p-6 shadow-xl space-y-6"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-4">
                <img
                  src="/icons/icon.svg"
                  alt="PocketNode"
                  className="w-10 h-10 rounded-md shrink-0"
                />
                <div className="text-left">
                  <h3 className="text-[16px] font-bold text-[#201F1E]">Install PocketNode</h3>
                  <p className="text-[13px] text-slate-500 mt-1">Add as a standalone app on your device</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="w-10 h-10 rounded-md text-slate-400 hover:bg-[#F5F5F5] hover:text-slate-700 flex items-center justify-center shrink-0 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIos ? (
              <div className="rounded-md bg-[#FAFAFA] border border-[#E0E0E0] p-4 space-y-2 text-[13px] text-slate-700 text-left">
                <div className="font-semibold text-[#201F1E] flex items-center gap-2">
                  <Share className="w-4 h-4 text-[#0F6CBD]" />
                  <span>iPhone / iPad (Safari)</span>
                </div>
                <p>1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</p>
                <p>2. Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</p>
              </div>
            ) : (
              <div className="rounded-md bg-[#FAFAFA] border border-[#E0E0E0] p-4 space-y-2 text-[13px] text-slate-700 text-left">
                <div className="font-semibold text-[#201F1E] flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#0F6CBD]" />
                  <span>Android / Desktop Browser</span>
                </div>
                <p>1. Open your browser menu or address-bar install icon.</p>
                <p>2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
                {!isSecure && (
                  <p className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-4 mt-2">
                    Note: Over plain <code>http://</code> Wi-Fi IP, Chrome only shows a shortcut until accessed via <code>https://</code> or <code>localhost</code>.
                  </p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full h-12 rounded-md bg-[#0F6CBD] hover:bg-[#115EA3] text-white text-[14px] font-semibold cursor-pointer transition-colors"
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
