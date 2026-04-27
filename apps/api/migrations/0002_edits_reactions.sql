-- Edits, reactions, winks. See DESIGN.md.
-- Safe to run multiple times: uses IF NOT EXISTS / NOT EXISTS guards.

PRAGMA foreign_keys = ON;

-- direct_messages: track edits.
ALTER TABLE direct_messages ADD COLUMN edited_at INTEGER;
ALTER TABLE room_messages   ADD COLUMN edited_at INTEGER;

CREATE TABLE IF NOT EXISTS message_reactions (
  scope        TEXT NOT NULL,                          -- 'dm' | 'room'
  message_id   TEXT NOT NULL,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji        TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  PRIMARY KEY (scope, message_id, user_id, emoji)
);
CREATE INDEX IF NOT EXISTS message_reactions_msg_idx
  ON message_reactions(scope, message_id);
