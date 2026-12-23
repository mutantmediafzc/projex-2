-- One-off: copy Brevo "Mutant Leads" deals (staged in brevo_deals_import_20261223) into Cream deals.
-- Pairs each Brevo deal with an existing Cream Mutant Leads deal of the same email (oldest with oldest);
-- unpaired Brevo deals become new Cream deals. Brevo's stage, amount, owner, lost reason, notes and tasks win.
-- Run after 20261223_mutant_leads_stages_notes.sql, in one go (choose "Run without RLS": the zz_imp_ tables are dropped at the end).

create table if not exists public.brevo_import_backup_20261223 (id uuid primary key, data jsonb not null, backed_up_at timestamptz not null default now());
alter table public.brevo_import_backup_20261223 enable row level security;

create table zz_imp_stage_map (brevo text primary key, cream text not null);
insert into zz_imp_stage_map values
  ('Discovery', 'discovery'), ('For Audit', 'for_audit'), ('Qualified', 'qualified'),
  ('Call Booked / Meeting Set', 'call_booked'), ('Commercial Proposal', 'commercial_proposal'),
  ('Proposal Sent', 'proposal_sent'), ('Sign Off', 'sign_off'), ('For Invoicing', 'for_invoicing'),
  ('RECONNECT', 'reconnect'), ('Reconnect', 'reconnect'), ('Won', 'won'), ('Lost', 'lost');

create table zz_imp_b as
select
  i.bid,
  i.data,
  lower(nullif(i.data->'contact'->>'email', '')) as email,
  (i.data->>'created_at')::timestamptz as created_at,
  coalesce(m.cream, 'discovery') as stage,
  (select u.id from public.users u
    where lower(u.email) = lower(i.data->'owner'->>'email')
       or lower(split_part(u.email, '@', 1)) = lower(split_part(i.data->'owner'->>'email', '@', 1))
    order by (lower(u.email) = lower(i.data->'owner'->>'email')) desc limit 1) as owner_id
from public.brevo_deals_import_20261223 i
left join zz_imp_stage_map m on m.brevo = i.data->>'stage';

-- Pair Brevo deals with existing Cream deals by email, in date order.
create table zz_imp_pairs as
with bb as (
  select bid, email, row_number() over (partition by email order by created_at, bid) rn from zz_imp_b b where email is not null
), cc as (
  select id, lower(email) email, row_number() over (partition by lower(email) order by created_at, id) rn
  from public.campaign_form_submissions
  where coalesce(pipeline, 'Mutant Leads') = 'Mutant Leads' and email <> '' and brevo_deal_id is null
)
select bb.bid, cc.id as cream_id from bb join cc on cc.email = bb.email and cc.rn = bb.rn;

insert into public.brevo_import_backup_20261223 (id, data)
  select s.id, to_jsonb(s) from public.campaign_form_submissions s join zz_imp_pairs p on p.cream_id = s.id;

-- Cream contacts that already exist for these emails.
create table zz_imp_contact_match as
select distinct on (b.bid) b.bid, ct.id contact_id, ct.company_id
from zz_imp_b b join public.contacts ct on lower(ct.email) = b.email
order by b.bid, ct.created_at;

-- New contacts (and their companies) only for deals that are not Lost and have a company name.
create table zz_imp_new_people as
select b.bid, b.email,
  coalesce(nullif(b.data->'company'->>'name', ''), nullif(b.data->'contact'->>'company', '')) as company_name,
  nullif(b.data->'company'->>'domain', '') as domain,
  nullif(b.data->'contact'->>'website', '') as website
from zz_imp_b b
where b.stage <> 'lost' and b.email is not null
  and not exists (select 1 from zz_imp_contact_match cm where cm.bid = b.bid)
  and coalesce(nullif(b.data->'company'->>'name', ''), nullif(b.data->'contact'->>'company', '')) is not null;

insert into public.companies (name, website)
select distinct on (lower(np.company_name)) np.company_name, coalesce(np.website, np.domain)
from zz_imp_new_people np
where not exists (select 1 from public.companies co where lower(co.name) = lower(np.company_name))
order by lower(np.company_name);

insert into public.contacts (company_id, first_name, last_name, email, mobile, job_title, country)
select distinct on (np.email)
  (select co.id from public.companies co where lower(co.name) = lower(np.company_name) order by co.created_at limit 1),
  coalesce(nullif(b.data->'contact'->>'first', ''), split_part(np.email, '@', 1)),
  coalesce(b.data->'contact'->>'last', ''),
  np.email,
  nullif(b.data->'contact'->>'mobile', ''),
  nullif(b.data->'contact'->>'job', ''),
  nullif(b.data->'contact'->>'country', '')
from zz_imp_new_people np join zz_imp_b b on b.bid = np.bid
where not exists (select 1 from public.contacts ct where lower(ct.email) = np.email)
order by np.email;

insert into zz_imp_contact_match
select distinct on (b.bid) b.bid, ct.id, ct.company_id
from zz_imp_b b join public.contacts ct on lower(ct.email) = b.email
where not exists (select 1 from zz_imp_contact_match cm where cm.bid = b.bid)
order by b.bid, ct.created_at;

-- Metadata Brevo held for Meta (click ids, browser, UTMs) plus the Brevo ids.
create table zz_imp_b_meta as
select b.bid, coalesce(b.data->'meta', '{}'::jsonb) || jsonb_build_object(
  'brevo_deal_id', b.bid,
  'brevo_contact_id', b.data->'contact'->'bid',
  'imported_from_brevo', true) as meta
from zz_imp_b b;

-- 1) Update paired Cream deals.
update public.campaign_form_submissions s set
  lead_status = b.stage,
  lead_status_updated_at = coalesce((b.data->>'stage_at')::timestamptz, s.lead_status_updated_at),
  lead_name = coalesce(nullif(b.data->>'name', ''), s.lead_name),
  amount = coalesce((b.data->>'amount')::numeric, 0),
  close_date = coalesce(nullif(b.data->>'close', '')::date, s.close_date),
  assigned_user_id = coalesce(b.owner_id, s.assigned_user_id),
  assigned_at = coalesce(s.assigned_at, case when b.owner_id is not null then now() end),
  lost_reason = case when b.stage = 'lost' then nullif(b.data->>'lost', '') end,
  brevo_deal_id = b.bid,
  contact_id = coalesce(s.contact_id, cm.contact_id),
  company_id = coalesce(s.company_id, cm.company_id),
  metadata = s.metadata || bm.meta
from zz_imp_pairs p
join zz_imp_b b on b.bid = p.bid
join zz_imp_b_meta bm on bm.bid = b.bid
left join zz_imp_contact_match cm on cm.bid = b.bid
where s.id = p.cream_id;

-- 2) New Cream deals for unpaired Brevo deals.
insert into public.campaign_form_submissions (
  form_slug, source_url, website, email, authenticated_user_id, authenticated_user_email, questionnaire, metadata,
  created_at, lead_status, lead_status_updated_at, assigned_user_id, assigned_at,
  lead_name, contact_id, company_id, pipeline, amount, close_date, lost_reason, brevo_deal_id
)
select
  'brevo',
  'brevo://deal/' || b.bid,
  coalesce(b.data->'contact'->>'website', ''),
  coalesce(b.email, ''),
  (select id from auth.users where lower(email) = 'jeano@mutant.ae' limit 1),
  'Brevo import',
  (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(jsonb_build_array(
    case when coalesce(b.data->'contact'->>'first', '') <> '' then jsonb_build_object('id', 'firstName', 'question', 'First name', 'answer', b.data->'contact'->>'first') end,
    case when coalesce(b.data->'contact'->>'last', '') <> '' then jsonb_build_object('id', 'lastName', 'question', 'Last name', 'answer', b.data->'contact'->>'last') end,
    case when coalesce(b.data->'contact'->>'mobile', '') <> '' then jsonb_build_object('id', 'mobile', 'question', 'Mobile number', 'answer', b.data->'contact'->>'mobile') end
  )) x where x <> 'null'::jsonb),
  bm.meta,
  b.created_at,
  b.stage,
  coalesce((b.data->>'stage_at')::timestamptz, b.created_at),
  b.owner_id,
  case when b.owner_id is not null then b.created_at end,
  nullif(b.data->>'name', ''),
  cm.contact_id,
  cm.company_id,
  'Mutant Leads',
  coalesce((b.data->>'amount')::numeric, 0),
  nullif(b.data->>'close', '')::date,
  case when b.stage = 'lost' then nullif(b.data->>'lost', '') end,
  b.bid
from zz_imp_b b
join zz_imp_b_meta bm on bm.bid = b.bid
left join zz_imp_contact_match cm on cm.bid = b.bid
where not exists (select 1 from zz_imp_pairs p where p.bid = b.bid)
  and not exists (select 1 from public.campaign_form_submissions s where s.brevo_deal_id = b.bid);

-- 3) Stage history: one entry for the stage carried over from Brevo.
insert into public.campaign_lead_status_history (submission_id, from_status, to_status, changed_by_email, changed_at, event_type)
select s.id, null, s.lead_status, 'Brevo import', coalesce(s.lead_status_updated_at, now()), 'status_changed'
from public.campaign_form_submissions s join zz_imp_b b on b.bid = s.brevo_deal_id;

-- 4) Notes.
insert into public.deal_notes (submission_id, body, author_id, author_name, created_at, brevo_note_id)
select s.id, n->>'text', u.id, coalesce(u.full_name, n->>'author', 'Brevo'), coalesce((n->>'at')::timestamptz, now()), n->>'bid'
from zz_imp_b b
join public.campaign_form_submissions s on s.brevo_deal_id = b.bid
cross join lateral jsonb_array_elements(b.data->'notes') n
left join public.users u on lower(split_part(u.email, '@', 1)) = lower(split_part(n->>'author', '@', 1)) and n->>'author' is not null
where coalesce(n->>'text', '') <> ''
on conflict (brevo_note_id) do nothing;

-- 5) Tasks (Brevo activities) on the deal.
insert into public.tasks (name, content, status, priority, type, activity_date, created_by_name, assigned_user_id, assigned_user_name, lead_submission_id, source, brevo_task_id)
select
  coalesce(nullif(t->>'name', ''), t->>'type', 'Task'),
  nullif(t->>'notes', ''),
  (case when (t->>'done')::boolean then 'completed' else 'in_progress' end)::task_status,
  'medium'::task_priority,
  (case t->>'type' when 'Call' then 'call' when 'Email' then 'email' when 'Meeting' then 'online_meeting'
     when 'Lunch' then 'lunch' when 'Deadline' then 'deadline' else 'todo' end)::task_type,
  (t->>'date')::timestamptz,
  'Brevo import',
  u.id,
  u.full_name,
  s.id,
  'operations',
  t->>'bid'
from zz_imp_b b
join public.campaign_form_submissions s on s.brevo_deal_id = b.bid
cross join lateral jsonb_array_elements(b.data->'tasks') t
left join public.users u on lower(split_part(u.email, '@', 1)) = lower(split_part(t->>'assignee', '@', 1)) and t->>'assignee' is not null
on conflict (brevo_task_id) where brevo_task_id is not null do nothing;

drop table if exists zz_imp_stage_map, zz_imp_b, zz_imp_pairs, zz_imp_contact_match, zz_imp_new_people, zz_imp_b_meta;
