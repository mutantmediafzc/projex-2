-- One Google account (Mutant's production login) that Cream uses to read every client's
-- Search Console and GA4. Holds a refresh token, so only the server (service role) can read it.
create table if not exists public.seo_google_connection (
  id text primary key default 'default',
  google_email text not null,
  refresh_token text not null,
  scopes text,
  connected_by uuid references auth.users(id) on delete set null,
  connected_at timestamptz not null default now()
);
alter table public.seo_google_connection enable row level security;
-- No policies: authenticated users cannot read the token; the API routes use the service role.
