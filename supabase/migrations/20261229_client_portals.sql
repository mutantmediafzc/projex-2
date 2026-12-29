-- Client portal: one private link per client company (/portal/<token>) that shows everything Mutant Media
-- does for them (social, SEO & GEO, Email & WhatsApp, Performance Marketing, website projects, invoices).
create table if not exists public.client_portals (
  company_id uuid primary key references public.companies(id) on delete cascade,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  enabled boolean not null default true,
  created_by_user_id uuid references public.users(id),
  created_at timestamptz not null default now()
);
alter table public.client_portals enable row level security;
drop policy if exists "Signed-in users manage client portals" on public.client_portals;
create policy "Signed-in users manage client portals" on public.client_portals for all to authenticated using (true) with check (true);
