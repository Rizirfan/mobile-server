import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Cloud, Download, Folder, Lock, Music, Server, Shield } from "lucide-react";
import { CloudLogo } from "@/components/BrandLogo";
import { apiJson, getBackendBase, useAuth } from "@/lib/auth";
import { usePwa } from "@/lib/pwa";
import { APP_THEMES } from "@/lib/theme";
import { useToast } from "@/lib/toast";

export function AuthPage({ adminMode = false }) {
  const navigate = useNavigate();
  const { authenticated, isAdmin, loading, allowRegistration, login, register } = useAuth();
  const { isStandalone, promptInstall } = usePwa();
  const { showToast } = useToast();

  const [tab, setTab] = useState("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [serverOnline, setServerOnline] = useState(null);
  const [showServerCfg, setShowServerCfg] = useState(false);
  const [backendInput, setBackendInput] = useState(() => getBackendBase());

  useEffect(() => {
    let active = true;
    apiJson("/api/status")
      .then((d) => {
        if (active) setServerOnline(d?.status === "online");
      })
      .catch(() => {
        if (active) setServerOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loading && authenticated) {
      if (adminMode && isAdmin) {
        navigate("/admin", { replace: true });
      } else if (!adminMode) {
        navigate(isAdmin ? "/admin" : "/vault", { replace: true });
      }
    }
  }, [loading, authenticated, isAdmin, adminMode, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (tab === "register") {
        const res = await register(username.trim(), password, confirmPassword);
        showToast(`Welcome, ${res.user}`, "success");
        navigate("/vault", { replace: true });
      } else {
        const res = await login(username.trim(), password);
        showToast(`Signed in as ${res.user}`, "success");
        if (adminMode && res.role !== "admin") {
          navigate("/vault", { replace: true });
        } else {
          navigate(res.role === "admin" ? "/admin" : "/vault", { replace: true });
        }
      }
    } catch (err) {
      setError(err.message || "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  const saveBackendUrl = () => {
    const clean = backendInput.trim().replace(/\/+$/, "");
    if (clean) {
      localStorage.setItem("pn_backend_url", clean);
    } else {
      localStorage.removeItem("pn_backend_url");
    }
    showToast("Backend server URL updated", "success");
    window.location.reload();
  };

  return (
    <div
      style={{ background: APP_THEMES.cloud.pageBg }}
      className="min-h-screen flex flex-col justify-between p-4 sm:p-6 text-[#0B0F19]"
    >
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between pt-2">
        <div className="flex items-center gap-3">
          <CloudLogo className="w-9 h-9" />
          <div>
            <div className="font-bold text-[19px] tracking-tight text-[#0B0F19] leading-tight">
              PocketNode
            </div>
            <div className="text-[12px] font-medium text-gray-500">
              {adminMode ? "Admin Console" : "Personal Cloud & Music"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2 bg-white/80 backdrop-blur-md border border-white/80 rounded-full px-3 py-1.5 text-[12.5px] font-medium text-[#0B0F19] shadow-2xs">
            <span
              className={`w-2 h-2 rounded-full ${
                serverOnline === true
                  ? "bg-[#16A34A]"
                  : serverOnline === false
                  ? "bg-red-500"
                  : "bg-amber-400"
              }`}
            />
            <span>
              {serverOnline === true
                ? "Server Online"
                : serverOnline === false
                ? "Offline"
                : "Checking..."}
            </span>
          </div>
          {!isStandalone && (
            <button
              type="button"
              onClick={promptInstall}
              className="px-3 py-1.5 rounded-xl bg-white/85 border border-gray-200/80 text-[#0066FF] hover:bg-white text-[12.5px] font-semibold flex items-center gap-1.5 cursor-pointer shadow-2xs"
              title="Install PocketNode App"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">Install</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowServerCfg((v) => !v)}
            className="p-2 rounded-xl bg-white border border-gray-200/80 text-gray-600 hover:text-gray-900 cursor-pointer"
            title="Server Connection"
          >
            <Server className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="max-w-md w-full mx-auto my-8 space-y-4">
        {showServerCfg && (
          <div className="bg-white rounded-2xl border border-gray-200/80 p-4 shadow-xs space-y-3">
            <div className="text-[13.5px] font-semibold text-gray-900">Backend Server URL</div>
            <p className="text-[12px] text-gray-500">
              Leave blank to use the same server origin, or enter your phone LAN/tunnel URL.
            </p>
            <div className="flex gap-2">
              <input
                type="url"
                value={backendInput}
                onChange={(e) => setBackendInput(e.target.value)}
                placeholder="http://192.168.0.3:8080"
                className="flex-1 h-10 px-3 rounded-xl border border-gray-200 text-[13px] outline-none focus:border-[#0066FF]"
              />
              <button
                type="button"
                onClick={saveBackendUrl}
                className="px-4 h-10 rounded-xl bg-[#0066FF] hover:bg-[#0052CC] text-white text-[13px] font-semibold cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>
        )}

        <div className="bg-white/80 backdrop-blur-xl rounded-2xl border border-white/85 p-6 sm:p-8 shadow-lg shadow-blue-950/5">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-11 h-11 rounded-xl bg-[#E5F0FF] text-[#0066FF] flex items-center justify-center">
              {adminMode ? <Shield className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <div>
              <h1 className="text-[22px] font-bold text-gray-900 leading-tight">
                {adminMode ? "Admin Sign In" : tab === "register" ? "Create Account" : "Sign In"}
              </h1>
              <p className="text-[13px] text-gray-500">
                Access your PocketNode Drive &amp; Music on the same server
              </p>
            </div>
          </div>

          {!adminMode && allowRegistration && (
            <div className="grid grid-cols-2 bg-[#F1F3F6] p-1 rounded-xl mb-5">
              <button
                type="button"
                onClick={() => {
                  setTab("login");
                  setError("");
                }}
                className={`py-2 rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
                  tab === "login" ? "bg-white text-[#0066FF] shadow-xs" : "text-gray-600"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab("register");
                  setError("");
                }}
                className={`py-2 rounded-lg text-[13px] font-semibold transition-all cursor-pointer ${
                  tab === "register" ? "bg-white text-[#0066FF] shadow-xs" : "text-gray-600"
                }`}
              >
                Register
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[13px] font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[13px] font-medium text-gray-700 mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F8FAFC] border border-gray-200 focus:bg-white focus:border-[#0066FF] focus:ring-2 focus:ring-[#0066FF]/15 outline-none text-[14px]"
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-gray-700 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                autoComplete={tab === "register" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full h-11 px-3.5 rounded-xl bg-[#F8FAFC] border border-gray-200 focus:bg-white focus:border-[#0066FF] focus:ring-2 focus:ring-[#0066FF]/15 outline-none text-[14px]"
              />
            </div>

            {tab === "register" && !adminMode && (
              <div>
                <label className="block text-[13px] font-medium text-gray-700 mb-1.5">
                  Confirm Password
                </label>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm password"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#F8FAFC] border border-gray-200 focus:bg-white focus:border-[#0066FF] focus:ring-2 focus:ring-[#0066FF]/15 outline-none text-[14px]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 rounded-xl bg-gradient-to-r from-[#0B0F19] via-[#0052CC] to-[#0066FF] hover:opacity-95 disabled:opacity-60 text-white font-semibold text-[14px] shadow-sm shadow-blue-600/20 transition-all cursor-pointer"
            >
              {submitting
                ? "Signing in..."
                : tab === "register" && !adminMode
                ? "Create Account"
                : adminMode
                ? "Sign In to Admin"
                : "Sign In"}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-gray-100 grid grid-cols-2 gap-3 text-[12.5px]">
            <div className="flex items-center gap-2 text-gray-600 bg-[#F8FAFC] rounded-xl px-3 py-2">
              <Folder className="w-4 h-4 text-[#0066FF] shrink-0" />
              <span>Cloud Drive</span>
            </div>
            <div className="flex items-center gap-2 text-gray-600 bg-[#F8FAFC] rounded-xl px-3 py-2">
              <Music className="w-4 h-4 text-[#0066FF] shrink-0" />
              <span>Music Player</span>
            </div>
          </div>
        </div>
      </div>

      <div className="text-center text-[12px] text-gray-500 pb-2">
        PocketNode · Self-hosted on your server
      </div>
    </div>
  );
}
