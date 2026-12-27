-- Monthly figures per social client and platform, pulled from the connected accounts (src/lib/social/insights.ts).
create table if not exists social_monthly_metrics (
  project_id uuid not null references social_projects(id) on delete cascade,
  month date not null,
  platform text not null,
  metrics jsonb not null default '{}'::jsonb,
  top_posts jsonb not null default '[]'::jsonb,
  error text,
  fetched_at timestamptz not null default now(),
  primary key (project_id, month, platform)
);
-- Read and written by the server only (service role); the app reads it through /api/social-media/[id]/metrics.
alter table social_monthly_metrics enable row level security;
