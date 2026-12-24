-- SEO & GEO monthly reports built from Google data.
-- seo_report_settings: where each client's data lives (Search Console property, GA4 property, site, competitors, AI prompts).
-- seo_monthly_data: one saved pull per client, month and source, so reports never re-query Google.

create table if not exists public.seo_report_settings (
  client_id uuid primary key references public.social_projects(id) on delete cascade,
  gsc_property text,                 -- e.g. sc-domain:bidllc.ae or https://bidllc.ae/
  ga4_property_id text,              -- numeric GA4 property id, e.g. 412345678
  website text,                      -- https://bidllc.ae/
  competitors text[] not null default '{}',
  ai_prompts text[] not null default '{}',
  ga4_event_map jsonb not null default '{}'::jsonb, -- optional overrides: { "leads": ["form_submit"], "whatsapp": ["whatsapp_click"], ... }
  updated_at timestamptz not null default now()
);

create table if not exists public.seo_monthly_data (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.social_projects(id) on delete cascade,
  month date not null,               -- first day of the month
  source text not null,              -- gsc | gsc_ai | ga4 | crawl | authority | links | ai_answers | manual
  data jsonb not null default '{}'::jsonb,
  error text,
  fetched_at timestamptz not null default now(),
  unique (client_id, month, source)
);
create index if not exists seo_monthly_data_client_month_idx on public.seo_monthly_data (client_id, month);

alter table public.seo_report_settings enable row level security;
alter table public.seo_monthly_data enable row level security;

drop policy if exists "Staff can view SEO report settings" on public.seo_report_settings;
create policy "Staff can view SEO report settings" on public.seo_report_settings for select to authenticated using (true);
drop policy if exists "Staff can edit SEO report settings" on public.seo_report_settings;
create policy "Staff can edit SEO report settings" on public.seo_report_settings for all to authenticated using (true) with check (true);

drop policy if exists "Staff can view SEO monthly data" on public.seo_monthly_data;
create policy "Staff can view SEO monthly data" on public.seo_monthly_data for select to authenticated using (true);
