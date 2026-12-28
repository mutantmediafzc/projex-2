-- Cream publishes SEO & GEO articles to Mutant-built websites (src/lib/sitePublish.ts). Already applied.
create table if not exists public.seo_site_connections (
  project_id uuid primary key references public.social_projects(id) on delete cascade,
  site_url text not null,
  kind text not null default 'mutant_cms',
  enabled boolean not null default true,
  categories text[] not null default '{}',
  authors jsonb not null default '[]'::jsonb,
  last_import_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.seo_site_connections enable row level security;
drop policy if exists seo_site_connections_read on public.seo_site_connections;
create policy seo_site_connections_read on public.seo_site_connections for select to authenticated using (true);

-- One-time tokens a site confirms with Cream. Server only (RLS on, no policies).
create table if not exists public.site_publish_tokens (
  token_hash text primary key,
  host text not null,
  digest text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);
alter table public.site_publish_tokens enable row level security;

alter table public.website_blogs
  add column if not exists site_post_id text,
  add column if not exists site_slug text,
  add column if not exists site_fields jsonb not null default '{}'::jsonb,
  add column if not exists site_status text,
  add column if not exists site_image_source text,
  add column if not exists site_image_url text,
  add column if not exists site_synced_at timestamptz,
  add column if not exists site_sync_error text,
  add column if not exists live_url text,
  add column if not exists live_checked_at timestamptz,
  add column if not exists live_alerted_at timestamptz,
  add column if not exists distribution_reminded_at timestamptz,
  add column if not exists gbp_post text;
create unique index if not exists website_blogs_site_post_key on public.website_blogs(project_id, site_post_id) where site_post_id is not null;
