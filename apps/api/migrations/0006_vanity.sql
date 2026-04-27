PRAGMA foreign_keys = ON;

-- Optional vanity handle for Plus users. Resolved at /u/:vanity in
-- addition to the regular @username path. Lowercase 3..20 a-z0-9_-,
-- must not collide with an existing username.
ALTER TABLE profiles ADD COLUMN vanity TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_vanity_idx
  ON profiles (vanity) WHERE vanity IS NOT NULL;
