-- When a deal is marked lost, mark its open tasks done so they stop showing
-- as overdue. Runs on every path that changes lead_status (deal page, board,
-- API, webhooks).
create or replace function public.complete_tasks_on_lost_deal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.lead_status = 'lost' and old.lead_status is distinct from 'lost' then
    update public.tasks
       set status = 'completed',
           completed_at = now(),
           updated_at = now()
     where lead_submission_id = new.id
       and status <> 'completed';
  end if;
  return new;
end;
$$;

drop trigger if exists complete_tasks_on_lost_deal on public.campaign_form_submissions;
create trigger complete_tasks_on_lost_deal
  after update of lead_status on public.campaign_form_submissions
  for each row
  execute function public.complete_tasks_on_lost_deal();

-- One-off: close open tasks on deals that are already lost.
update public.tasks t
   set status = 'completed',
       completed_at = now(),
       updated_at = now()
  from public.campaign_form_submissions d
 where t.lead_submission_id = d.id
   and d.lead_status = 'lost'
   and t.status <> 'completed';
