import net from 'node:net';
import tls from 'node:tls';
import { q1, run } from './db.js';
import { uuid, now } from './util.js';

// Minimal SMTP client: set SMTP_URL=smtp://user:pass@host:port (or smtps://) to send real email.
// Without SMTP config, every mail is stored in the mail_outbox table and verification/reset
// links are also returned to the requesting client (sandbox mode), so flows stay fully usable.

function parseSmtpUrl(url) {
  const u = new URL(url);
  return {
    host: u.hostname, port: Number(u.port) || (u.protocol === 'smtps:' ? 465 : 587),
    secure: u.protocol === 'smtps:',
    user: decodeURIComponent(u.username || ''), pass: decodeURIComponent(u.password || ''),
  };
}

function smtpSend(cfg, from, to, subject, body) {
  return new Promise((resolve, reject) => {
    const run = (socket) => {
      let buffer = '', step = 0, inData = false;
      const commands = [
        `EHLO reforge.local`,
        ...(cfg.user ? ['AUTH LOGIN', Buffer.from(cfg.user).toString('base64'), Buffer.from(cfg.pass).toString('base64')] : []),
        `MAIL FROM:<${from}>`, `RCPT TO:<${to}>`, 'DATA',
        `From: Discord Reforge <${from}>\r\nTo: <${to}>\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=utf-8\r\n\r\n${body}\r\n.`,
        'QUIT',
      ];
      const sendNext = () => { if (step < commands.length) socket.write(commands[step++] + '\r\n'); };
      const cleanup = () => { try { socket.end(); } catch {} };
      socket.on('data', (d) => {
        buffer += d.toString();
        if (inData) return;
        if (!/\r?\n$/.test(buffer)) return;
        const lines = buffer.trim().split(/\r?\n/);
        const code = parseInt(lines[lines.length - 1].slice(0, 3), 10);
        buffer = '';
        if (code >= 500) { cleanup(); return reject(new Error(`SMTP error ${code}`)); }
        if (step === 1) {
          // after EHLO, downgrade data mode handled below; send AUTH/MAIL chain
        }
        if (step - 1 < commands.length && commands[step - 1] === 'DATA' && code === 354) {
          inData = true; socket.write(commands[step++] + '\r\n'); inData = false;
        }
        sendNext();
        if (step > commands.length) { cleanup(); resolve(); }
      });
      socket.on('error', reject);
      socket.setTimeout(15000, () => { socket.destroy(); reject(new Error('SMTP timeout')); });
    };
    if (cfg.secure) {
      const sock = tls.connect({ host: cfg.host, port: cfg.port, rejectUnauthorized: false }, () => run(sock));
      sock.on('error', reject);
    } else {
      const sock = net.connect({ host: cfg.host, port: cfg.port }, () => run(sock));
      sock.on('error', reject);
      // STARTTLS upgrade on first EHLO response
      let upgraded = false;
      sock.on('data', function handler(d) {
        if (upgraded || !d.toString().includes('250-STARTTLS')) return;
        upgraded = true;
        sock.removeListener('data', handler);
        sock.write('STARTTLS\r\n');
        sock.once('data', (res) => {
          if (!res.toString().startsWith('220')) return;
          const tlsSock = tls.connect({ socket: sock, rejectUnauthorized: false }, () => run(tlsSock));
          tlsSock.on('error', () => {});
        });
      });
    }
  });
}

const FROM = process.env.MAIL_FROM || 'no-reply@discordreforge.local';

export async function sendMail(to, subject, body) {
  run('INSERT INTO mail_outbox (id, to_email, subject, body, created_at) VALUES (?,?,?,?,?)',
    uuid(), to, subject, body, now());
  if (process.env.SMTP_URL) {
    try { await smtpSend(parseSmtpUrl(process.env.SMTP_URL), FROM, to, subject, body); return { sent: true }; }
    catch (e) { console.error('[mail] SMTP send failed:', e.message); return { sent: false, stored: true }; }
  }
  return { sent: false, stored: true };
}

function emailShell(title, subtitle, bodyHtml, ctaLabel, ctaLink, expiryNote) {
  const logo =
    `<div style="width:56px;height:56px;border-radius:14px;background:#5865f2;margin:0 auto;display:flex;align-items:center;justify-content:center;">` +
    `<span style="font-family:Arial,Helvetica,sans-serif;font-size:30px;font-weight:bold;color:#ffffff;line-height:56px;">R</span></div>`;
  return `<!doctype html>
<html><body style="margin:0;padding:24px 12px;background:#eef0f2;font-family:'Segoe UI',Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,0.06);">
  <tr><td style="background:#313338;padding:28px 24px;text-align:center;">${logo}
    <div style="color:#f2f3f5;font-size:19px;font-weight:bold;padding-top:14px;">Discord Reforge</div>
    <div style="color:#949ba4;font-size:13px;padding-top:4px;">${subtitle}</div>
  </td></tr>
  <tr><td style="padding:28px 28px 8px;">
    <h2 style="margin:0;color:#060607;font-size:20px;">${title}</h2>
    <p style="margin:12px 0 0;color:#2e3338;font-size:15px;line-height:1.6;">${bodyHtml}</p>
    <p style="margin:24px 0;text-align:center;">
      <a href="${ctaLink}" style="display:inline-block;background:#5865f2;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 30px;border-radius:8px;">${ctaLabel}</a>
    </p>
    <p style="margin:0;color:#5c5e66;font-size:12px;line-height:1.6;">Button not working? Copy this link into your browser:<br>
      <a href="${ctaLink}" style="color:#006ce7;word-break:break-all;">${ctaLink}</a>
    </p>
  </td></tr>
  <tr><td style="padding:18px 28px 26px;">
    <p style="margin:0;color:#80848e;font-size:12px;">${expiryNote}</p>
    <p style="margin:10px 0 0;color:#80848e;font-size:12px;">If you didn't request this, you can safely ignore this email — your account stays untouched.</p>
  </td></tr>
</table>
</body></html>`;
}

export function verifyEmailHtml(link) {
  return emailShell(
    'Verify your email address',
    'You are one click away from your new community',
    'Welcome aboard! Confirm this email address to unlock messaging, voice channels, servers and everything else Discord Reforge has to offer.',
    'Verify Email',
    link,
    'This link expires in 24 hours and can be used only once.',
  );
}

export function resetEmailHtml(link) {
  return emailShell(
    'Reset your password',
    'A password reset was requested',
    'Someone (hopefully you) asked to reset the password for this account. Click the button below to choose a new one.',
    'Reset Password',
    link,
    'This link expires in 1 hour and can be used only once.',
  );
}

export function mailConfigured() { return !!process.env.SMTP_URL; }
