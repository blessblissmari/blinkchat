# BlinkChat — Design Document

> *"Messenger for people who miss the old internet."*

A retro buddy-list messenger for small private communities — fandoms, artists, RPers, friend groups, alt/queer scenes. MSN/ICQ/Windows Live energy with a modern, fast, accessible UI, powered entirely by Cloudflare's free tier.

---

## 1. Product Concept

**Pitch.** A cozy, privacy-first messenger where your profile looks like *your room*, not a corporate database row. No phone verification, no public global feed, no algorithmic shove. Just buddies, status messages, themed rooms, gifs, and the joy of poking a friend who's been idle for too long.

**Audience.** People burnt out on Discord-as-default. Small (<50-person) communities, friend pods, fandoms, art servers, RP groups, queer/alt circles, solo creators with a short list of friends.

**Why not Discord?** Discord is a town square. BlinkChat is a buddy list. Smaller, quieter, friendlier, more *yours*.

**Differentiators.**
- Profile = mini-site (theme, mood, bio, favorite GIFs, guestbook, badges).
- Buddy list with statuses (online/away/busy/invisible) and custom status text.
- Rooms = invite-only "personal HQs", not public servers.
- Real "Nudge" button, winks, sound packs (toggleable), draggable retro chat windows.
- Six built-in themes: MSN Classic, Windows XP, Aero Glass, Pixel Room, Emo Night, Cyber Cafe.
- Privacy-first: no email confirmation required to start, no ID verification, minimal PII.

---

## 2. MVP Scope

In:
- Auth: register / login / logout (username + password, Turnstile-protected).
- Profile: avatar, display name, bio, mood, status, favorite GIFs (3 slots), theme, badges.
- Buddy list: add by username, accept/reject, list with presence, custom status.
- DMs: 1:1 realtime chat, typing indicator, nudge, basic GIF/emoji support, offline messages.
- Rooms: create (max 3 free), invite by code, room chat, owner/mod/member roles, room theme + wall.
- Realtime: presence, typing, messages, nudges via Durable Objects + WebSockets.
- Safety: block, report, delete own messages, mod delete in room, rate limits, file validation, HTML sanitization.
- Themes: MSN Classic, Windows XP, Aero Glass, Pixel Room, Emo Night, Cyber Cafe.
- Guestbook: public profile notes from buddies.

Out of MVP (roadmap):
- Voice/video, public global feed, NSFW mechanics, ID verification, stripe paywall, push notifications, mobile apps, e2e encryption, federated identity, multi-tenant.

---

## 3. Architecture

```
┌───────────────────────────────────────────┐
│  Cloudflare Pages (apps/web)              │
│  React + Vite + TS + Tailwind             │
│  - Static assets                          │
│  - Talks to API via fetch + WebSocket     │
└───────────────┬───────────────────────────┘
                │ HTTPS / WSS
┌───────────────▼───────────────────────────┐
│  Cloudflare Workers (apps/api)            │
│  Hono.js router                           │
│  ├─ REST endpoints (auth, users, friends, │
│  │  rooms, dms-history, uploads, reports) │
│  ├─ Drizzle ORM → D1                      │
│  ├─ Sessions/rate-limits/invites → KV     │
│  ├─ Media (avatars, gifs, room walls)→ R2 │
│  ├─ Turnstile verification                │
│  └─ Routes WebSocket upgrades to DOs      │
└───────────────┬──────────┬────────────────┘
                │          │
   ┌────────────▼──┐  ┌────▼───────────┐
   │ DMChannel DO  │  │ Room DO        │
   │ (per pair)    │  │ (per room)     │
   │ - WS fanout   │  │ - WS fanout    │
   │ - typing      │  │ - presence     │
   │ - nudge       │  │ - moderation   │
   │ - presence    │  │ - typing       │
   └───────────────┘  └────────────────┘

   Persistent storage of messages: D1 (writes via Worker after DO broadcast).
```

**Key choices.**
- **Durable Objects** for any realtime state. One `DMChannel` DO per ordered (userA, userB) pair; one `Room` DO per room. Both keep an in-memory `Map<userId, WebSocket[]>` and emit JSON events.
- **D1** for persistence. Messages are append-only; reads paginated.
- **R2** for binary media (avatars, room walls, custom GIFs). Workers proxy uploads with size + MIME validation; reads via signed URL or a thin Worker route.
- **KV** for: sessions (`sess:<token>` → `{userId, exp}`), invite codes (`invite:<code>` → roomId, ttl), rate limits (`rl:<scope>:<userId>` counters).
- **Turnstile** on register/login/report endpoints; server-verifies tokens.

---

## 4. Database Schema (D1 / SQLite)

```sql
-- users: minimal PII
users(
  id TEXT PRIMARY KEY,            -- ulid
  username TEXT UNIQUE NOT NULL,  -- lowercase, 3-20 chars
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,    -- PBKDF2-SHA256 base64
  password_salt TEXT NOT NULL,
  created_at INTEGER NOT NULL
)

-- profiles: 1:1 with users, all the cozy bits
profiles(
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  avatar_url TEXT,
  bio TEXT,
  mood TEXT,                      -- short emoji-allowed line
  status TEXT NOT NULL DEFAULT 'online',  -- online|away|busy|invisible|offline
  status_text TEXT,
  theme TEXT NOT NULL DEFAULT 'msn-classic',
  fav_gifs TEXT,                  -- JSON array of 3 R2 keys
  badges TEXT,                    -- JSON array of badge ids
  sound_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
)

-- friendships: undirected, stored once
friendships(
  id TEXT PRIMARY KEY,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  state TEXT NOT NULL,            -- pending|accepted|blocked
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(requester_id, addressee_id)
)

-- direct_messages
direct_messages(
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,       -- canonical: sorted("u1:u2")
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,             -- sanitized text or JSON for nudge/wink
  kind TEXT NOT NULL DEFAULT 'text', -- text|gif|nudge|wink
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
)
CREATE INDEX dm_channel_created ON direct_messages(channel_id, created_at);

-- rooms
rooms(
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  theme TEXT NOT NULL DEFAULT 'msn-classic',
  visibility TEXT NOT NULL DEFAULT 'invite', -- invite|hidden
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)

-- room_members + roles
room_members(
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member', -- owner|mod|member
  joined_at INTEGER NOT NULL,
  muted_until INTEGER,
  banned INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room_id, user_id)
)

-- room_messages
room_messages(
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'text',
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
)
CREATE INDEX rm_room_created ON room_messages(room_id, created_at);

-- room_wall: pinned gifs/notes
room_wall(
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,             -- note|gif
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL
)

-- guestbook entries on a profile
guestbook(
  id TEXT PRIMARY KEY,
  profile_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
)

-- invites for rooms (also stored in KV with TTL)
invites(
  code TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  uses_left INTEGER NOT NULL DEFAULT 1,
  expires_at INTEGER
)

-- moderation
reports(
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  target_room_id TEXT REFERENCES rooms(id) ON DELETE SET NULL,
  target_message_id TEXT,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open|resolved|dismissed
  created_at INTEGER NOT NULL
)

blocks(
  blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id)
)
```

---

## 5. User Flows

1. **Onboarding.** Landing → "Create your buddy profile" → Register (username + password + Turnstile) → Profile setup (display name, avatar, theme, mood) → Dashboard.
2. **Add a buddy.** Dashboard → "Add buddy" → enter username → request sent → other side accepts → both appear in each other's buddy list.
3. **Open DM.** Click buddy → DM page → WS connects to `DMChannel` DO → fetches last 50 messages from D1 → live messages, typing, nudge.
4. **Create room.** Dashboard → "New room" (max 3) → name + theme + visibility → owner → generate invite code → share.
5. **Join room.** Paste invite code → join → Room page → WS connects to `Room` DO → live chat + presence.
6. **Customize profile.** Profile editor → pick theme, edit mood/bio, upload avatar (R2), pin 3 fav GIFs → public profile renders as mini-site with guestbook.
7. **Moderate.** Owner/mod opens room settings → mute/ban member, delete message. Any user → "Report" on any message/profile → entry in `reports`.

---

## 6. Design System

**Visual language.** Soft sky-blue gradients, glass panels, pixel icons, subtle drop shadows. Modern usability with retro decoration. Default to readable contrast; decoration is opt-in via theme.

**Themes** (CSS custom properties, swappable on `<html data-theme=...>`):
| theme | vibe | palette |
|---|---|---|
| `msn-classic` | sky blue + soft white | `#3aa0e6` / `#eaf4fc` / `#1e3a5f` |
| `windows-xp` | luna blue + grass green | `#0050ee` / `#86b6f0` / `#3a6ea5` |
| `aero` | frosted glass | translucent whites + `#7fb8e8` |
| `pixel-room` | warm pixel art | `#f1c27d` / `#c89b6c` / `#1d1d2b` |
| `emo-night` | mid-2000s emo | `#0c0c10` / `#ff2e63` / `#252a34` |
| `cyber-cafe` | neon dark | `#0ff` / `#f0f` / `#10112a` |

**Components** (`apps/web/src/components/retro/`): `Window` (draggable on desktop, full-screen on mobile), `RetroButton`, `RetroCard`, `Pill`, `StatusDot`, `PixelBadge`, `Tooltip`, `Toast`, `Modal`, `Avatar`, `Tabs`.

**Type.** UI body: Inter / system. Decorative headings: "Pixelated MS Sans" via web font (Press Start 2P fallback for pixel theme). All theme-scoped.

**Motion.** Framer Motion for window enter/exit, nudge shake, hover lifts. Respect `prefers-reduced-motion`.

**Accessibility.** All interactive controls keyboard-reachable, `aria-*` labels, `:focus-visible` rings, sufficient contrast checked against WCAG AA on light themes.

---

## 7. Security & Privacy

- **Sessions.** On login, generate 32-byte random token → store `sess:<token>` in KV with 30-day TTL → set as HttpOnly, Secure, SameSite=Lax cookie. Logout = delete KV key + clear cookie. No JWTs.
- **Passwords.** PBKDF2-SHA256, 210k iterations, 16-byte salt, all via Web Crypto (Workers-supported). Never log.
- **Turnstile.** Required on register, login, report, room create. Server verifies via siteverify endpoint. In dev (`USE_TURNSTILE=0`) skipped.
- **Rate limits.** Per-user, KV-counter sliding window. Defaults: messages 10/10s, friend requests 20/h, room create 3/h, reports 5/h.
- **Sanitization.** All user text sanitized server-side (strip HTML tags, allow `\n`, max length per type). Display rendered as plain text + safe link autolinker on the client.
- **Upload validation.** Worker enforces: avatars ≤ 512 KB image/png|jpeg|webp; GIFs ≤ 4 MB image/gif|webp. MIME *and* magic-byte check. Stored in R2 under `users/<userId>/...`.
- **Authorization model** (replaces Supabase RLS — every D1 query routes through a Worker that checks):
  - Anyone may read their own user/profile.
  - Public profile fields (display_name, avatar, bio, mood, status, badges, fav_gifs, theme) readable to anyone authenticated.
  - DMs readable only to sender or recipient and only if neither has blocked the other.
  - Rooms readable only to members (or owner). Hidden rooms not listable.
  - Room messages mutable only by sender (delete own) or by `owner|mod` of that room.
  - Reports readable only by user with `is_admin = 1` (TODO; for MVP, the env var `ADMIN_USERNAMES` lists admins).
  - Blocks always one-sided and authored by the blocker.
- **Privacy.** No email required. No phone. No analytics by default. CSP headers set on Pages. CORS limited to the Pages origin.
- **Cookies / CSRF.** SameSite=Lax cookies + custom header `X-BlinkChat-Client: web` on state-changing requests; reject if missing. (Light CSRF mitigation suitable for an MVP.)

---

## 8. Roadmap

- v0.1 (this MVP): everything above.
- v0.2: push-style notifications via Web Push, profile vanity URLs, room sound packs, message reactions, image lightbox.
- v0.3: paywall scaffold (Stripe stub disabled), "BlinkChat Plus" — animated nicks, more rooms, more GIF slots, custom cursors, exclusive themes, Room Plus for owners (more members, mod log).
- v0.4: anti-raid mode, slowmode, audit log, federation tokens for self-hosters.
- v0.5: end-to-end encrypted DMs (libsignal-style), client crypto worker.
- Later: voice rooms (LiveKit free tier or self-hosted), mobile PWA polish, plugin system for room widgets.

---

## 9. Free-tier limits to respect

- **Workers**: 100k req/day free → enough for hundreds of MAU. Cache `GET` profile/user reads with `Cache-Control: private, max-age=30`.
- **D1**: 5 GB / 5M rows reads-per-day → fine; we use append-only messages with cleanup roadmap.
- **Durable Objects**: 1M req/month free → DM/Room WS fanout uses one DO per channel; no global broadcast objects.
- **R2**: 10 GB free, no egress fees → enforce upload size caps strictly.
- **KV**: 100k reads/day, 1k writes/day free → keep KV for sessions + rate-limit counters only; nothing hot-loop.
- **Turnstile**: free, unlimited.
- **Pages**: unlimited static requests, 500 builds/mo.
