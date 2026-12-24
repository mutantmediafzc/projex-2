-- Authority Index: Common Crawl domain-graph positions for every client and competitor domain,
-- one row per domain per Common Crawl web graph release.
create table if not exists public.seo_authority_ranks (
  domain text not null,
  release text not null,
  release_total bigint not null,
  hc_pos bigint,
  hc_val double precision,
  pr_pos bigint,
  pr_val double precision,
  n_hosts integer,
  loaded_at timestamptz not null default now(),
  primary key (domain, release)
);
create index if not exists seo_authority_ranks_release on public.seo_authority_ranks (release);
alter table public.seo_authority_ranks enable row level security;
drop policy if exists "authority ranks readable" on public.seo_authority_ranks;
create policy "authority ranks readable" on public.seo_authority_ranks for select to authenticated using (true);

-- Calibration of the 0-100 scale (fitted once against Semrush Authority Scores). Single row.
create table if not exists public.seo_authority_calibration (
  id text primary key default 'default',
  slope double precision not null default 100,
  intercept double precision not null default 0,
  note text,
  updated_at timestamptz not null default now()
);
insert into public.seo_authority_calibration (id) values ('default') on conflict do nothing;
alter table public.seo_authority_calibration enable row level security;
drop policy if exists "authority calibration readable" on public.seo_authority_calibration;
create policy "authority calibration readable" on public.seo_authority_calibration for select to authenticated using (true);
