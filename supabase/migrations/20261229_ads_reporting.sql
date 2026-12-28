-- Performance Marketing: live figures from Meta Ads and Google Ads for each campaign (src/lib/ads).

-- The one Meta login Cream reads ad accounts through (Mutant Media, a partner on the clients' ad accounts).
-- Google Ads uses the existing Google reporting login (seo_google_connection) with the adwords scope added.
-- Server only (RLS on, no policies): the token never reaches the browser.
create table if not exists public.ads_connections (
  provider text primary key check (provider in ('meta')),
  account_name text,
  user_token text not null,
  token_expires_at timestamptz,
  connected_by uuid,
  connected_at timestamptz not null default now()
);
alter table public.ads_connections enable row level security;

-- Which Meta / Google Ads campaigns a Cream campaign is made of:
-- [{ "platform": "meta" | "google", "account_id": "...", "account_name": "...", "campaigns": [{ "id": "...", "name": "..." }] }]
alter table public.marketing_campaigns add column if not exists ad_links jsonb not null default '[]'::jsonb;

-- Monthly campaign reports: the month's figures frozen when the report is saved, plus the team's notes.
create table if not exists public.campaign_reports (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.marketing_campaigns(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  figures jsonb not null default '{}'::jsonb,
  summary text not null default '',
  next_steps text not null default '',
  saved_by uuid,
  saved_at timestamptz not null default now(),
  unique (campaign_id, month)
);
alter table public.campaign_reports enable row level security;
drop policy if exists campaign_reports_read on public.campaign_reports;
create policy campaign_reports_read on public.campaign_reports for select to authenticated using (true);
