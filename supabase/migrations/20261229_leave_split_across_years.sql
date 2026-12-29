-- A leave that runs over New Year counts its working days in each year (Saturdays, Sundays and public holidays
-- never count). Approving or deleting leave splits it the same way.
create or replace function public.leave_working_days(p_from date, p_to date) returns numeric
language sql stable as $$
  select count(*)::numeric
  from generate_series(p_from, p_to, interval '1 day') d
  where p_from <= p_to
    and extract(isodow from d) not in (6, 7)
    and not exists (select 1 from public.public_holidays h where h.holiday_date::date = d::date);
$$;

-- Adds (sign 1) or removes (sign -1) one leave, split by year.
create or replace function public.leave_apply(p_user uuid, p_type text, p_start date, p_end date, p_days numeric, p_sign int)
returns void language plpgsql as $$
declare
  y int;
  first_year int := extract(year from p_start)::int;
  last_year int := extract(year from p_end)::int;
  part numeric;
  later numeric := 0;
begin
  if p_type not in ('annual', 'sick', 'maternity', 'lieu') then return; end if;
  if first_year = last_year then
    perform public.leave_year_add(p_user, first_year, p_type, p_sign * p_days);
    return;
  end if;
  -- Later years get their working days; the first year keeps the rest (so half days stay exact).
  for y in first_year + 1 .. last_year loop
    part := public.leave_working_days(make_date(y, 1, 1), least(p_end, make_date(y, 12, 31)));
    perform public.leave_year_add(p_user, y, p_type, p_sign * part);
    later := later + part;
  end loop;
  perform public.leave_year_add(p_user, first_year, p_type, p_sign * greatest(0, p_days - later));
end;
$$;

create or replace function public.update_leave_balance_on_approval()
returns trigger language plpgsql as $function$
begin
  if new.status = 'approved' and old.status = 'pending' then
    perform public.leave_apply(new.user_id, new.leave_type, new.start_date, new.end_date, new.days_count, 1);
    new.reviewed_at = now();
  end if;
  return new;
end;
$function$;

create or replace function public.restore_leave_balance_on_delete()
returns trigger language plpgsql as $function$
begin
  if old.status = 'approved' then
    perform public.leave_apply(old.user_id, old.leave_type, old.start_date, old.end_date, old.days_count, -1);
  end if;
  return old;
end;
$function$;

-- Recounts one leave's days (Saturdays, Sundays and public holidays excluded) and corrects the balances.
create or replace function public.leave_recount(p_id public.leaves.id%type) returns void
language plpgsql as $$
declare l record; n numeric;
begin
  select * into l from public.leaves where id = p_id;
  if not found or l.status not in ('approved', 'pending') then return; end if;
  n := public.leave_working_days(l.start_date, l.end_date);
  -- A half day stays a half day unless the day itself is now a holiday.
  if l.start_date = l.end_date and l.days_count < 1 then
    n := case when n = 0 then 0 else l.days_count end;
  end if;
  if n = l.days_count then return; end if;
  if l.status = 'approved' then
    perform public.leave_apply(l.user_id, l.leave_type, l.start_date, l.end_date, l.days_count, -1);
  end if;
  update public.leaves set days_count = n where id = p_id;
  if l.status = 'approved' then
    perform public.leave_apply(l.user_id, l.leave_type, l.start_date, l.end_date, n, 1);
  end if;
end;
$$;

-- Adding, moving or removing a public holiday recounts the leaves it falls in.
create or replace function public.public_holiday_recount() returns trigger
language plpgsql as $$
declare r record;
begin
  for r in
    select id from public.leaves
    where status in ('approved', 'pending')
      and ((tg_op <> 'DELETE' and new.holiday_date::date between start_date and end_date)
        or (tg_op <> 'INSERT' and old.holiday_date::date between start_date and end_date))
  loop
    perform public.leave_recount(r.id);
  end loop;
  return null;
end;
$$;
drop trigger if exists public_holiday_recount on public.public_holidays;
create trigger public_holiday_recount after insert or update or delete on public.public_holidays
  for each row execute function public.public_holiday_recount();

-- One-off: approved leave running over New Year was recorded wholly in its start year; split it by year.
do $$
declare r record;
begin
  for r in
    select user_id, leave_type, start_date, end_date, days_count
    from public.leaves
    where status = 'approved' and extract(year from start_date) < extract(year from end_date)
      and leave_type in ('annual', 'sick', 'maternity', 'lieu')
  loop
    perform public.leave_year_add(r.user_id, extract(year from r.start_date)::int, r.leave_type, -r.days_count);
    perform public.leave_apply(r.user_id, r.leave_type, r.start_date, r.end_date, r.days_count, 1);
  end loop;
end $$;

-- One-off: leaves filed before their public holidays were added get those days back.
do $$
declare r record;
begin
  for r in
    select distinct l.id from public.leaves l
    join public.public_holidays h on h.holiday_date::date between l.start_date and l.end_date
    where l.status in ('approved', 'pending')
  loop
    perform public.leave_recount(r.id);
  end loop;
end $$;
