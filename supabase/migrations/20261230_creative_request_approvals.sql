-- Creative requests get an approval step, then follow the creative flow on the client's creative calendar.
--   status (the request): open (submitted) -> approved or rejected; approved -> in_progress -> completed.
--   stage (the creative flow, once approved): production (Shoot), creatives_approval (Designing/Editing),
--     creative_approval, captions (Copywriting), final_approval (Client Approval), for_publishing (Scheduled), published (Live).
--   Existing requests: Shoot -> Open; Designing/Editing, Creative Approval and Client Approval -> In Progress at the
--   same stage; Completed stays Completed (stage Live).
--   Branding requests also carry Website Assets and App Assets requests (request_type).
--   assigned_ids: who creates it (chosen on approval); decided_by / decided_at: who approved or rejected it.
--   Production details (shoot), the Performance Marketing creative (media_urls) and a history go with each request.
begin;

do $$
declare t text;
begin
  foreach t in array array['ad_creatives', 'branding_requests'] loop
    execute format('alter table public.%I add column if not exists stage text not null default %L', t, 'production');
    execute format($q$update public.%I set stage = case status
        when 'creatives_approval' then 'creatives_approval'
        when 'creative_approval' then 'creative_approval'
        when 'final_approval' then 'final_approval'
        when 'completed' then 'published'
        else 'production' end$q$, t);
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_status_check');
    execute format($q$update public.%I set status = case status
        when 'production' then 'open'
        when 'creatives_approval' then 'in_progress'
        when 'creative_approval' then 'in_progress'
        when 'final_approval' then 'in_progress'
        else status end$q$, t);
    -- The older values stay allowed for the few minutes between this running and the new code going live.
    execute format($q$alter table public.%I add constraint %I check (status in ('open', 'approved', 'in_progress', 'completed', 'rejected', 'production', 'creatives_approval', 'creative_approval', 'final_approval'))$q$, t, t || '_status_check');
    execute format('alter table public.%I alter column status set default %L', t, 'open');
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_stage_check');
    execute format($q$alter table public.%I add constraint %I check (stage in ('production', 'creatives_approval', 'creative_approval', 'captions', 'final_approval', 'for_publishing', 'published'))$q$, t, t || '_stage_check');
    execute format('alter table public.%I add column if not exists assigned_ids uuid[] not null default %L', t, '{}');
    execute format('alter table public.%I add column if not exists decided_by uuid references public.users(id) on delete set null', t);
    execute format('alter table public.%I add column if not exists decided_at timestamptz', t);
    execute format('alter table public.%I add column if not exists requires_shoot boolean', t);
    execute format('alter table public.%I add column if not exists shoot_status text', t);
    execute format('alter table public.%I add column if not exists shoot_date date', t);
    execute format('alter table public.%I add column if not exists raw_assets_link text', t);
    execute format('alter table public.%I add column if not exists media_urls jsonb not null default %L', t, '[]');
  end loop;
end $$;

alter table public.branding_requests add column if not exists request_type text not null default 'branding';
alter table public.branding_requests drop constraint if exists branding_requests_request_type_check;
alter table public.branding_requests add constraint branding_requests_request_type_check check (request_type in ('branding', 'website_assets', 'app_assets'));

create table if not exists public.creative_request_history (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('ad', 'branding')),
  request_id uuid not null,
  actor_id uuid references public.users(id) on delete set null,
  actor_name text,
  event text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists creative_request_history_request_idx on public.creative_request_history (request_id, created_at);
alter table public.creative_request_history enable row level security;
drop policy if exists "Staff can view creative request history" on public.creative_request_history;
create policy "Staff can view creative request history" on public.creative_request_history for select to authenticated using (true);
drop policy if exists "Staff can add creative request history" on public.creative_request_history;
create policy "Staff can add creative request history" on public.creative_request_history for insert to authenticated with check (true);

commit;
