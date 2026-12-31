-- Saved Claude chats, one list per person. Read and written only through /api/claude/chats
-- (service role), which always filters on the signed-in user's id, so RLS has no policies.
create table if not exists public.claude_chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New chat',
  turns jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists claude_chats_user_updated on public.claude_chats (user_id, updated_at desc);
alter table public.claude_chats enable row level security;
