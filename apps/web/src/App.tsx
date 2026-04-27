import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './store/auth';
import { useThemeSync } from './store/theme';
import { Toaster } from './components/retro/Toaster';
import { Landing } from './pages/Landing';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Dashboard } from './pages/Dashboard';
import { DM } from './pages/DM';
import { ProfileEdit } from './pages/ProfileEdit';
import { PublicProfile } from './pages/PublicProfile';
import { Room } from './pages/Room';
import { RoomSettings } from './pages/RoomSettings';
import { Reports } from './pages/Reports';
import { AdminBadges } from './pages/AdminBadges';
import { Plus } from './pages/Plus';
import { TopBar } from './components/TopBar';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const me = useAuth((s) => s.me);
  const loading = useAuth((s) => s.loading);
  const location = useLocation();
  if (loading) return <FullScreenSpinner />;
  if (!me) return <Navigate to="/login" replace state={{ from: location }} />;
  return <>{children}</>;
}

function FullScreenSpinner() {
  return (
    <div className="grid h-screen place-items-center text-bc-text-muted">
      <span className="animate-twinkle">★ Loading…</span>
    </div>
  );
}

export default function App() {
  const fetchMe = useAuth((s) => s.fetchMe);
  const fetchConfig = useAuth((s) => s.fetchConfig);
  useThemeSync();

  useEffect(() => {
    void fetchConfig();
    void fetchMe();
  }, [fetchConfig, fetchMe]);

  return (
    <div className="min-h-screen flex flex-col">
      <TopBar />
      <main className="flex-1 min-h-0 flex flex-col">
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/u/:username" element={<PublicProfile />} />
          <Route path="/v/:vanity" element={<PublicProfile />} />
          <Route path="/plus" element={<Plus />} />

          <Route
            path="/dashboard"
            element={
              <RequireAuth>
                <Dashboard />
              </RequireAuth>
            }
          />
          <Route
            path="/dm/:username"
            element={
              <RequireAuth>
                <DM />
              </RequireAuth>
            }
          />
          <Route
            path="/profile"
            element={
              <RequireAuth>
                <ProfileEdit />
              </RequireAuth>
            }
          />
          <Route
            path="/room/:slug"
            element={
              <RequireAuth>
                <Room />
              </RequireAuth>
            }
          />
          <Route
            path="/room/:slug/settings"
            element={
              <RequireAuth>
                <RoomSettings />
              </RequireAuth>
            }
          />
          <Route
            path="/reports"
            element={
              <RequireAuth>
                <Reports />
              </RequireAuth>
            }
          />
          <Route
            path="/admin/badges"
            element={
              <RequireAuth>
                <AdminBadges />
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Toaster />
    </div>
  );
}
