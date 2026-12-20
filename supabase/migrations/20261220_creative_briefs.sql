-- Creative briefs (Production > Creatives): one creative request per row, for Branding, Social Media and Performance Marketing clients. Separate from the older, unused creative_requests (Design Requests) tables.
create table if not exists public.creative_briefs (
  id uuid primary key default gen_random_uuid(),
  req_no bigserial,
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  request_type text not null check (request_type in ('branding', 'social_media', 'performance_marketing')),
  status text not null default 'production' check (status in ('production', 'creative_development', 'creative_approval', 'final_approval', 'completed')),
  title text not null,
  purpose text,
  target_audience text,
  has_guidelines text check (has_guidelines in ('yes', 'no')),
  guidelines_link text,
  guideline_strictness text check (guideline_strictness in ('strict', 'some', 'free')),
  key_message text,
  desired_reaction text,
  tone_of_voice text,
  mood text,
  inspiration text,
  what_we_like text,
  content_info text,
  must_include_avoid text,
  deliverables text,
  specs text,
  cta text,
  draft_due date,
  final_due date not null,
  owner_id uuid references public.users(id) on delete set null,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists creative_briefs_company_idx on public.creative_briefs (company_id);
create index if not exists creative_briefs_final_due_idx on public.creative_briefs (final_due);

alter table public.creative_briefs enable row level security;
drop policy if exists "Staff can view creative briefs" on public.creative_briefs;
create policy "Staff can view creative briefs" on public.creative_briefs for select to authenticated using (true);
drop policy if exists "Staff can add creative briefs" on public.creative_briefs;
create policy "Staff can add creative briefs" on public.creative_briefs for insert to authenticated with check (true);
drop policy if exists "Staff can update creative briefs" on public.creative_briefs;
create policy "Staff can update creative briefs" on public.creative_briefs for update to authenticated using (true);
drop policy if exists "Staff can delete creative briefs" on public.creative_briefs;
create policy "Staff can delete creative briefs" on public.creative_briefs for delete to authenticated using (true);

-- New creative requests notify Raven (notification source "creative").
alter table public.tasks drop constraint if exists tasks_source_check;
alter table public.tasks add constraint tasks_source_check check (source = any (array['operations','admin','social_workflow','leave','document_request','seo_workflow','email_workflow','client_feedback','brand_briefing','document','creative']));

-- Each client's Creatives status (Active / Paused / Completed); clients with no row are Active.
create table if not exists public.creative_clients (
  company_id uuid primary key references public.companies(id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'paused', 'completed')),
  updated_at timestamptz not null default now()
);
alter table public.creative_clients enable row level security;
drop policy if exists "Staff can view creative clients" on public.creative_clients;
create policy "Staff can view creative clients" on public.creative_clients for select to authenticated using (true);
drop policy if exists "Staff can add creative clients" on public.creative_clients;
create policy "Staff can add creative clients" on public.creative_clients for insert to authenticated with check (true);
drop policy if exists "Staff can update creative clients" on public.creative_clients;
create policy "Staff can update creative clients" on public.creative_clients for update to authenticated using (true);
drop policy if exists "Staff can delete creative clients" on public.creative_clients;
create policy "Staff can delete creative clients" on public.creative_clients for delete to authenticated using (true);
