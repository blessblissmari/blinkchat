PRAGMA foreign_keys = ON;

-- Slowmode: minimum seconds between two messages from the same user.
-- 0 disables. Stored on the room row so the DO can read it on each msg.
ALTER TABLE rooms ADD COLUMN slowmode_seconds INTEGER NOT NULL DEFAULT 0;

-- Lockdown: when 1 the room rejects new joins (anti-raid mode).
ALTER TABLE rooms ADD COLUMN lockdown INTEGER NOT NULL DEFAULT 0;

-- Per-room moderator audit log. One row per moderator action so owners
-- can review who muted/banned/edited what and when.
CREATE TABLE IF NOT EXISTS room_audit (
  id          TEXT PRIMARY KEY,
  room_id     TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  actor_id    TEXT NOT NULL,
  target_id   TEXT,
  action      TEXT NOT NULL,
  payload     TEXT,
  created_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS room_audit_room_created_idx
  ON room_audit (room_id, created_at DESC);
