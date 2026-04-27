# Братик / Bratik

> *"Messenger for people who miss the old internet."*
> *«Мессенджер для тех, кто скучает по старому интернету.»*

A retro buddy-list messenger for small private communities — fandoms, artists, RPers, friend pods, queer/alt spaces. MSN/ICQ/Windows Live energy with a modern, fast, accessible UI, built end-to-end on Cloudflare's free tier. Bilingual EN + RU.

> The technical slug `blinkchat` is kept across configs, repo and Cloudflare resources for stability — only visible UI strings have been rebranded to «Братик».

- **Frontend**: React + Vite + TypeScript + Tailwind, deployed to Cloudflare **Pages**.
- **API**: Hono.js on Cloudflare **Workers**, with Drizzle ORM over **D1**.
- **Realtime**: Cloudflare **Durable Objects** for DM and Room channels (messages, presence, typing, nudges).
- **Storage**: **R2** for avatars and GIFs.
- **Sessions / rate limits / invite codes**: Cloudflare **KV**.
- **Anti-bot**: Cloudflare **Turnstile** (free).

No paid services. No Vercel/Netlify/Firebase/Railway/Render/external Redis/external WebSockets.

See [`DESIGN.md`](./DESIGN.md) for the full product/architecture/security write-up.

---

## Features (MVP)

- Username + password auth, no email or phone required, optional Turnstile.
- Profile = mini-site: avatar, mood, bio, status, statusText, theme, three favorite GIFs, retro badges.
- Buddy list: add by username, accept/reject, online/away/busy/invisible/offline + custom status text.
- 1:1 direct messages with realtime, typing indicator, MSN-style **Nudge** button.
- Rooms: create up to 3 free, invite-only or hidden, owner/mod/member roles, mute, ban, kick, mod delete.
- Themes: MSN Classic, Windows XP, Aero Glass, Pixel Room, Emo Night, Cyber Cafe.
- Guestbook on every public profile.
- Block + Report user (and rooms / messages).
- Image upload (avatars ≤ 512 KB, GIFs ≤ 4 MB) with MIME *and* magic-byte validation.
- Rate limiting on logins, messages, friend requests, room creation, reports.
- Sound effects (toggleable) generated via WebAudio — no extra assets.

What's *not* in MVP (intentional): no public global feed, no voice/video, no NSFW mechanics, no ID verification, no payment integration.

---

## Repo layout

```
.
├── DESIGN.md                # product + architecture + DB + RLS-equivalent + roadmap
├── README.md
├── package.json             # workspaces root
└── apps/
    ├── api/                 # Cloudflare Worker (Hono + Drizzle + DOs)
    │   ├── wrangler.toml
    │   ├── schema.sql
    │   ├── migrations/0001_init.sql
    │   ├── .dev.vars.example
    │   └── src/
    │       ├── index.ts          # router + WS upgrade routing
    │       ├── env.ts
    │       ├── do/
    │       │   ├── DMChannel.ts  # Durable Object: 1:1 chat
    │       │   └── Room.ts       # Durable Object: room
    │       ├── routes/           # auth, users, friends, dms, rooms, upload, reports
    │       ├── lib/              # crypto, ids, sanitize, auth, rateLimit, turnstile
    │       └── db/               # drizzle schema + client
    └── web/                 # Cloudflare Pages frontend
        ├── index.html
        ├── tailwind.config.ts
        ├── vite.config.ts
        └── src/
            ├── App.tsx
            ├── main.tsx
            ├── pages/            # Landing, Login, Register, Dashboard, DM, Profile…
            ├── components/retro/ # Window, Button, Avatar, Badge, ThemeSwitcher…
            ├── store/            # zustand: auth, theme
            ├── lib/              # api, ws, sound, text
            └── styles/themes.css # 6 themes via CSS variables
```

---

## Local development

You need:
- Node.js ≥ 18.17 (tested on 20/22)
- A free Cloudflare account
- `npm` (we use workspaces)

```bash
git clone https://github.com/<you>/blinkchat.git
cd blinkchat
npm install
```

### 1. Provision the local stack (one-time)

For local dev, **wrangler emulates D1, KV, R2 and Durable Objects on disk** — you don't need to provision any Cloudflare resources to start hacking.

```bash
# Apply the schema to the local D1 DB:
npm run db:apply:local
```

### 2. Configure local secrets

```bash
cp apps/api/.dev.vars.example apps/api/.dev.vars
```

Edit `apps/api/.dev.vars` if you want to enable Turnstile locally. By default `USE_TURNSTILE=0` (set in `wrangler.toml`), and the captcha widget is hidden.

### 3. Start the dev servers

In one terminal:

```bash
npm run dev
```

This runs both:
- The Worker on `http://127.0.0.1:8787`
- Vite on `http://localhost:5173` (proxied to the Worker for `/api`, `/ws`, `/media`, `/config`)

Open <http://localhost:5173>, click **Create your buddy profile**, log in, and add another account in a private window to test DMs and rooms end-to-end.

> Tip: run two browser profiles side by side to see realtime / presence / nudges in action.

---

## Deploying to Cloudflare (free tier)

Everything below uses only free-tier resources.

### Prereqs

```bash
npm install -g wrangler@3
wrangler login
```

### 1. Create the API resources

From `apps/api/`:

```bash
# D1 database
wrangler d1 create blinkchat
# → Copy the `database_id` it prints into wrangler.toml under [[d1_databases]].

# KV namespace
wrangler kv namespace create blinkchat
# → Copy the `id` it prints into wrangler.toml under [[kv_namespaces]].

# R2 bucket
wrangler r2 bucket create blinkchat-media
```

### 2. Apply the schema to remote D1

```bash
cd apps/api
wrangler d1 execute blinkchat --remote --file=migrations/0001_init.sql
```

### 3. Set production secrets

```bash
cd apps/api
# Required when USE_TURNSTILE=1
wrangler secret put TURNSTILE_SECRET_KEY
```

In `wrangler.toml` set:

```toml
APP_ORIGIN = "https://your-pages-domain.pages.dev"  # the URL Pages assigns
USE_TURNSTILE = "1"
TURNSTILE_SITE_KEY = "0xYourTurnstileSiteKey"
ADMIN_USERNAMES = "your_admin_username"
```

Get a Turnstile site key + secret at <https://dash.cloudflare.com/?to=/:account/turnstile>.

### 4. Deploy the Worker

```bash
cd apps/api
wrangler deploy
```

Note the URL it prints (e.g. `https://blinkchat-api.<your-subdomain>.workers.dev`).

### 5. Deploy the frontend (Cloudflare Pages)

Two options.

**Option A: Pages dashboard + GitHub** (recommended)

1. Push this repo to GitHub.
2. In the Cloudflare dashboard, create a new Pages project from the repo.
3. Build settings:
   - Framework preset: `Vite`
   - Build command: `npm install && npm --workspace apps/web run build`
   - Build output directory: `apps/web/dist`
   - Root directory: `/`
   - Environment variable (Production): `VITE_API_BASE` is **not used** — see step 6.

**Option B: CLI**

```bash
cd apps/web
npm run build
npx wrangler pages deploy dist --project-name=blinkchat-web
```

### 6. Wire the frontend to the Worker

The frontend talks to `/api`, `/ws`, `/media`, `/config` on the *same origin*. There are two simple ways to make this work in production:

**6a. Same-host routing via Cloudflare custom routes (recommended).** In Cloudflare → Workers → `blinkchat-api` → *Triggers*, add a route like:

```
your-pages-domain.com/api/*
your-pages-domain.com/ws/*
your-pages-domain.com/media/*
your-pages-domain.com/config
your-pages-domain.com/health
```

This puts the Worker and Pages site on the same hostname so cookies and WebSockets just work.

**6b. Pages Functions proxy.** Or, add a `_routes.json` / Pages Function that forwards `/api`, `/ws`, `/media`, `/config` to the Worker. Same idea, slightly more code.

Update `APP_ORIGIN` in `wrangler.toml` to the Pages domain and re-deploy the Worker.

### 7. (Optional) Turnstile in production

- Toggle `USE_TURNSTILE = "1"` in `wrangler.toml`.
- Set `TURNSTILE_SITE_KEY` (var) and `TURNSTILE_SECRET_KEY` (secret).
- Re-deploy the Worker. The frontend reads `/config` to render the captcha when needed.

---

## Free-tier limits to respect

BlinkChat is engineered to fit comfortably inside Cloudflare's free tier:

| Service | Free tier | How BlinkChat uses it |
|---|---|---|
| Workers | 100k requests/day | All HTTP + WS handshakes go through one Worker. Reads cached where possible. |
| Durable Objects | 1M requests + 400k GB-s/mo | One DO per active DM channel and per active room. Idle DOs cost nothing. |
| D1 | 5 GB / 25M reads/day / 50k writes/day | Append-only message tables; reads paginated to 50/page. |
| R2 | 10 GB storage + free egress | Strict size caps: avatars 512 KB, GIFs 4 MB. Magic-byte validated. |
| KV | 100k reads/day, 1k writes/day | Sessions, rate-limit counters, invite-code mirror. No hot loops. |
| Turnstile | unlimited free | Only on register/login/report/room-create. |
| Pages | unlimited static traffic, 500 builds/mo | Static assets only. |

If you outgrow the free tier you can scale piece-by-piece without rewriting; nothing here is locked to a specific paid feature.

---

## Authoring + safety quick reference

- All user text (display name, bio, mood, statusText, messages, room descriptions, guestbook) is sanitized server-side: HTML stripped, length-capped, zero-width chars removed. Frontend renders as plain text + a safe link autolinker — never `dangerouslySetInnerHTML`.
- Sessions are 32-byte random tokens stored in KV, set as `HttpOnly` `SameSite=Lax` `Secure` cookies. State-changing requests must include an `X-BlinkChat-Client: web` header (a lightweight CSRF mitigation).
- Authorization is checked at the Worker layer for every D1 query (D1 has no native RLS) — see `DESIGN.md §7` for the full model.
- File uploads check both MIME type *and* magic bytes, then reject anything over the size cap.

---

## Roadmap (post-MVP)

See `DESIGN.md §8`. Highlights:
- Web Push notifications, vanity URLs, message reactions, image lightbox.
- BlinkChat Plus paywall scaffold (animated nicks, more rooms, more GIF slots, custom cursors, exclusive themes).
- Anti-raid mode, slowmode, audit log.
- E2E encrypted DMs (libsignal-style).
- Room widgets, voice rooms (LiveKit free / self-hosted).

---

## Contributing

PRs welcome. Run before pushing:

```bash
npm run typecheck
npm run lint
npm --workspace apps/web run build
```
