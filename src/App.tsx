import React, { useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { api } from './lib/api';
import { useStore } from './store';
import { AuthRoutes } from './pages/auth';
import { AppShell } from './pages/shell';
import { InviteJoinPage } from './pages/invite';
import { VerifyNotice, VerifyEmailPage, ResetPasswordPage } from './pages/auth';
import { Spinner } from './components/ui';

function RegisterRedirect() {
  const link = useStore((s) => s.pendingVerifyLink);
  const email = useStore((s) => s.user?.email || '');
  if (link) return <VerifyNotice link={link} email={email} />;
  return <Navigate to="/channels/@me" replace />;
}

/** Logged-in users clicking an email link must still land on the token page —
 *  these flows work without re-auth, so only strip them when no token is present. */
function TokenRoute({ bare, children }: { bare: string; children: React.ReactNode }) {
  const params = new URLSearchParams(location.search);
  if (!params.get('token')) return <Navigate to={bare} replace />;
  return <>{children}</>;
}

export default function App() {
  const booted = useStore((s) => s.booted);
  const user = useStore((s) => s.user);
  const boot = useStore((s) => s.boot);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    api('/auth/me')
      .then(async () => {
        await boot();
      })
      .catch(() => { /* not logged in */ })
      .finally(() => setChecked(true));
  }, [boot]);

  if (!checked) {
    return (
      <div className="flex h-full items-center justify-center bg-rail">
        <div className="flex flex-col items-center gap-4">
          <div className="animate-pulse text-2xl font-semibold text-txt-head">Reforge</div>
          <Spinner size={28} />
        </div>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/invite/:code" element={<InviteJoinPage />} />
      {!user || !booted ? (
        <Route path="*" element={<AuthRoutes />} />
      ) : (
        <>
          <Route path="/login" element={<Navigate to="/channels/@me" replace />} />
          <Route path="/register" element={user?.email_verified ? <Navigate to="/channels/@me" replace /> : <RegisterRedirect />} />
          <Route path="/verify-email" element={<TokenRoute bare="/channels/@me"><VerifyEmailPage /></TokenRoute>} />
          <Route path="/forgot-password" element={<Navigate to="/channels/@me" replace />} />
          <Route path="/reset-password" element={<TokenRoute bare="/channels/@me"><ResetPasswordPage /></TokenRoute>} />
          <Route path="/channels/*" element={<AppShell />} />
          <Route path="/servers/discover" element={<AppShell />} />
          <Route path="/admin/*" element={<AppShell />} />
          <Route path="*" element={<Navigate to="/channels/@me" replace />} />
        </>
      )}
    </Routes>
  );
}
