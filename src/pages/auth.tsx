import React, { useState, useEffect, useRef } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { api, ApiError, fixLink, type SelfUser } from '../lib/api';
import { appPath } from '../lib/nav';
import { useStore } from '../store';
import { Button, TextField, ReforgeLogo, Spinner, toast, Icon } from '../components/ui';
import { playSound } from '../lib/voice';

function AuthShell({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="scroll-y flex min-h-full items-center justify-center overflow-y-auto bg-rail px-4 py-8" style={{ height: '100dvh' }}>
      <div className="w-full max-w-[480px] animate-slide-up pb-6">
        <div className="mb-5 flex flex-col items-center gap-3">
          <ReforgeLogo size={48} />
          <div className="text-center">
            <h1 className="text-[24px] font-semibold text-txt-head">{title}</h1>
            <p className="mt-1 text-[15px] text-txt-muted">{subtitle}</p>
          </div>
        </div>
        <div className="rounded-[12px] bg-modal p-6 shadow-2xl sm:p-8">{children}</div>
      </div>
    </div>
  );
}

function ErrorNote({ error }: { error?: string }) {
  if (!error) return null;
  return <div className="mb-2 rounded-[6px] border border-[#f23f43]/40 bg-[#f23f43]/10 px-3 py-2 text-[14px] text-[#fa777c]">{error}</div>;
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
        <TextField label="Email or Username" value={login} onChange={(e) => setLogin(e.target.value)} autoFocus autoComplete="username" required />
        <div className="h-5" />
        <TextField label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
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

  const pwScore = (() => {
    const p = form.password;
    let s = 0;
    if (p.length >= 8) s++;
    if (p.length >= 12) s++;
    if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++;
    if (/\d/.test(p)) s++;
    if (/[^A-Za-z0-9]/.test(p)) s++;
    return Math.min(s, 4);
  })();
  const pwLabel = ['Too short', 'Weak', 'Okay', 'Good', 'Strong'][pwScore];
  const pwColor = ['#da373c', '#da373c', '#f0b232', '#23a55a', '#23a55a'][pwScore];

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
        <TextField label="Email" type="email" value={form.email} onChange={set('email')} required autoComplete="email" />
        <div className="h-5" />
        <TextField label="Password" type="password" value={form.password} onChange={set('password')} required minLength={8} autoComplete="new-password" placeholder="At least 8 characters" />
        {form.password && (
          <div className="mt-2">
            <div className="flex gap-1">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-1 flex-1 rounded-full" style={{ background: i < pwScore ? pwColor : 'var(--bg-active)' }} />
              ))}
            </div>
            <div className="mt-1 text-[12px] font-medium" style={{ color: pwColor }}>{pwLabel} password</div>
          </div>
        )}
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

// ---------------- shared verify UI pieces ----------------
function MailIllustration() {
  return (
    <div className="relative mx-auto mb-4 flex h-24 w-24 items-center justify-center">
      <div className="absolute inset-0 rounded-full bg-brand/15" />
      <svg width="64" height="64" viewBox="0 0 24 24" className="relative text-brand" fill="currentColor">
        <path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm.4 2L12 11.4 19.6 6H4.4ZM20 8.1l-8 6-8-6V18h16V8.1Z" />
      </svg>
      <span className="absolute -right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-brand text-white shadow-lg">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M9.3 17.2 4.5 12.4l-1.4 1.4 6.2 6.2 12.6-12.6-1.4-1.4L9.3 17.2Z" /></svg>
      </span>
    </div>
  );
}

function VerifiedCelebration({ onContinue, ctaLabel = 'Continue to Discord Reforge' }: { onContinue: () => void; ctaLabel?: string }) {
  const confetti = useRef([...Array(12)].map((_, i) => ({
    left: 8 + i * 7.6,
    delay: (i % 5) * 0.08,
    color: ['#5865f2', '#23a55a', '#f0b232', '#eb459e', '#00b0f4'][i % 5],
  })));
  return (
    <div className="relative flex flex-col items-center gap-4 py-2 text-center">
      <div className="relative">
        <div className="animate-verify flex h-20 w-20 items-center justify-center rounded-full bg-green/15">
          <svg width="44" height="44" viewBox="0 0 24 24" className="text-green" fill="currentColor">
            <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.2 14.5-4.5-4.5 1.4-1.4 3.1 3.1 7.5-7.5 1.4 1.4-8.9 8.9Z" />
          </svg>
        </div>
        {confetti.current.map((c, i) => (
          <span key={i} className="confetti-bit absolute top-2 h-1.5 w-1.5 rounded-full" style={{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s` }} />
        ))}
      </div>
      <div>
        <div className="text-[20px] font-bold text-txt-head">Email verified!</div>
        <div className="mt-1 text-[15px] text-txt-muted">You now have full access to messaging, voice and servers.</div>
      </div>
      <Button className="w-full" size="lg" onClick={onContinue}>{ctaLabel}</Button>
    </div>
  );
}

/** Sandbox helper: when SMTP is not configured the API returns the link directly. */
function SandboxLinkBox({ link, label }: { link: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mb-4 rounded-[8px] border border-yellow/30 bg-yellow/10 p-3 text-[13px] text-txt">
      <div className="mb-2 flex items-center gap-1.5 font-semibold text-yellow">
        <Icon name="info" size={14} /> {label} — no SMTP configured, so your link is shown here:
      </div>
      <div className="break-all rounded bg-tertiary p-2 font-mono text-[12px] text-txt-muted">{link}</div>
      <div className="mt-2 flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); toast('Link copied to clipboard', 'success'); }}>
          {copied ? 'Copied!' : 'Copy link'}
        </Button>
        <Button size="sm" variant="link" onClick={() => window.open(link, '_blank')}>Open link</Button>
      </div>
    </div>
  );
}

function useVerificationPolling(email: string | undefined, onVerified: () => void) {
  useEffect(() => {
    let stop = false;
    const t = setInterval(async () => {
      try {
        const me = await api('/auth/me');
        if (me.user?.email_verified && !stop) { stop = true; onVerified(); }
      } catch { /* ignore */ }
    }, 3000);
    return () => { stop = true; clearInterval(t); };
  }, [email]);
}

// ---------------- Verify notice (after registration) ----------------
export function VerifyNotice({ link, email }: { link?: string; email: string }) {
  const nav = useNavigate();
  const [verified, setVerified] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  useVerificationPolling(email, () => { setVerified(true); playSound('success'); });

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const resend = async () => {
    setResending(true);
    try {
      const res = await api<{ email_sent?: boolean; verification_link?: string }>('/auth/resend-verification', 'POST', {});
      setCooldown(60);
      setResent(true);
      if (res.verification_link) useStore.setState({ pendingVerifyLink: res.verification_link });
      toast('Verification email sent again!', 'success');
    } catch (e: any) {
      toast(e?.message || 'Could not resend right now.', 'error');
    } finally {
      setResending(false);
    }
  };

  if (verified) {
    return (
      <AuthShell title="All set!" subtitle="Your email is verified">
        <VerifiedCelebration onContinue={() => nav('/channels/@me')} />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Verify your email" subtitle="One last step before you can start chatting">
      <MailIllustration />
      <p className="mb-4 text-center text-[15px] text-txt">
        We sent a verification link to <b className="text-txt-head">{email}</b>.
        Click it to unlock messaging, voice channels and server invites.
      </p>
      {link && <SandboxLinkBox link={link} label="Developer note" />}
      <div className="flex flex-col items-center gap-3">
        <div className="flex items-center gap-2 text-[14px] text-txt-muted">
          <span className="flex gap-1">
            <span className="typing-dot h-1.5 w-1.5 rounded-full bg-txt-muted" />
            <span className="typing-dot h-1.5 w-1.5 rounded-full bg-txt-muted" />
            <span className="typing-dot h-1.5 w-1.5 rounded-full bg-txt-muted" />
          </span>
          Waiting for you to click the link…
        </div>
        <Button variant="secondary" className="w-full" disabled={resending || cooldown > 0} onClick={resend}>
          {resending ? <Spinner size={16} /> : cooldown > 0 ? `Resend available in ${cooldown}s` : resent ? 'Resend email' : "Didn't get it? Resend email"}
        </Button>
        <button className="text-[14px] text-link hover:underline" onClick={() => nav('/channels/@me')}>
          Skip for now (some features need verification)
        </button>
      </div>
    </AuthShell>
  );
}

// ---------------- In-app verify modal (opened from the yellow banner) ----------------
export function VerifyEmailModal({ onClose }: { onClose: () => void }) {
  const user = useStore((s) => s.user);
  const pendingLink = useStore((s) => s.pendingVerifyLink);
  const [verified, setVerified] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  useVerificationPolling(user?.email, () => { setVerified(true); playSound('success'); useStore.setState({ user: user ? { ...user, email_verified: true } : user }); });

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  const resend = async () => {
    setResending(true);
    try {
      const res = await api<{ email_sent?: boolean; verification_link?: string }>('/auth/resend-verification', 'POST', {});
      setCooldown(60);
      if (res.verification_link) useStore.setState({ pendingVerifyLink: res.verification_link });
      toast('Verification email sent again!', 'success');
    } catch (e: any) {
      toast(e?.message || 'Could not resend right now.', 'error');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-[2px] animate-fade md:items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="animate-sheet md:animate-slide-up w-full max-w-[440px] rounded-t-[16px] bg-modal p-6 pb-[calc(env(safe-area-inset-bottom,0px)+24px)] shadow-2xl md:rounded-[12px] md:pb-6">
        {verified ? (
          <VerifiedCelebration onContinue={() => { useStore.setState({ user: user ? { ...user, email_verified: true } : user }); onClose(); }} ctaLabel="Awesome, continue" />
        ) : (
          <>
            <div className="mb-1 flex items-start justify-between">
              <h2 className="text-xl font-semibold text-txt-head">Verify your email</h2>
              <button className="rounded-full p-1.5 text-txt-muted hover:bg-hover hover:text-txt" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
            </div>
            <p className="mb-4 text-[15px] text-txt-muted">
              We sent a link to <b className="text-txt">{user?.email}</b>. Open it on any device — this page updates automatically once you're verified.
            </p>
            {pendingLink && <SandboxLinkBox link={pendingLink} label="Developer note" />}
            <div className="flex items-center justify-center gap-2 pb-3 text-[14px] text-txt-muted">
              <span className="flex gap-1">
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-txt-muted" />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-txt-muted" />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-txt-muted" />
              </span>
              Waiting for verification…
            </div>
            <Button variant="secondary" className="w-full" disabled={resending || cooldown > 0} onClick={resend}>
              {resending ? <Spinner size={16} /> : cooldown > 0 ? `Resend available in ${cooldown}s` : "Didn't get it? Resend email"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------- Token landing page (/verify-email?token=…) ----------------
export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [state, setState] = useState<'working' | 'ok' | 'error'>('working');
  const [msg, setMsg] = useState('');
  useEffect(() => {
    if (!token) { setState('error'); setMsg('Missing verification token.'); return; }
    api('/auth/verify-email', 'POST', { token })
      .then(() => { setState('ok'); playSound('success'); })
      .catch((e) => { setState('error'); setMsg(e instanceof ApiError ? e.message : 'Verification failed'); });
  }, [token]);

  useEffect(() => {
    if (state !== 'ok') return;
    const t = setTimeout(() => (location.href = appPath('/channels/@me')), 4000);
    return () => clearTimeout(t);
  }, [state]);

  return (
    <AuthShell title="Email verification" subtitle="Discord Reforge">
      {state === 'working' && (
        <div className="flex flex-col items-center gap-4 py-8">
          <Spinner size={32} />
          <div className="text-[15px] text-txt-muted">Verifying your email…</div>
        </div>
      )}
      {state === 'ok' && (
        <VerifiedCelebration onContinue={() => (location.href = appPath('/channels/@me'))} ctaLabel="Continue to the app" />
      )}
      {state === 'error' && (
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red/15">
            <Icon name="warn" size={32} className="text-red" />
          </div>
          <div className="text-[17px] font-semibold text-txt-head">Link invalid or expired</div>
          <p className="mt-1 text-[15px] text-txt-muted">{msg}</p>
          <p className="mt-2 text-[13px] text-txt-faint">Request a new link from the app (Settings → My Account) or log in and use “Resend”.</p>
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
          <MailIllustration />
          <p className="mb-4 text-center text-[15px] text-txt">If that email is registered, reset instructions are on the way.</p>
          {link && <SandboxLinkBox link={link} label="Developer note" />}
          <Link to="/login"><Button className="mt-4 w-full" variant="secondary">Back to login</Button></Link>
        </div>
      ) : (
        <form onSubmit={submit}>
          <ErrorNote error={error} />
          <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="email" />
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
          <div className="animate-verify mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green/15">
            <Icon name="checkCircle" size={34} className="text-green" />
          </div>
          <p className="text-[15px] text-green">Password reset. All previous sessions were logged out.</p>
          <Link to="/login"><Button className="mt-5 w-full" size="lg">Log in</Button></Link>
        </div>
      ) : (
        <form onSubmit={submit}>
          <ErrorNote error={error} />
          <TextField label="New password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
          <div className="h-5" />
          <TextField label="Confirm new password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} autoComplete="new-password" error={confirm && password !== confirm ? 'Passwords do not match yet.' : undefined} />
          <Button className="mt-5 w-full" size="lg" disabled={password.length < 8 || password !== confirm}>Reset password</Button>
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
