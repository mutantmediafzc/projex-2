-- Cream → Brevo sync: a mandatory Country on people, plus the Brevo ids and last sync result on companies and people.
alter table public.contacts
  add column if not exists country text,
  add column if not exists brevo_contact_id bigint,
  add column if not exists brevo_company_id text,
  add column if not exists brevo_list_id integer,
  add column if not exists brevo_synced_at timestamptz,
  add column if not exists brevo_sync_error text;

alter table public.companies
  add column if not exists brevo_company_id text,
  add column if not exists brevo_synced_at timestamptz,
  add column if not exists brevo_sync_error text;

-- Company calls to Brevo have no email or list, so the log must allow them empty.
alter table public.brevo_api_logs
  alter column email drop not null,
  alter column list_id drop not null;
