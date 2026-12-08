# Discord Reforge

A complete, production-oriented Discord-style web application. Real accounts, persistent messages, servers, roles/permissions, threads, voice/video over WebRTC — no mock data, no placeholder flows.

**New in this release:** full mobile & desktop responsive redesign (drawer navigation, bottom tab bar, bottom-sheet modals, touch-sized controls), a rebuilt email-verification experience, real voice audio playback fix, synthesized UI sounds, a proper icon system, scroll improvements (jump-to-present, anchored history loading), PWA manifest, zero external CDNs (works on filtered networks), and split frontend/backend hosting support (GitHub Pages + your own API host).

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

---

## راهنمای فارسی — اجرا و استفاده با اینترنت ایران 🇮🇷

این برنامه کاملاً **self-contained** است: هیچ فونت، اسکریپت یا CDN خارجی‌ای لود نمی‌شود (نه Google Fonts، نه jsDelivr، نه Cloudflare). یعنی به‌محض اینکه خود برنامه روی یک هاست در دسترس باشد، **با اینترنت ایران بدون فیلترشکن باز می‌شود**.

### راه ۱ — اجرای کامل روی یک سرور (پیشنهادی)

فقط Node.js لازم است (نسخه ۲۲ یا بالاتر):

```bash
npm install
npx vite build
PORT=3000 node server/index.js
```

کل برنامه (فرانت‌اند + API + ویس) روی یک پورت سرو می‌شود. حالا آن را پشت Nginx با HTTPS قرار دهید:

```nginx
server {
    listen 443 ssl;
    server_name chat.example.ir;        # دامنه خودتان
    ssl_certificate     /etc/ssl/...;   # گواهی SSL
    ssl_certificate_key /etc/ssl/...;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
    }
    location /ws {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

- اگر هاست یا دامنه داخل ایران باشد (مثلاً VPS ابرآروان یا پارس‌پک)، برنامه **قطعاً بدون فیلتر** برای کاربران ایرانی باز می‌شود.
- مقدار `PUBLIC_URL=https://chat.example.ir` را در محیط تنظیم کنید تا لینک‌های ایمیل درست ساخته شوند.

### راه ۲ — فرانت‌اند روی GitHub Pages + سرور جدا

فرانت‌اند استاتیک همین حالا روی **https://fmsmp.github.io/discordreforge/** لایو است و لینک دیگر سایت: **https://discordreforge.onrender.com** (روی Render) (branch `gh-pages`؛ deep-linkها هم با fallback `404.html` کار می‌کنند). سرور API را طبق راه ۱ روی هر هاستی اجرا کنید و بعد یک‌بار در برنامه: **User Settings → Advanced → Server address** را روی آدرس سرور خودتان بگذارید (مثلاً `https://chat.example.ir`). در سمت سرور برای اجازه CORS و کوکی بین‌دامنه‌ای:

```bash
ALLOWED_ORIGINS="https://fmsmp.github.io" COOKIE_SAMESITE=none PORT=3000 node server/index.js
```

برای دیپلوی دستیِ یک‌دستی: `bash scripts/deploy-gh-pages.sh` — بیلد می‌گیرد و به branch `gh-pages` می‌فرستد (کافیه دسترسی push به ریپو داشته باشید). دیپلوی خودکار هم فعال است: workflow `.github/workflows/deploy-pages.yml` با هر push به `main` فرانت‌اند را می‌سازد و به branch `gh-pages` می‌فرستد (نیازی به تغییر تنظیمات Pages نیست).

### ایمیل (SMTP)

فلوهای verify/reset کامل پیاده‌سازی شده‌اند. بدون SMTP، لینک‌ها در پاسخ API برمی‌گردند و در UI نمایش داده می‌شوند (حالت sandbox). برای ارسال ایمیل واقعی:

```bash
SMTP_URL="smtp://user:pass@smtp.example.com:587" MAIL_FROM="no-reply@yourdomain.com" node server/index.js
```

ایمیل‌های verify/reset با قالب برندینگ‌شده جدید (لوگو، دکمه، لینک جایگزین، یادآوری انقضا) ارسال می‌شوند و دکمه «Resend» در برنامه محدودیت ۶۰ ثانیه‌ای دارد.

### ویس و صدا

- صدای کاربرانِ بدون دوربین همیشه پخش می‌شود (باگ قدیمی: صدای اعضای voice-only شنیده نمی‌شد — فیکس شد).
- نمایشگر گفتار (speaking indicator) با هیسترزیس کار می‌کند و لرزش ندارد.
- صداهای UI (پیام، ورود/خروج ویس، میوت) با WebAudio ساخته می‌شوند — بدون فایل صوتی، بدون دانلود.
- STUN پیش‌فرض + امکان تنظیم سرورهای ICE دلخواه: `localStorage['reforge_ice_servers'] = JSON.stringify([{urls:'turn:...'}])` (برای TURN روی سرور خودتان).

### تست

`node scripts/smoke.mjs` (با API روی :3001) — ۴۵ چک انتها-به-انتها: auth، verify email، سرورها، کانال‌ها، پیام‌ها، thread، invite، دوستان، DM، تنظیمات.

---

## Feature map

- **Auth**: register, login, logout, email verification (banner + modal + auto-polling), resend with cooldown, forgot/reset password, sessions list, revoke other sessions, account deletion. Statuses: online / idle / DND / invisible.
- **Servers**: create/edit/delete, icon + banner upload, description, public servers, invite links (expiry + max uses), join via invite or discovery, leave, ownership transfer.
- **Channels**: text, voice, announcement, forum, stage, private, categories; topics, slowmode, drag-and-drop reorder, per-channel ACL (role + member overwrites).
- **Messaging**: realtime send/edit/delete, replies, reactions (Unicode + custom emoji), pins, threads (from message + forum posts), image/video/file attachments, stickers, mentions (@user/@everyone/@here), typing indicators, read states + mention badges, search (channel + server-wide), slowmode enforcement, timeout enforcement, **jump-to-present button**, **anchored infinite scroll up**.
- **Mobile**: drawer navigation (rail + channels + user panel), bottom tab bar, bottom-sheet emoji picker & modals, full-screen thread/search/pins panels, send button, safe-area insets, 44px touch targets, dvh viewport handling.
- **Voice & video**: join/leave, multi-user mesh, mute/deafen (persisted per user), camera, screen share, speaking indicators, dedicated remote-audio playback, join/leave/mute sounds, persistent connection across navigation, rejoin after reload, renegotiation on failure.
- **Friends & social**: requests, accept/decline, remove, block/unblock, mutual servers/friends, profile popouts, custom status, group DMs.
- **Roles & permissions**: owner/admin/moderator hierarchy, custom roles with colors + 26 permission bits, role member assignment, channel overrides, private channel access, kick/ban/timeout with hierarchy checks, audit log.
- **Settings**: My Account, Profiles, Privacy & Safety, Authorized Apps, Connections, Notifications (incl. browser notifications), Voice & Video (device selection + mic test), Appearance (dark/light), Accessibility, Keybinds, Language, Advanced (**+ server address for split hosting**).
- **Admin**: instance stats, user management (disable), safety reports triage, global message deletion.
- **Extras**: quick switcher (Ctrl+K), emoji picker, custom emoji + sticker upload, keyboard shortcuts, notification sounds, server discovery page, invite landing page, report flows, **toasts**, **PWA manifest** (installable on Android/desktop), **boot splash** (no white flash).

## Layout of code

```
server/          Express API, gateway (WS), WebRTC signaling, permissions engine
  routes/        auth, users, servers, messages, social (DMs/friends), misc (discovery/invites/reports), admin
src/
  lib/           api client (configurable server base), gateway client (auto-reconnect), voice engine, markdown renderer, emoji catalog
  components/    ui kit: icon system, toasts, modals (bottom-sheet on mobile), tooltips (touch-aware)
  pages/         auth, shell (rail/sidebars/user panel/mobile drawer/bottom nav), chat, members, friends, discovery,
                 settings, serversettings, admin, modals, quickswitcher, invite
scripts/smoke.mjs — 45-check end-to-end API test
scripts/deploy-gh-pages.sh — one-command manual deploy of the frontend to gh-pages
.github/workflows/deploy-pages.yml — auto-deploy frontend to Pages on every push to main
```
