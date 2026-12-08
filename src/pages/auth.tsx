import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { api, ApiError, fixLink, type SelfUser } from '../lib/api';
import { useStore } from '../store';
import { Button, TextField, ReforgeLogo, Spinner } from '../components/ui';

function AuthShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-rail px-4 py-8 overflow-y-auto" style={{ height: '100vh' }}>
      <div className="w-full max-w-[480px] animate-slide-up">
        <div className="mb-5 flex flex-col items-center gap-3">
          <ReforgeLogo size={48} />
          <div className="text-center">
            <h1 className="text-[24px] font-semibold text-txt-head">{title}</h1>
            <p className="text-[15px] text-txt-muted">{subtitle}</p>
          </div>
        </div>
        <div className="rounded-md bg-modal p-8 shadow-2xl">{children}</div>
      </div>
    </div>
  );
}

function ErrorNote({ error }: { error?: string }) {
  if (!error) return null;
  return <div className="mb-2 rounded-[3px] border border-[#f23f43]/40 bg-[#f23f43]/10 px-3 py-2 text-[14px] text-[#fa777c]">{error}</div>;
}

export function LoginPage() {
  const nav = useNavigate();
  const boot = useStore((s) => s.boot);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api('/auth/login', 'POST', { login, password });
      await boot();
      nav('/channels/@me');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Welcome back!" subtitle="We're so excited to see you again!">
      <form onSubmit={submit}>
        <ErrorNote error={error} />
        <TextField label="Email or Username" value={login} onChange={(e) => setLogin(e.target.value)} autoFocus required />
        <div className="h-5" />
        <TextField label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <div className="mt-1.5 text-[13px]">
          <Link to="/forgot-password" className="text-link hover:underline">Forgot your password?</Link>
        </div>
        <Button className="mt-5 w-full" size="lg" disabled={busy}>
          {busy ? <Spinner size={18} /> : 'Log In'}
        </Button>
        <div className="mt-4 text-[15px] text-txt-muted">
          Need an account? <Link to="/register" className="text-link hover:underline">Register</Link>
        </div>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const nav = useNavigate();
  const boot = useStore((s) => s.boot);
  const [form, setForm] = useState({ display_name: '', username: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingVerify, setPendingVerify] = useState<{ link?: string; email: string } | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const res = await api<{ user: SelfUser; verification_link?: string; email_sent?: boolean }>('/auth/register', 'POST', form);
      if (res.verification_link) useStore.setState({ pendingVerifyLink: fixLink(res.verification_link) });
      await boot();
      if (!res.verification_link) { nav('/channels/@me'); }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  if (pendingVerify) return <VerifyNotice link={pendingVerify.link} email={pendingVerify.email} />;

  return (
    <AuthShell title="Create an account" subtitle="Join Discord Reforge today">
      <form onSubmit={submit}>
        <ErrorNote error={error} />
        <TextField label="Display Name" value={form.display_name} onChange={set('display_name')} placeholder="How others see you" />
        <div className="h-5" />
        <TextField label="Username" value={form.username} onChange={set('username')} required autoFocus placeholder="lowercase_letters_123" pattern="[a-z0-9._]{3,20}" title="3-20 chars: a-z, 0-9, dot, underscore" />
        <div className="h-5" />
        <TextField label="Email" type="email" value={form.email} onChange={set('email')} required />
        <div className="h-5" />
        <TextField label="Password" type="password" value={form.password} onChange={set('password')} required minLength={8} placeholder="At least 8 characters" />
        <Button className="mt-5 w-full" size="lg" disabled={busy}>{busy ? <Spinner size={18} /> : 'Continue'}</Button>
        <div className="mt-1.5 text-[12px] text-txt-muted">
          By registering, you agree to use Discord Reforge responsibly.
        </div>
        <div className="mt-4 text-[15px] text-txt-muted">
          Already have an account? <Link to="/login" className="text-link hover:underline">Log In</Link>
        </div>
      </form>
    </AuthShell>
  );
}

export function VerifyNotice({ link, email }: { link?: string; email: string }) {
  const [copied, setCopied] = useState(false);
  const [checked, setChecked] = useState(false);
  const nav = useNavigate();
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    const t = setInterval(async () => {
      try {
        const me = await api('/auth/me');
        if (me.user?.email_verified) { setVerified(true); clearInterval(t); }
      } catch { /* ignore */ }
    }, 3000);
    return () => clearInterval(t);
  }, []);
  return (
    <AuthShell title="Verify your email" subtitle={`We sent a verification link to ${email}. ${link ? 'This sandbox has no SMTP configured, so your link is below.' : ''}`}>
      {link && (
        <div className="mb-4 rounded bg-tertiary p-3 text-[13px] break-all text-txt">
          <div className="mb-2 font-semibold text-txt-muted">Your verification link:</div>
          {link}
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copied!' : 'Copy'}</Button>
            <Button size="sm" variant="link" onClick={() => window.open(link, '_blank')}>Open link</Button>
          </div>
        </div>
      )}
      <div className="flex flex-col items-center gap-3">
        {verified || checked ? (
          <>
            <div className="text-[15px] text-green font-medium">Email verified ✓</div>
            <Button className="w-full" size="lg" onClick={() => nav('/channels/@me')}>Continue to Discord Reforge</Button>
          </>
        ) : (
          <>
            <div className="text-[14px] text-txt-muted animate-pulse">Waiting for verification…</div>
            <Button variant="secondary" onClick={() => { api('/auth/me').then((r) => { if (r.user?.email_verified) { setVerified(true); } else { setChecked(true); location.reload(); } }); }}>
              I verified — refresh
            </Button>
            <button className="text-[14px] text-link hover:underline" onClick={() => nav('/channels/@me')}>Skip for now (some features require verification)</button>
          </>
        )}
      </div>
    </AuthShell>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [state, setState] = useState<'working' | 'ok' | 'error'>('working');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!token) { setState('error'); setMsg('Missing verification token.'); return; }
    api('/auth/verify-email', 'POST', { token })
      .then(() => setState('ok'))
      .catch((e) => { setState('error'); setMsg(e instanceof ApiError ? e.message : 'Verification failed'); });
  }, [token]);
  return (
    <AuthShell title="Email verification" subtitle="Discord Reforge">
      {state === 'working' && <div className="flex justify-center py-6"><Spinner /></div>}
      {state === 'ok' && (
        <div className="text-center">
          <div className="mb-4 text-[42px]">✅</div>
          <p className="text-[15px] text-txt">Your email has been verified. You now have full access to messaging, voice and more.</p>
          <Link to="/channels/@me"><Button className="mt-5 w-full" size="lg">Continue to the app</Button></Link>
        </div>
      )}
      {state === 'error' && (
        <div className="text-center">
          <div className="mb-2 text-[15px] text-red">{msg}</div>
          <Link to="/login"><Button className="mt-5 w-full" variant="secondary" size="lg">Back to login</Button></Link>
        </div>
      )}
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await api<{ reset_link?: string }>('/auth/forgot-password', 'POST', { email });
      setSent(true); setLink(res.reset_link ? fixLink(res.reset_link) : null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed');
    }
  };
  return (
    <AuthShell title="Forgot your password?" subtitle="We'll email you reset instructions">
      {sent ? (
        <div>
          <p className="mb-4 text-[15px] text-txt">If that email is registered, reset instructions are on the way.</p>
          {link && (
            <div className="rounded bg-tertiary p-3 text-[13px] break-all text-txt">
              <div className="mb-2 font-semibold text-txt-muted">SMTP not configured in this sandbox — your reset link:</div>
              {link}
              <div className="mt-2"><Button size="sm" variant="secondary" onClick={() => window.open(link, '_blank')}>Open reset page</Button></div>
            </div>
          )}
          <Link to="/login"><Button className="mt-4 w-full" variant="secondary">Back to login</Button></Link>
        </div>
      ) : (
        <form onSubmit={submit}>
          <ErrorNote error={error} />
          <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          <Button className="mt-5 w-full" size="lg">Send reset link</Button>
          <div className="mt-4 text-[15px] text-txt-muted"><Link to="/login" className="text-link hover:underline">Back to login</Link></div>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    try {
      await api('/auth/reset-password', 'POST', { token, password });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reset failed');
    }
  };
  return (
    <AuthShell title="Choose a new password" subtitle="Your new password must be different from previous passwords">
      {done ? (
        <div className="text-center">
          <p className="text-[15px] text-green">Password reset. All previous sessions were logged out.</p>
          <Link to="/login"><Button className="mt-5 w-full" size="lg">Log in</Button></Link>
        </div>
      ) : (
        <form onSubmit={submit}>
          <ErrorNote error={error} />
          <TextField label="New password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
          <div className="h-5" />
          <TextField label="Confirm new password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
          <Button className="mt-5 w-full" size="lg">Reset password</Button>
        </form>
      )}
    </AuthShell>
  );
}

export function AuthRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}
