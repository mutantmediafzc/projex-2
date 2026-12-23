-- Who did what to a social media post: stage moves, new posts, designer changes.
-- Client replies and caption edits live in social_content_feedback and social_post_caption_edits.
create table if not exists public.social_post_history (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts(id) on delete cascade,
  actor_user_id uuid,
  actor_name text,
  event text not null,
  from_status text,
  to_status text,
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists social_post_history_post on public.social_post_history (post_id, created_at desc);
alter table public.social_post_history enable row level security;
create policy "Staff read post history" on public.social_post_history for select to authenticated using (true);
create policy "Staff add post history" on public.social_post_history for insert to authenticated with check (true);
