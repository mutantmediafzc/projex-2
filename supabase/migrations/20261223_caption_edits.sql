-- Captions a client edits on the shared calendar, with the caption it replaced.
create table if not exists public.social_post_caption_edits (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.social_posts(id) on delete cascade,
  client_name text not null,
  previous_caption text,
  new_caption text not null,
  created_at timestamptz not null default now()
);
create index if not exists social_post_caption_edits_post on public.social_post_caption_edits (post_id, created_at desc);
alter table public.social_post_caption_edits enable row level security;
create policy "Staff read caption edits" on public.social_post_caption_edits for select to authenticated using (true);
