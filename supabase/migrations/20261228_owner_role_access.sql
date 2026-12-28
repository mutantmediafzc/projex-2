-- Owner role and User Management > Access.
-- Part 1 (applied before the code went live): the access grid and the Owner checks.
create table if not exists public.role_access (
  page text not null,
  role text not null check (role in ('staff', 'admin', 'super_admin')),
  allowed boolean not null,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (page, role)
);
alter table public.role_access enable row level security;
drop policy if exists role_access_read on public.role_access;
create policy role_access_read on public.role_access for select to authenticated using (true);

create or replace function public.is_owner() returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.users where id = auth.uid() and role = 'owner') $$;

-- Owners keep every Super Admin power.
create or replace function public.is_super_admin() returns boolean
  language sql stable security definer set search_path = public
  as $$ select exists (select 1 from public.users where id = auth.uid() and role in ('super_admin', 'owner')) $$;

-- Part 2 (applied once the code was live): roles, and salaries for Owners only.
update public.users set role = 'owner' where full_name in ('Jeano Pangan', 'Shenna Esguerra', 'Carlo Nickson');
update public.users set role = 'super_admin' where full_name = 'Majd Saleh';
update auth.users u set raw_user_meta_data = coalesce(u.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('role', p.role)
  from public.users p where p.id = u.id and p.full_name in ('Jeano Pangan', 'Shenna Esguerra', 'Carlo Nickson', 'Majd Saleh');

drop policy if exists "Super Admins manage revenue lines" on public.revenue_lines;
drop policy if exists "Owners manage revenue lines" on public.revenue_lines;
create policy "Owners manage revenue lines" on public.revenue_lines for all to authenticated using (public.is_owner()) with check (public.is_owner());
drop policy if exists "Super Admins manage revenue months" on public.revenue_months;
drop policy if exists "Owners manage revenue months" on public.revenue_months;
create policy "Owners manage revenue months" on public.revenue_months for all to authenticated using (public.is_owner()) with check (public.is_owner());
