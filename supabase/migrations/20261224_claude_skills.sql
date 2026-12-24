-- Claude in Cream: skills are saved instructions a user loads in the chat by typing /command.
-- Super Admins manage them on /claude/skills (writes go through the API with the service role).
create table if not exists public.claude_skills (
  id uuid primary key default gen_random_uuid(),
  command text not null unique check (command ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  name text not null,
  description text not null default '',
  instructions text not null,
  enabled boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.claude_skills enable row level security;
drop policy if exists "Staff can view Claude skills" on public.claude_skills;
create policy "Staff can view Claude skills" on public.claude_skills for select to authenticated using (true);
