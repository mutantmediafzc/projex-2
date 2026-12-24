-- SEO & GEO > client > Technical Checks: one row per completed checklist item.
-- Items are defined in src/lib/seoTechnicalChecks.ts (item_key).
create table if not exists public.seo_technical_checks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.social_projects(id) on delete cascade,
  item_key text not null,
  completed_on date not null default current_date,
  completed_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (client_id, item_key)
);
create index if not exists seo_technical_checks_client_idx on public.seo_technical_checks (client_id);

alter table public.seo_technical_checks enable row level security;
drop policy if exists "Users can view technical checks" on public.seo_technical_checks;
create policy "Users can view technical checks" on public.seo_technical_checks for select to authenticated using (true);
drop policy if exists "Users can create technical checks" on public.seo_technical_checks;
create policy "Users can create technical checks" on public.seo_technical_checks for insert to authenticated with check (true);
drop policy if exists "Users can update technical checks" on public.seo_technical_checks;
create policy "Users can update technical checks" on public.seo_technical_checks for update to authenticated using (true);
drop policy if exists "Users can delete technical checks" on public.seo_technical_checks;
create policy "Users can delete technical checks" on public.seo_technical_checks for delete to authenticated using (true);
