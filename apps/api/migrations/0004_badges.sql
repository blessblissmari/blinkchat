PRAGMA foreign_keys = ON;

-- Catalog of badges available in the system.
-- The `kind` column lets the UI distinguish styles
--   'classic' — flat retro pill;
--   'plus'    — animated / glowing (paywall).
-- Slugs in profiles.badges (a JSON array) reference badges.id directly.
CREATE TABLE IF NOT EXISTS badges (
  id          TEXT PRIMARY KEY,
  label       TEXT NOT NULL,
  description TEXT,
  emoji       TEXT,
  kind        TEXT NOT NULL DEFAULT 'classic',
  created_at  INTEGER NOT NULL
);

INSERT OR IGNORE INTO badges (id, label, description, emoji, kind, created_at) VALUES
  ('founder', '★ FOUNDER',  'Joined Братик in the very first wave.',     '★',  'classic', strftime('%s','now') * 1000),
  ('early',   'EARLY-BIRD', 'One of the first 100 accounts.',            '🐣', 'classic', strftime('%s','now') * 1000),
  ('artist',  'ARTIST',     'Posts art, drawings, GIF magic.',           '🎨', 'classic', strftime('%s','now') * 1000),
  ('hostess', 'HOSTESS',    'Owns at least one room.',                   '🏠', 'classic', strftime('%s','now') * 1000),
  ('blink',   'BLINK',      'Sent more than a hundred chat messages.',   '✨', 'classic', strftime('%s','now') * 1000),
  ('plus',    'PLUS',       'Supports Братик with a Plus subscription.', '💖', 'plus',    strftime('%s','now') * 1000);

-- Audit log of moderator actions on badges. Useful for transparency
-- ("who gave dasha the artist badge?") and for future Reports/Audit UI.
CREATE TABLE IF NOT EXISTS badge_audit (
  id          TEXT PRIMARY KEY,
  actor_id    TEXT NOT NULL REFERENCES users(id) ON DELETE SET NULL,
  target_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id    TEXT NOT NULL,
  action      TEXT NOT NULL,        -- 'grant' | 'revoke'
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS badge_audit_target_idx ON badge_audit(target_id);
CREATE INDEX IF NOT EXISTS badge_audit_actor_idx  ON badge_audit(actor_id);
