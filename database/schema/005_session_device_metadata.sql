-- Add privacy-conscious device metadata to server-side sessions.
ALTER TABLE auth_sessions
  ADD COLUMN IF NOT EXISTS device_label TEXT NOT NULL DEFAULT 'Unknown device',
  ADD COLUMN IF NOT EXISTS device_type TEXT NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS browser TEXT,
  ADD COLUMN IF NOT EXISTS ip_hash TEXT;
