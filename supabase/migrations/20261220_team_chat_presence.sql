-- Team chat "online" / "last seen": each signed-in browser updates its own row about once a minute.
create table if not exists public.team_chat_presence (
  user_id uuid primary key references public.users(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);
alter table public.team_chat_presence enable row level security;
drop policy if exists "Staff see when others were last online" on public.team_chat_presence;
create policy "Staff see when others were last online" on public.team_chat_presence for select to authenticated using (true);
drop policy if exists "Staff record their own last online" on public.team_chat_presence;
create policy "Staff record their own last online" on public.team_chat_presence for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "Staff update their own last online" on public.team_chat_presence;
create policy "Staff update their own last online" on public.team_chat_presence for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
do $$ begin begin alter publication supabase_realtime add table public.team_chat_presence; exception when duplicate_object then null; end; end $$;
