
import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';

import { attachUser, requireAuth, requireInstanceAdmin } from './auth.js';
import { initGateway } from './gateway.js';

import authRoutes from './routes/auth.js';
import usersRoutes from './routes/users.js';
import serversRoutes from './routes/servers.js';
import messagesRoutes from './routes/messages.js';
import socialRoutes from './routes/social.js';
import miscRoutes from './routes/misc.js';
import adminRoutes from './routes/admin.js';
import { UPLOAD_DIR } from './uploads.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use(attachUser);

// Cross-origin frontend support: when the static frontend lives on another origin
// (GitHub Pages, CDN, Iran-hosted static host), list it in ALLOWED_ORIGINS (comma-separated)
// or set ALLOWED_ORIGINS=* . Cookies require COOKIE_SAMESITE=none as well.
const ALLOWED_ORIGINS = String(process.env.ALLOWED_ORIGINS || '')
  .split(',').map((s) => s.trim()).filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && (ALLOWED_ORIGINS.includes('*') || ALLOWED_ORIGINS.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true, name: 'Discord Reforge API' }));

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }));

app.use('/api/auth', authRoutes);
app.use('/api', authRoutes);
app.use('/api', requireAuth, usersRoutes);
app.use('/api', requireAuth, serversRoutes);
app.use('/api', requireAuth, messagesRoutes);
app.use('/api', requireAuth, socialRoutes);
app.use('/api', miscRoutes);
app.use('/api/admin', requireAuth, requireInstanceAdmin, adminRoutes);

app.use((err, _req, res, _next) => {
  console.error('[api] error:', err.message);
  res.status(err.status || 500).json({ error: err.expose ? err.message : 'Internal server error' });
});

const server = createServer(app);
initGateway(server);

const distDir = path.join(__dirname, '..', 'dist');

if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
} else {
  app.get('/', (_req, res) => res.send('Discord Reforge API — run `vite` for the frontend in dev mode.'));
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[reforge] API + gateway listening on 0.0.0.0:${PORT}`);
});
