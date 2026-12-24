-- Websites linking to each client and competitor domain, from each Common Crawl domain web graph release (about quarterly).
create table if not exists public.seo_link_graph (
  release text not null,
  domain text not null,
  linking text[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (release, domain)
);
alter table public.seo_link_graph enable row level security;
