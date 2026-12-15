import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "@/lib/auth";
import { PwaProvider } from "@/lib/pwa";
import { ToastProvider } from "@/lib/toast";
import { AuthPage } from "@/features/AuthPage";
import { CloudDrivePage } from "@/features/CloudDrivePage";
import { MusicPlayerPage } from "@/features/MusicPlayerPage";
import { AdminPanelPage } from "@/features/AdminPanelPage";

function RequireAuth({ children, adminOnly = false }) {
  const { loading, authenticated, isAdmin } = useAuth();

  if (loading) {
    return (
      <div
        className="min-h-screen bg-[#F5F5F5] flex flex-col items-center justify-center gap-5"
        role="status"
        aria-label="Loading PocketNode"
      >
        <div className="pn-skeleton w-16 h-16 rounded-lg" />
        <div className="space-y-2 w-48">
          <div className="pn-skeleton h-3.5 rounded-full w-full" />
          <div className="pn-skeleton h-3 rounded-full w-2/3 mx-auto" />
        </div>
        <span className="text-[13px] font-medium text-[#616161]">Loading PocketNode…</span>
      </div>
    );
  }

  if (!authenticated) {
    return <Navigate to={adminOnly ? "/admin-login" : "/login"} replace />;
  }

  if (adminOnly && !isAdmin) {
    return <Navigate to="/vault" replace />;
  }

  return children;
}

export default function App() {
  return (
    <ToastProvider>
      <PwaProvider>
        <AuthProvider>
          <BrowserRouter>
          <Routes>
            <Route path="/" element={<AuthPage />} />
            <Route path="/login" element={<AuthPage />} />
            <Route path="/admin-login" element={<AuthPage adminMode />} />

            <Route
              path="/vault"
              element={
                <RequireAuth>
                  <CloudDrivePage />
                </RequireAuth>
              }
            />
            <Route
              path="/drive"
              element={
                <RequireAuth>
                  <CloudDrivePage />
                </RequireAuth>
              }
            />

            <Route
              path="/music"
              element={
                <RequireAuth>
                  <MusicPlayerPage />
                </RequireAuth>
              }
            />

            <Route
              path="/admin/*"
              element={
                <RequireAuth adminOnly>
                  <AdminPanelPage />
                </RequireAuth>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        </AuthProvider>
      </PwaProvider>
    </ToastProvider>
  );
}
