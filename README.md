# Discord Reforge

A complete, production-oriented Discord-style web application. Real accounts, persistent messages, servers, roles/permissions, threads, voice/video over WebRTC — no mock data, no placeholder flows.

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite + Tailwind CSS v4 |
| Backend | Node.js (Express) + WebSocket gateway (`ws`) |
| Database | SQLite via built-in `node:sqlite` (schema in `server/db.js`; standard SQL, easy to port to PostgreSQL) |
| Voice / Video | WebRTC mesh (voice, camera, screen share) with signaling over the app gateway |
| Auth | Session cookies (httpOnly), bcrypt password hashing, email verification + password reset flows |

## Run

```bash
npm install
# Terminal 1 — API + gateway on :3001
node server/index.js
# Terminal 2 — frontend on :3000 (proxies /api, /uploads, /ws)
npx vite
```

Production: `npx vite build && PORT=3000 node server/index.js` (serves `dist/` and the API on one port).

The **first registered account automatically becomes the instance admin** (`/admin` dashboard).

## Email (SMTP) configuration

The auth flows are fully implemented. Without SMTP, verification/reset links are returned in the API response and shown in the UI (sandbox mode). To send real email:

```bash
SMTP_URL="smtp://user:pass@smtp.example.com:587" MAIL_FROM="no-reply@yourdomain.com" node server/index.js
```

## Feature map

- **Auth**: register, login, logout, email verification, resend, forgot/reset password, sessions list, revoke other sessions, account deletion. Statuses: online / idle / DND / invisible.
- **Servers**: create/edit/delete, icon + banner upload, description, public servers, invite links (expiry + max uses), join via invite or discovery, leave, ownership transfer.
- **Channels**: text, voice, announcement, forum, stage, private, categories; topics, slowmode, drag-and-drop reorder, per-channel ACL (role + member overwrites).
- **Messaging**: realtime send/edit/delete, replies, reactions (Unicode + custom emoji), pins, threads (from message + forum posts), image/video/file attachments, stickers, mentions (@user/@everyone/@here), typing indicators, read states + mention badges, search (channel + server-wide), slowmode enforcement, timeout enforcement.
- **Voice & video**: join/leave, multi-user mesh, mute/deafen (persisted per user), camera, screen share, speaking indicators (audio analysis), voice connection panel, persistent connection across navigation, rejoin after reload, renegotiation on failure.
- **Friends & social**: requests, accept/decline, remove, block/unblock, mutual servers/friends, profile popouts, custom status, group DMs.
- **Roles & permissions**: owner/admin/moderator hierarchy, custom roles with colors + 26 permission bits, role member assignment, channel overrides, private channel access, kick/ban/timeout with hierarchy checks, audit log.
- **Settings**: My Account, Profiles, Privacy & Safety, Authorized Apps, Connections, Notifications (incl. browser notifications), Voice & Video (device selection + mic test), Appearance (dark/light), Accessibility, Keybinds, Language, Advanced.
- **Admin**: instance stats, user management (disable), safety reports triage, global message deletion.
- **Extras**: quick switcher (Ctrl+K), emoji picker, custom emoji + sticker upload, keyboard shortcuts, notification sounds, server discovery page, invite landing page, report flows.

## Layout of code

```
server/          Express API, gateway (WS), WebRTC signaling, permissions engine
  routes/        auth, users, servers, messages, social (DMs/friends), misc (discovery/invites/reports), admin
src/
  lib/           api client, gateway client (auto-reconnect), voice engine, markdown renderer, emoji catalog
  pages/         auth, shell (rail/sidebars/user panel), chat, members, friends, discovery,
                 settings, serversettings, admin, modals, quickswitcher, invite
scripts/smoke.mjs (repo root scripts dir) — 70-check end-to-end API test
```

## Tests

`node scripts/smoke.mjs` (from repo root, with API on :3001) exercises the whole API: auth flows, servers, channels, ACLs, messaging, attachments, threads, forum, DMs, friends, moderation, admin, settings — 70 checks.
