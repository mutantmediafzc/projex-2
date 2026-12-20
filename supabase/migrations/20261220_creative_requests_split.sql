-- Creative requests now live in each service's own database:
--   Social Media          -> social_posts (Production), brief kept in social_posts.creative_brief
--   Performance Marketing -> ad_creatives
--   Branding              -> branding_requests
-- The single creative_briefs table is removed (it never held data).
drop table if exists public.creative_briefs;

alter table public.social_posts add column if not exists creative_brief jsonb;

create table if not exists public.ad_creatives (
  id uuid primary key default gen_random_uuid(),
  req_no bigserial,
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  status text not null default 'production' check (status in ('production', 'creatives_approval', 'creative_approval', 'final_approval', 'completed')),
  title text not null,
  brief jsonb not null default '{}'::jsonb,
  draft_due date,
  final_due date not null,
  owner_id uuid references public.users(id) on delete set null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.branding_requests (
  id uuid primary key default gen_random_uuid(),
  req_no bigserial,
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  status text not null default 'production' check (status in ('production', 'creatives_approval', 'creative_approval', 'final_approval', 'completed')),
  title text not null,
  brief jsonb not null default '{}'::jsonb,
  draft_due date,
  final_due date not null,
  owner_id uuid references public.users(id) on delete set null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ad_creatives_project_idx on public.ad_creatives (project_id);
create index if not exists ad_creatives_company_idx on public.ad_creatives (company_id);
create index if not exists branding_requests_project_idx on public.branding_requests (project_id);
create index if not exists branding_requests_company_idx on public.branding_requests (company_id);

alter table public.ad_creatives enable row level security;
alter table public.branding_requests enable row level security;
do $$
declare t text;
begin
  foreach t in array array['ad_creatives', 'branding_requests'] loop
    execute format('drop policy if exists "Staff can view %1$s" on public.%1$I', t);
    execute format('create policy "Staff can view %1$s" on public.%1$I for select to authenticated using (true)', t);
    execute format('drop policy if exists "Staff can add %1$s" on public.%1$I', t);
    execute format('create policy "Staff can add %1$s" on public.%1$I for insert to authenticated with check (true)', t);
    execute format('drop policy if exists "Staff can update %1$s" on public.%1$I', t);
    execute format('create policy "Staff can update %1$s" on public.%1$I for update to authenticated using (true)', t);
    execute format('drop policy if exists "Staff can delete %1$s" on public.%1$I', t);
    execute format('create policy "Staff can delete %1$s" on public.%1$I for delete to authenticated using (true)', t);
  end loop;
end $$;

-- "Delete this client's calendar" on Creatives takes the client off the list (status removed).
alter table public.creative_clients drop constraint if exists creative_clients_status_check;
alter table public.creative_clients add constraint creative_clients_status_check check (status in ('active', 'paused', 'completed', 'removed'));
