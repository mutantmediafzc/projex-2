-- Finance > Revenue Tracker: monthly costs and targets per team (revenue comes from invoices). Super Admins only (salaries).
create table if not exists public.revenue_months (
  id uuid primary key default gen_random_uuid(),
  month date not null unique,               -- first day of the month
  target numeric not null default 0,        -- the month's sales target
  updated_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.revenue_lines (
  id uuid primary key default gen_random_uuid(),
  month_id uuid not null references public.revenue_months(id) on delete cascade,
  team text not null check (team in ('integrated', 'growth', 'digital')),
  kind text not null check (kind in ('team_cost', 'external_cost')),
  label text not null default '',
  amount numeric not null default 0,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists revenue_lines_month_idx on public.revenue_lines(month_id);

alter table public.revenue_months enable row level security;
alter table public.revenue_lines enable row level security;
drop policy if exists "Super Admins manage revenue months" on public.revenue_months;
create policy "Super Admins manage revenue months" on public.revenue_months for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
drop policy if exists "Super Admins manage revenue lines" on public.revenue_lines;
create policy "Super Admins manage revenue lines" on public.revenue_lines for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
