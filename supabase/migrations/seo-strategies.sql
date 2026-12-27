-- Monthly SEO & GEO strategy: drafted from the previous month's report, edited by the team, then published to the client's link.
create table if not exists public.seo_strategies (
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

alter table public.seo_strategies enable row level security;

drop policy if exists "Authenticated users can manage seo_strategies" on public.seo_strategies;
create policy "Authenticated users can manage seo_strategies" on public.seo_strategies
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
