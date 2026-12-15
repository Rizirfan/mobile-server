import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Download, Eye, EyeOff, Folder, Lock, Music, RefreshCw, Server, Shield, Wifi, WifiOff } from "lucide-react";
import { CloudLogo } from "@/components/BrandLogo";
import { StatusMessage, useExiting } from "@/components/ui";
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
  const [showPassword, setShowPassword] = useState(false);
  const [showServerCfg, setShowServerCfg] = useState(false);
  const [backendInput, setBackendInput] = useState(() => getBackendBase());
  const serverCfgAnim = useExiting(showServerCfg, 150);

  const checkServer = React.useCallback(() => {
    setServerOnline(null);
    apiJson("/api/status")
      .then((d) => setServerOnline(d?.status === "online"))
      .catch(() => setServerOnline(false));
  }, []);

  useEffect(() => {
    checkServer();
  }, [checkServer]);

  // Inline validation mirrors server rules (user_db.register):
  // username 3–32 chars [letters, digits, . _ -], password ≥ 8 chars.
  const isRegister = tab === "register" && !adminMode;
  const usernameOk = /^[A-Za-z0-9._-]{3,32}$/.test(username.trim());
  const passwordOk = password.length >= 8;
  const confirmOk = !isRegister || password === confirmPassword;
  const canSubmit = isRegister
    ? usernameOk && passwordOk && confirmOk
    : Boolean(username.trim() && password);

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
    <div className="min-h-screen flex flex-col justify-between bg-[#F5F5F5] text-[#242424]">
      <header className="w-full bg-[#232F3E] sticky top-0 z-20 shadow-[0_1px_0_rgba(0,0,0,0.25)]">
        <div className="max-w-[1440px] w-full mx-auto px-3 sm:px-4 md:px-6 lg:px-8 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <CloudLogo className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-[15px] tracking-tight text-white leading-tight truncate">
                PocketNode
              </div>
              <div className="hidden sm:block text-[12px] font-medium text-[#C3CFDA] mt-0.5 truncate">
                {adminMode ? "Admin Console" : "Personal Cloud and Music"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="h-9 px-2 sm:px-3 rounded bg-white/10 flex items-center gap-1.5 sm:gap-2 text-[12px] sm:text-[13px] font-medium text-[#E6EBF0]">
              {serverOnline === false ? (
                <WifiOff className="w-4 h-4 text-red-400 shrink-0" />
              ) : (
                <Wifi
                  className={`w-4 h-4 shrink-0 ${
                    serverOnline === true ? "text-[#16A34A]" : "text-amber-500"
                  }`}
                />
              )}
              <span className="sm:hidden">
                {serverOnline === true
                  ? "Online"
                  : serverOnline === false
                  ? "Offline"
                  : "…"}
              </span>
              <span className="hidden sm:inline">
                {serverOnline === true
                  ? "Server Online"
                  : serverOnline === false
                  ? "Offline"
                  : "Checking..."}
              </span>
              {serverOnline !== true && (
                <button
                  type="button"
                  onClick={checkServer}
                  className="w-7 h-7 -mr-1 rounded text-[#C3CFDA] hover:text-[#0F6CBD] hover:bg-white flex items-center justify-center cursor-pointer transition-colors"
                  title="Retry connection"
                  aria-label="Retry server connection"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${serverOnline === null ? "animate-spin" : ""}`} />
                </button>
              )}
            </div>

            {!isStandalone && (
              <button
                type="button"
                onClick={promptInstall}
                className="h-9 w-9 sm:w-auto sm:px-3 rounded bg-white/10 hover:bg-white/20 border border-white/15 text-white text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                title="Install PocketNode App"
                aria-label="Install PocketNode App"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Install</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowServerCfg((v) => !v)}
              className={`h-9 w-9 rounded border inline-flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                showServerCfg
                  ? "bg-[#0F6CBD] border-[#0F6CBD] text-white"
                  : "bg-white/10 hover:bg-white/20 border-white/15 text-[#E6EBF0]"
              }`}
              title="Server Connection"
              aria-label="Server Connection"
            >
              <Server className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-start md:items-center">
        <div className="max-w-[1440px] w-full mx-auto px-3 sm:px-4 md:px-6 lg:px-8 py-4 sm:py-6 md:py-12">
          <div className="grid grid-cols-4 md:grid-cols-8 lg:grid-cols-12 gap-5 lg:gap-8 items-center">
            {/* Left Intro Column (Desktop & Tablet Split; compact below card on mobile) */}
            <div className="order-2 md:order-1 col-span-4 md:col-span-4 lg:col-span-6 lg:col-start-2 space-y-6 md:space-y-8 text-left hidden md:block">
              <div className="space-y-4 max-w-[68ch]">
                <h1 className="text-[clamp(1.75rem,3.2vw,2.5rem)] font-semibold tracking-[-0.025em] text-[#242424] leading-tight">
                  {adminMode ? "PocketNode Admin Console" : "Your personal cloud drive and music library"}
                </h1>
                <p className="text-[16px] text-[#616161] leading-relaxed">
                  {adminMode
                    ? "Sign in with your administrator credentials to manage users, storage, and server access policies."
                    : "Access your PocketNode Cloud Drive and Music Player directly from this server."}
                </p>
              </div>

              <div className="border-t border-black/[0.08] pt-6 space-y-6 max-w-[68ch]">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-md bg-[#0F6CBD]/10 text-[#0F6CBD] flex items-center justify-center shrink-0">
                    <Folder className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[15px] font-semibold text-[#242424]">Cloud Drive</div>
                    <p className="text-[14px] text-[#616161]">
                      Browse directories, preview images and video, and manage files across your server.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-md bg-[#0F6CBD]/10 text-[#0F6CBD] flex items-center justify-center shrink-0">
                    <Music className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="text-[15px] font-semibold text-[#242424]">Music Player</div>
                    <p className="text-[14px] text-[#616161]">
                      Stream audio tracks, manage playlists, and download songs from your personal library.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Auth Column */}
            <div className="order-1 md:order-2 col-span-4 md:col-span-4 lg:col-span-4 space-y-4 sm:space-y-6">
              {serverCfgAnim.render && (
                <div
                  style={{
                    animation: serverCfgAnim.closing
                      ? "pnPanelOut 0.15s ease-in both"
                      : "pnPanelIn 0.18s cubic-bezier(0.22, 1, 0.36, 1) both",
                    transformOrigin: "top center",
                  }}
                  className="surface-elevated rounded-md p-6 space-y-4 text-left"
                >
                  <div className="space-y-2">
                    <div className="text-[15px] font-semibold text-[#242424]">Backend Server URL</div>
                    <p className="text-[13px] text-[#616161]">
                      Leave blank to use the same server origin, or enter your phone LAN or tunnel URL.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      value={backendInput}
                      onChange={(e) => setBackendInput(e.target.value)}
                      placeholder="http://192.168.0.3:8080"
                      className="input-modern flex-1"
                    />
                    <button
                      type="button"
                      onClick={saveBackendUrl}
                      className="btn-primary px-6 shrink-0"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}

              <div className="surface-elevated rounded-md p-4 sm:p-6 space-y-4 sm:space-y-6 text-left">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-md bg-[#0F6CBD]/10 text-[#0F6CBD] flex items-center justify-center shrink-0">
                    {adminMode ? <Shield className="w-6 h-6" /> : <Lock className="w-6 h-6" />}
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-[20px] font-semibold tracking-tight text-[#242424] leading-tight">
                      {adminMode ? "Admin Sign In" : tab === "register" ? "Create Account" : "Sign In"}
                    </h2>
                    <p className="text-[13px] text-[#616161]">
                      Access your PocketNode Drive and Music on the same server
                    </p>
                  </div>
                </div>

                {!adminMode && allowRegistration && (
                  <div className="grid grid-cols-2 bg-[#F5F5F5] p-1 rounded-md gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTab("login");
                        setError("");
                      }}
                      className={`h-12 rounded-lg text-[14px] font-semibold transition-all cursor-pointer ${
                        tab === "login"
                          ? "bg-white text-[#0F6CBD] shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                          : "text-[#616161] hover:text-[#242424]"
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
                      className={`h-12 rounded-lg text-[14px] font-semibold transition-all cursor-pointer ${
                        tab === "register"
                          ? "bg-white text-[#0F6CBD] shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                          : "text-[#616161] hover:text-[#242424]"
                      }`}
                    >
                      Register
                    </button>
                  </div>
                )}

                {error && (
                  <StatusMessage variant="error" onClose={() => setError("")}>
                    {error}
                  </StatusMessage>
                )}

                <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
                  <div className="space-y-2">
                    <label className="block text-[13px] font-medium text-[#242424]">
                      Username
                    </label>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Enter username"
                      aria-invalid={isRegister && username.length > 0 && !usernameOk}
                      className="input-modern"
                    />
                    {isRegister && username.length > 0 && !usernameOk && (
                      <p className="text-[12px] text-[#D13438]">
                        Use 3–32 characters: letters, digits, . _ -
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <label className="block text-[13px] font-medium text-[#242424]">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        autoComplete={tab === "register" ? "new-password" : "current-password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter password"
                        aria-invalid={isRegister && password.length > 0 && !passwordOk}
                        className="input-modern"
                        style={{ paddingRight: 52 }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 rounded-md text-[#616161] hover:text-[#242424] hover:bg-[#F5F5F5] flex items-center justify-center cursor-pointer transition-colors"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        aria-pressed={showPassword}
                      >
                        {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                    {isRegister && password.length > 0 && !passwordOk && (
                      <p className="text-[12px] text-[#D13438]">
                        Password must be at least 8 characters ({password.length}/8)
                      </p>
                    )}
                  </div>

                  {tab === "register" && !adminMode && (
                    <div className="space-y-2">
                      <label className="block text-[13px] font-medium text-[#242424]">
                        Confirm Password
                      </label>
                      <input
                        required
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Confirm password"
                        className="input-modern"
                        style={{ paddingRight: 52 }}
                        aria-invalid={confirmPassword.length > 0 && !confirmOk}
                        type={showPassword ? "text" : "password"}
                      />
                      {confirmPassword.length > 0 && !confirmOk && (
                        <p className="text-[12px] text-[#D13438]">Passwords do not match yet</p>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !canSubmit}
                    className="btn-primary w-full"
                  >
                    {submitting
                      ? isRegister
                        ? "Creating account..."
                        : "Signing in..."
                      : isRegister
                      ? "Create Account"
                      : adminMode
                      ? "Sign In to Admin"
                      : "Sign In"}
                  </button>
                  {isRegister && !canSubmit && (
                    <p className="text-center text-[12px] text-[#616161]">
                      Complete the highlighted requirements to create your account.
                    </p>
                  )}
                </form>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="border-t border-black/[0.06] bg-white">
        <div className="max-w-[1440px] w-full mx-auto px-4 md:px-6 lg:px-8 py-4 text-left text-[13px] text-[#616161]">
          PocketNode, self-hosted on your server
        </div>
      </footer>
    </div>
  );
}
