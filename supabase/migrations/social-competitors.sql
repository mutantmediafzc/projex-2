-- Competitor watch: public Instagram (Business Discovery) and YouTube accounts tracked per social client.
create table if not exists public.social_competitors (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.social_projects(id) on delete cascade,
  platform text not null check (platform in ('instagram', 'youtube')),
  handle text not null,
  external_id text,
  name text,
  avatar text,
  url text,
  is_self boolean not null default false,
  created_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  unique (project_id, platform, handle)
);
create table if not exists public.social_competitor_months (
  competitor_id uuid not null references public.social_competitors(id) on delete cascade,
  month date not null,
  metrics jsonb not null default '{}'::jsonb,
  top_posts jsonb not null default '[]'::jsonb,
  error text,
  fetched_at timestamptz not null default now(),
  primary key (competitor_id, month)
);
alter table public.social_competitors enable row level security;
alter table public.social_competitor_months enable row level security;
