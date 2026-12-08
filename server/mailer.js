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

export function verifyEmailHtml(link) {
  return `<div style="font-family:Segoe UI,Helvetica,sans-serif;max-width:480px;margin:0 auto;background:#f7f7f9;padding:32px;border-radius:8px">
  <h2 style="color:#5865f2">Verify your email — Discord Reforge</h2>
  <p style="color:#333">Welcome to Discord Reforge! Click the button below to verify your email address and unlock your account.</p>
  <p><a href="${link}" style="background:#5865f2;color:#fff;padding:12px 24px;border-radius:4px;text-decoration:none;font-weight:bold">Verify Email</a></p>
  <p style="color:#888;font-size:12px">Or paste this link into your browser: <a href="${link}">${link}</a><br/>The link expires in 24 hours.</p>
</div>`;
}

export function resetEmailHtml(link) {
  return `<div style="font-family:Segoe UI,Helvetica,sans-serif;max-width:480px;margin:0 auto;background:#f7f7f9;padding:32px;border-radius:8px">
  <h2 style="color:#5865f2">Reset your password — Discord Reforge</h2>
  <p style="color:#333">Someone requested a password reset for your account. Click below to choose a new password. If this wasn't you, ignore this email.</p>
  <p><a href="${link}" style="background:#5865f2;color:#fff;padding:12px 24px;border-radius:4px;text-decoration:none;font-weight:bold">Reset Password</a></p>
  <p style="color:#888;font-size:12px">Or paste this link into your browser: <a href="${link}"><br/>The link expires in 1 hour.</p>
</div>`;
}

export function mailConfigured() { return !!process.env.SMTP_URL; }
