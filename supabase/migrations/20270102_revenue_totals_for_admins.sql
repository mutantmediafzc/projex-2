-- Revenue Tracker for Admins and Super Admins: each month's target and its team costs as one total.
-- The salary lines themselves stay Owner only (revenue_lines / revenue_months RLS is unchanged).
create or replace function public.revenue_month_totals()
returns table (month_id uuid, month date, target numeric, team_cost numeric)
language sql
stable
security definer
set search_path = public
as $$
  select m.id, m.month, m.target, coalesce(sum(l.amount) filter (where l.kind = 'team_cost'), 0)
  from public.revenue_months m
  left join public.revenue_lines l on l.month_id = m.id
  where exists (select 1 from public.users u where u.id = auth.uid() and u.role in ('admin', 'super_admin', 'owner'))
  group by m.id, m.month, m.target
  order by m.month;
$$;

revoke all on function public.revenue_month_totals() from public, anon;
grant execute on function public.revenue_month_totals() to authenticated;
