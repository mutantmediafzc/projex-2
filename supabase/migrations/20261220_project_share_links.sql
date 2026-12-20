-- Share Project Timeline: public links that show a client a project's timeline (task names, dates, status) without logging in.
create table if not exists public.project_share_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  expires_at timestamptz,
  created_by_user_id uuid references public.users(id),
  created_at timestamptz not null default now()
);
create index if not exists project_share_links_project_idx on public.project_share_links (project_id);
alter table public.project_share_links enable row level security;
drop policy if exists "Signed-in users manage project share links" on public.project_share_links;
create policy "Signed-in users manage project share links" on public.project_share_links for all to authenticated using (true) with check (true);
