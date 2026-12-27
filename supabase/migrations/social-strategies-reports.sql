-- Monthly social media strategy: drafted from the previous month's report, edited, then published to the client's link.
create table if not exists public.social_strategies (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.social_projects(id) on delete cascade,
  month date not null,
  title text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  data jsonb not null default '{}'::jsonb,
  created_by_user_id uuid references public.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, month)
);
alter table public.social_strategies enable row level security;
drop policy if exists "Authenticated users can manage social_strategies" on public.social_strategies;
create policy "Authenticated users can manage social_strategies" on public.social_strategies
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');

-- Monthly social media report: the written sections (Claude's draft, edited by the team) and whether it is shared.
create table if not exists public.social_monthly_reports (
  project_id uuid not null references public.social_projects(id) on delete cascade,
  month date not null,
  title text,
  status text not null default 'draft' check (status in ('draft', 'published')),
  narrative jsonb,
  generated_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (project_id, month)
);
alter table public.social_monthly_reports enable row level security;
drop policy if exists "Authenticated users can manage social_monthly_reports" on public.social_monthly_reports;
create policy "Authenticated users can manage social_monthly_reports" on public.social_monthly_reports
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
