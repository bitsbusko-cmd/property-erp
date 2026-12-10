import { type ReactNode, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from './components/AppShell';
import { AuthProvider, useAuth } from './lib/auth';
import { AuditPage, SecurityPage, TeamPage, TodayPage } from './routes/AppPages';
import { LoginPage, MfaPage, RegisterPage } from './routes/AuthPages';
import './styles.css';

function RequireAuth({ children }: { children: ReactNode }) {
  const { me, loading, mfaPending } = useAuth();
  if (loading) return null;
  if (mfaPending) return <Navigate to="/kod" replace />;
  if (!me) return <Navigate to="/logowanie" replace />;
  return children;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { me, loading } = useAuth();
  if (loading) return null;
  return me ? <Navigate to="/" replace /> : children;
}

const root = document.getElementById('root');
if (!root) throw new Error('Brak elementu #root');

createRoot(root).render(
  <StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/logowanie"
            element={
              <GuestOnly>
                <LoginPage />
              </GuestOnly>
            }
          />
          <Route
            path="/rejestracja"
            element={
              <GuestOnly>
                <RegisterPage />
              </GuestOnly>
            }
          />
          <Route path="/kod" element={<MfaPage />} />
          <Route
            element={
              <RequireAuth>
                <AppShell />
              </RequireAuth>
            }
          >
            <Route index element={<TodayPage />} />
            <Route path="zespol" element={<TeamPage />} />
            <Route path="dziennik" element={<AuditPage />} />
            <Route path="bezpieczenstwo" element={<SecurityPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  </StrictMode>,
);
