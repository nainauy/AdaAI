-- Session metadata used by the device/session management experience.
ALTER TABLE auth_sessions
  ADD COLUMN IF NOT EXISTS device_label TEXT NOT NULL DEFAULT 'Unknown device';
ALTER TABLE auth_sessions
  ADD COLUMN IF NOT EXISTS device_type TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS browser TEXT;
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS ip_hash TEXT;
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_expires
  ON auth_sessions(user_id, expires_at DESC);
