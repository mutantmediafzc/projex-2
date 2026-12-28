-- Performance Marketing monthly reports are per client (all the campaigns running that month), not per campaign.
create table if not exists public.client_ad_reports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  figures jsonb not null default '{}'::jsonb,
  summary text not null default '',
  next_steps text not null default '',
  saved_by uuid,
  saved_at timestamptz not null default now(),
  unique (project_id, month)
);
alter table public.client_ad_reports enable row level security;
drop policy if exists client_ad_reports_read on public.client_ad_reports;
create policy client_ad_reports_read on public.client_ad_reports for select to authenticated using (true);
