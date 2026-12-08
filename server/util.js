import crypto from 'node:crypto';

const EPOCH = 1735689600000; // 2025-01-01, for sortable snowflake ids
let seq = 0;
let lastTs = 0;

/** Discord-style snowflake: time-sortable unique id */
export function snowflake() {
  let ts = Date.now();
  if (ts === lastTs) { seq = (seq + 1) & 0xfff; if (seq === 0) ts = waitNext(); }
  else { seq = 0; lastTs = ts; }
  return String(BigInt(ts - EPOCH) * 2n ** 22n | BigInt(seq << 10) | BigInt(crypto.randomInt(0, 1024)));
}
function waitNext() { while (Date.now() <= lastTs) {} return Date.now(); }

export const uuid = () => crypto.randomUUID();
export const now = () => Date.now();

const CODE_ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export function inviteCode(len = 8) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return s;
}

export function token(bytes = 32) { return crypto.randomBytes(bytes).toString('hex'); }

export function hashPassword(pw) { return bcryptHash(pw); }
import bcrypt from 'bcryptjs';
function bcryptHash(pw) { return bcrypt.hashSync(pw, 10); }
export function checkPassword(pw, hash) { return bcrypt.compareSync(pw, hash); }

export function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function mentionScan(content) {
  const ids = new Set();
  for (const m of content.matchAll(/<@(\d{17,25})>/g)) ids.add(m[1]);
  return [...ids];
}

export function isValidUsername(u) {
  return typeof u === 'string' && /^[a-z0-9._]{3,20}$/.test(u) && !/^\.|\.$/.test(u) && !/\.\./.test(u);
}
export function isValidEmail(e) {
  return typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;
}
