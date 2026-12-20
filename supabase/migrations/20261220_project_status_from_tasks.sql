-- Projects have no due date to work towards: their tasks set the progress and the status.
--   * a task is done and the project is New        -> Ongoing
--   * every task is done                           -> Completed
--   * a Completed project gets a new or reopened task -> Ongoing
-- Cancelled projects are never changed. Only project tasks count (source operations/admin), not notifications.
create or replace function public.project_status_from_tasks(target uuid) returns void language plpgsql security definer set search_path = public as $$
declare
  total int;
  done int;
  current_status text;
begin
  if target is null then return; end if;
  select status into current_status from projects where id = target;
  if current_status is null or current_status = 'Cancelled' then return; end if;
  select count(*), count(*) filter (where status = 'completed') into total, done
    from tasks where project_id = target and source in ('operations', 'admin');
  if total = 0 then return; end if;
  if done = total and current_status <> 'Completed' then
    update projects set status = 'Completed', updated_at = now() where id = target;
  elsif done < total and current_status = 'Completed' then
    update projects set status = 'Ongoing', updated_at = now() where id = target;
  elsif done > 0 and done < total and current_status = 'New' then
    update projects set status = 'Ongoing', updated_at = now() where id = target;
  end if;
end $$;

create or replace function public.tasks_project_status_trigger() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.project_status_from_tasks(new.project_id);
  end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.project_id is distinct from new.project_id) then
    perform public.project_status_from_tasks(old.project_id);
  end if;
  return null;
end $$;

drop trigger if exists tasks_project_status on public.tasks;
create trigger tasks_project_status after insert or update of status, project_id or delete on public.tasks
  for each row execute function public.tasks_project_status_trigger();
