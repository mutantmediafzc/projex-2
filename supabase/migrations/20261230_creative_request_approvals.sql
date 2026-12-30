-- Creative requests get an approval step.
--   Statuses: open (submitted) -> approved or rejected; approved -> in_progress -> completed.
--   Existing requests: Shoot -> Open; Designing/Editing, Creative Approval and Client Approval -> In Progress.
--   Branding requests also carry Website Assets and App Assets requests (request_type).
--   assigned_ids: who creates or edits it (chosen on approval); decided_by / decided_at: who approved or rejected it.
begin;

do $$
declare t text;
begin
  foreach t in array array['ad_creatives', 'branding_requests'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_status_check');
    execute format($q$update public.%I set status = case status
        when 'production' then 'open'
        when 'creatives_approval' then 'in_progress'
        when 'creative_approval' then 'in_progress'
        when 'final_approval' then 'in_progress'
        else status end$q$, t);
    execute format($q$alter table public.%I add constraint %I check (status in ('open', 'approved', 'in_progress', 'completed', 'rejected'))$q$, t, t || '_status_check');
    execute format('alter table public.%I alter column status set default %L', t, 'open');
    execute format('alter table public.%I add column if not exists assigned_ids uuid[] not null default %L', t, '{}');
    execute format('alter table public.%I add column if not exists decided_by uuid references public.users(id) on delete set null', t);
    execute format('alter table public.%I add column if not exists decided_at timestamptz', t);
  end loop;
end $$;

alter table public.branding_requests add column if not exists request_type text not null default 'branding';
alter table public.branding_requests drop constraint if exists branding_requests_request_type_check;
alter table public.branding_requests add constraint branding_requests_request_type_check check (request_type in ('branding', 'website_assets', 'app_assets'));

commit;
