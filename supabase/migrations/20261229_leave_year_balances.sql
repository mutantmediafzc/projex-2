-- Holiday Tracker balances per calendar year (a leave counts in the year it starts).
-- 2026 is seeded from the running balances on users; later years start at zero and HR fills them in,
-- with up to 5 annual days carried over from the year before.
create table if not exists public.leave_year_balances (
  user_id uuid not null references public.users(id) on delete cascade,
  year int not null check (year between 2020 and 2100),
  annual_used numeric not null default 0,
  sick_used numeric not null default 0,
  lieu_used numeric not null default 0,
  lieu_total numeric not null default 0,
  maternity_used numeric not null default 0,
  ticket_price numeric not null default 0,
  ticket_price_claimed numeric not null default 0,
  carry_over numeric not null default 0 check (carry_over between 0 and 5),
  updated_at timestamptz not null default now(),
  primary key (user_id, year)
);
alter table public.leave_year_balances enable row level security;

insert into public.leave_year_balances (user_id, year, annual_used, sick_used, lieu_used, lieu_total, maternity_used, ticket_price, ticket_price_claimed)
select id, 2026, coalesce(annual_leave_used, 0), coalesce(sick_leave_used, 0), coalesce(lieu_leave_used, 0), coalesce(lieu_leave_total, 0),
       coalesce(maternity_leave_used, 0), coalesce(ticket_price, 0), coalesce(ticket_price_claimed, 0)
from public.users
on conflict (user_id, year) do nothing;

-- Adds (or with a negative number removes) days of one leave type in one year.
create or replace function public.leave_year_add(p_user uuid, p_year int, p_type text, p_days numeric) returns void
language plpgsql as $$
begin
  insert into public.leave_year_balances (user_id, year) values (p_user, p_year) on conflict (user_id, year) do nothing;
  update public.leave_year_balances set
    annual_used = case when p_type = 'annual' then greatest(0, annual_used + p_days) else annual_used end,
    sick_used = case when p_type = 'sick' then greatest(0, sick_used + p_days) else sick_used end,
    lieu_used = case when p_type = 'lieu' then greatest(0, lieu_used + p_days) else lieu_used end,
    maternity_used = case when p_type = 'maternity' then greatest(0, maternity_used + p_days) else maternity_used end,
    updated_at = now()
  where user_id = p_user and year = p_year;
end;
$$;

-- Approved leave already in the 2026 running balance but starting in a later year moves to that year.
do $$
declare r record;
begin
  for r in
    select user_id, extract(year from start_date)::int as y, leave_type, sum(days_count) as d
    from public.leaves
    where status = 'approved' and extract(year from start_date)::int > 2026 and leave_type in ('annual', 'sick', 'lieu', 'maternity')
    group by 1, 2, 3
  loop
    perform public.leave_year_add(r.user_id, 2026, r.leave_type, -r.d);
    perform public.leave_year_add(r.user_id, r.y, r.leave_type, r.d);
  end loop;
end $$;

-- Approving and deleting leave now update the balance of the year the leave starts in.
create or replace function public.update_leave_balance_on_approval()
returns trigger language plpgsql as $function$
begin
  if new.status = 'approved' and old.status = 'pending' then
    if new.leave_type in ('annual', 'sick', 'maternity', 'lieu') then
      perform public.leave_year_add(new.user_id, extract(year from new.start_date)::int, new.leave_type, new.days_count);
    end if;
    new.reviewed_at = now();
  end if;
  return new;
end;
$function$;

create or replace function public.restore_leave_balance_on_delete()
returns trigger language plpgsql as $function$
begin
  if old.status = 'approved' and old.leave_type in ('annual', 'sick', 'maternity', 'lieu') then
    perform public.leave_year_add(old.user_id, extract(year from old.start_date)::int, old.leave_type, -old.days_count);
  end if;
  return old;
end;
$function$;

-- Leave allowances per year (standard and Excalibur). 2026 and 2027 start from the current settings;
-- HR changes 2027 in Settings without touching 2026.
create table if not exists public.leave_policy_years (
  year int primary key check (year between 2020 and 2100),
  standard_annual_total numeric(5,1) not null default 30,
  standard_sick_total numeric(5,1) not null default 90,
  standard_lieu_total numeric(5,1) not null default 0,
  excalibur_annual_total numeric(5,1) not null default 25,
  excalibur_sick_total numeric(5,1) not null default 0,
  excalibur_lieu_total numeric(5,1) not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);
alter table public.leave_policy_years enable row level security;

insert into public.leave_policy_years (year, standard_annual_total, standard_sick_total, standard_lieu_total, excalibur_annual_total, excalibur_sick_total, excalibur_lieu_total)
select y, standard_annual_total, standard_sick_total, standard_lieu_total, excalibur_annual_total, excalibur_sick_total, excalibur_lieu_total
from public.leave_policy_settings, (values (2026), (2027)) as years(y)
where id = 'default'
on conflict (year) do nothing;
