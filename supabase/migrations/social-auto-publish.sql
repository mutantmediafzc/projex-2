-- Auto-publishing social posts from the Content Calendar (Facebook and Instagram first).

-- One Meta connection per social client. Tokens are server-only: RLS is on with no policies,
-- so only the service role (API routes) can read or write this table.
create table if not exists social_connections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references social_projects(id) on delete cascade,
  provider text not null check (provider in ('meta')),
  account_name text,
  user_token text,
  token_expires_at timestamptz,
  -- Pages the login can manage, with their page tokens and linked Instagram accounts, to pick from.
  options jsonb not null default '[]'::jsonb,
  facebook_page_id text,
  facebook_page_name text,
  page_token text,
  instagram_id text,
  instagram_username text,
  connected_by uuid references users(id),
  connected_at timestamptz default now(),
  updated_at timestamptz default now(),
  last_error text,
  unique (project_id, provider)
);
alter table social_connections enable row level security;

-- Posts opt in to auto-publishing; results per platform: { instagram: { status, id, url, at, error } }.
alter table social_posts add column if not exists auto_publish boolean not null default false;
alter table social_posts add column if not exists publish_results jsonb not null default '{}'::jsonb;
alter table social_posts add column if not exists publishing_at timestamptz;
create index if not exists social_posts_auto_publish_idx on social_posts(auto_publish) where auto_publish;
