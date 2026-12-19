-- Two-way Google Calendar sync for the Cream calendar (/appointments).
-- Each staff member connects their own Google account (@mutant.ae or Gmail).

-- OAuth tokens per user. RLS is on with no policies, so only the service role
-- (server API routes) can read or write tokens; the browser never sees them.
CREATE TABLE IF NOT EXISTS google_calendar_connections (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  google_email text NOT NULL,
  refresh_token text NOT NULL,
  access_token text,
  access_token_expires_at timestamptz,
  calendar_id text NOT NULL DEFAULT 'primary',
  sync_token text,
  last_synced_at timestamptz,
  last_sync_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE google_calendar_connections ENABLE ROW LEVEL SECURITY;

-- Link appointments to Google events.
ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS calendar_owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS google_event_id text,
  ADD COLUMN IF NOT EXISTS google_calendar_id text,
  -- google_meet_link and notes already exist on appointments and are reused.
  ADD COLUMN IF NOT EXISTS google_meet_link text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS guest_emails text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS google_synced_at timestamptz;

-- Not partial, so the sync can upsert on it; rows without a Google event have
-- NULLs here, which never clash.
CREATE UNIQUE INDEX IF NOT EXISTS appointments_google_event_unique
  ON appointments (calendar_owner_id, google_event_id);

CREATE INDEX IF NOT EXISTS appointments_calendar_owner_idx
  ON appointments (calendar_owner_id, start_time);

-- Events pulled from Google are stored with source = 'google'.
ALTER TABLE appointments DROP CONSTRAINT IF EXISTS appointments_source_check;
ALTER TABLE appointments
  ADD CONSTRAINT appointments_source_check CHECK (source IN ('manual', 'ai', 'google')) NOT VALID;
