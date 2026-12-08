import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).slice(0, 12).toLowerCase();
    cb(null, crypto.randomBytes(16).toString('hex') + ext);
  },
});
export const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024, files: 10 },
});

const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg']);

export function mediaKind(mime) {
  if (IMAGE_MIMES.has(mime)) return 'image';
  if (VIDEO_MIMES.has(mime)) return 'video';
  return 'file';
}

export function fileUrl(p) { return `/uploads/${path.basename(p)}`; }

export function cleanupFile(p) { try { fs.unlinkSync(p); } catch {} }

export function imageFileFilter(_req, file, cb) {
  if (IMAGE_MIMES.has(file.mimetype)) return cb(null, true);
  cb(new Error('Only PNG, JPEG, WebP or GIF images are allowed.'));
}
