-- One Cream-wide connection per outside service (Dropbox first): who connected it and its long-lived token.
-- Server-only: RLS on with no policies, so only the service role reads it.
create table if not exists app_integrations (
  provider text primary key,
  refresh_token text not null,
  access_token text,
  expires_at timestamptz,
  account_label text,
  connected_by uuid,
  updated_at timestamptz not null default now()
);
alter table app_integrations enable row level security;
