-- Simplify project statuses to New / Ongoing / Completed / Cancelled.
-- Keeps a copy of the previous values in project_status_backup_20261219 so the change can be reversed:
--   update projects p set status = b.status, processed_outcome = b.processed_outcome
--   from project_status_backup_20261219 b where b.id = p.id;

begin;

create table if not exists public.project_status_backup_20261219 as
  select id, status, processed_outcome, now() as backed_up_at
  from public.projects;

-- Backup is for admins via the dashboard only; no client access.
alter table public.project_status_backup_20261219 enable row level security;

update public.projects
set status = case status
    when 'New Lead' then 'New'
    when 'Processed' then 'New'
    when 'Discovery' then 'New'
    when 'Proposal' then 'New'
    when 'Quotation' then 'New'
    when 'Invoice' then 'Ongoing'
    when 'Project Started' then 'Ongoing'
    when 'Project Ongoing' then 'Ongoing'
    when 'Project Delivered' then 'Completed'
    when 'Project Lost' then 'Cancelled'
  end,
  processed_outcome = null
where status in (
  'New Lead', 'Processed', 'Discovery', 'Proposal', 'Quotation',
  'Invoice', 'Project Started', 'Project Ongoing', 'Project Delivered', 'Project Lost'
);

commit;
