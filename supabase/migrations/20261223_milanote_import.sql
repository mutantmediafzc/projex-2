-- Milanote import: where an imported board came from, a public bucket for its images,
-- and the posts (not live yet) that point at a Milanote board.
alter table public.danote_boards add column if not exists source_url text;
create unique index if not exists danote_boards_source_url on public.danote_boards (source_url) where source_url is not null;

insert into storage.buckets (id, name, public) values ('board-images', 'board-images', true) on conflict (id) do nothing;

create or replace function public.posts_for_milanote(mid text)
returns table (id uuid, danote_board_id uuid, subject text)
language sql stable security definer set search_path = public as $$
  select p.id, p.danote_board_id, p.subject
  from social_posts p
  where coalesce(p.workflow_status, '') <> 'published'
    and concat_ws(' ', p.shoot_notes, p.creative_notes, p.caption, p.raw_assets_link, p.first_comment, p.creative_brief::text) ilike '%milanote.com/' || mid || '%';
$$;
revoke all on function public.posts_for_milanote(text) from public, anon, authenticated;
