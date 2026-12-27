-- Stories recorded every six hours (they expire after 24 hours and the APIs don't list past ones).
create table if not exists public.social_story_log (
  platform text not null,
  story_id text not null,
  project_id uuid not null references public.social_projects(id) on delete cascade,
  media_type text,
  permalink text,
  thumbnail text,
  posted_at timestamptz not null,
  views integer,
  reach integer,
  captured_at timestamptz not null default now(),
  primary key (platform, story_id)
);
create index if not exists social_story_log_project_posted on public.social_story_log (project_id, posted_at);
alter table public.social_story_log enable row level security;
