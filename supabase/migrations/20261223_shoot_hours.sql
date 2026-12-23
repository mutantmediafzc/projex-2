-- Production tab: a post says whether it needs a shoot and how many hours the shoot takes.
alter table public.social_posts add column if not exists requires_shoot boolean;
alter table public.social_posts add column if not exists shoot_hours numeric(6,2);

-- Shoot hours each calendar gets per month (Social Media calendars and Performance Marketing projects).
create table if not exists public.shoot_hour_allowances (
  id uuid primary key default gen_random_uuid(),
  social_project_id uuid references public.social_projects(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  month date not null,
  hours numeric(6,2) not null default 0,
  updated_at timestamptz not null default now(),
  constraint shoot_hour_allowances_one_calendar check ((social_project_id is null) <> (project_id is null))
);
create unique index if not exists shoot_hour_allowances_social_month on public.shoot_hour_allowances (social_project_id, month) where social_project_id is not null;
create unique index if not exists shoot_hour_allowances_project_month on public.shoot_hour_allowances (project_id, month) where project_id is not null;

alter table public.shoot_hour_allowances enable row level security;
drop policy if exists "Staff manage shoot hours" on public.shoot_hour_allowances;
create policy "Staff manage shoot hours" on public.shoot_hour_allowances for all to authenticated using (true) with check (true);
