-- A person can belong to several companies: contacts.company_id stays their main company, the rest are listed here.
create table if not exists public.contact_companies (
  contact_id uuid not null references public.contacts(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (contact_id, company_id)
);
create index if not exists contact_companies_company on public.contact_companies (company_id);
alter table public.contact_companies enable row level security;
drop policy if exists "Signed-in staff manage contact companies" on public.contact_companies;
create policy "Signed-in staff manage contact companies" on public.contact_companies for all to authenticated using (true) with check (true);
