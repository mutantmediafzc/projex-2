-- Deals: Brevo's Mutant Leads stages, a lost reason, deal notes and the Meta (Make) webhook setting.

alter table public.campaign_form_submissions drop constraint if exists campaign_form_submissions_lead_status_check;

update public.campaign_form_submissions set lead_status = 'discovery' where lead_status = 'campaign_leads';
update public.campaign_form_submissions set lead_status = 'reconnect' where lead_status = 'outreach';
update public.campaign_form_submissions set lead_status = 'for_audit' where lead_status = 'audit';
update public.campaign_lead_status_history set from_status = 'discovery' where from_status = 'campaign_leads';
update public.campaign_lead_status_history set to_status = 'discovery' where to_status = 'campaign_leads';
update public.campaign_lead_status_history set from_status = 'reconnect' where from_status = 'outreach';
update public.campaign_lead_status_history set to_status = 'reconnect' where to_status = 'outreach';
update public.campaign_lead_status_history set from_status = 'for_audit' where from_status = 'audit';
update public.campaign_lead_status_history set to_status = 'for_audit' where to_status = 'audit';

alter table public.campaign_form_submissions alter column lead_status set default 'discovery';
alter table public.campaign_form_submissions add constraint campaign_form_submissions_lead_status_check
  check (lead_status = any (array[
    'discovery', 'for_audit', 'qualified', 'call_booked', 'commercial_proposal', 'proposal_sent',
    'sign_off', 'for_invoicing', 'reconnect', 'won', 'lost'
  ]));

alter table public.campaign_form_submissions
  add column if not exists lost_reason text,
  add column if not exists brevo_deal_id text;
create unique index if not exists campaign_form_submissions_brevo_deal_id_key
  on public.campaign_form_submissions (brevo_deal_id) where brevo_deal_id is not null;

create table if not exists public.deal_notes (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.campaign_form_submissions(id) on delete cascade,
  body text not null,
  author_id uuid references public.users(id) on delete set null,
  author_name text,
  created_at timestamptz not null default now(),
  brevo_note_id text unique
);
create index if not exists deal_notes_submission_id_idx on public.deal_notes (submission_id, created_at desc);
alter table public.deal_notes enable row level security;

-- Server-only settings (read with the service role; no policies, so the browser can't read them).
create table if not exists public.integration_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.integration_settings enable row level security;

-- Brevo tasks copied onto deals keep their Brevo id so the import can't double up.
alter table public.tasks add column if not exists brevo_task_id text;
create unique index if not exists tasks_brevo_task_id_key on public.tasks (brevo_task_id) where brevo_task_id is not null;
