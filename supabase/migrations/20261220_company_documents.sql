-- Company documents (Scope of Work, Memorandum of Agreement, Project Completion Agreement) with e-signatures.

-- A saved signature per Mutant Media user (PNG data URL), drawn or uploaded once and reused.
alter table public.users add column if not exists signature text;

create table if not exists public.company_documents (
  id uuid primary key default gen_random_uuid(),
  doc_no bigserial,
  company_id uuid not null references public.companies(id) on delete cascade,
  project_id uuid references public.projects(id) on delete set null,
  doc_type text not null check (doc_type in ('sow', 'moa', 'completion')),
  content text not null,
  status text not null default 'new' check (status in ('new', 'signed')),
  token text not null unique default encode(gen_random_bytes(18), 'hex'),
  client_contact_id uuid references public.contacts(id) on delete set null,
  client_signatory_name text not null,
  client_signatory_title text,
  client_signatory_email text,
  mutant_signatory_id uuid,
  mutant_signatory_name text not null,
  mutant_signatory_title text,
  mutant_signature text not null,
  requested_by_id uuid,
  requested_by_name text,
  client_signature text,
  client_signed_at timestamptz,
  client_signed_ip text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists company_documents_company_idx on public.company_documents (company_id, created_at desc);

-- Signed-in staff work with documents in Cream; clients only reach a document through the server by its token.
alter table public.company_documents enable row level security;
drop policy if exists "Staff can view documents" on public.company_documents;
create policy "Staff can view documents" on public.company_documents for select to authenticated using (true);
drop policy if exists "Staff can update documents" on public.company_documents;
create policy "Staff can update documents" on public.company_documents for update to authenticated using (true);
drop policy if exists "Staff can delete documents" on public.company_documents;
create policy "Staff can delete documents" on public.company_documents for delete to authenticated using (true);

-- Notifications when a client signs.
alter table public.tasks drop constraint if exists tasks_source_check;
alter table public.tasks add constraint tasks_source_check check (
  source = any (array['operations', 'admin', 'social_workflow', 'leave', 'document_request', 'seo_workflow', 'email_workflow', 'client_feedback', 'brand_briefing', 'document'])
);

-- Contract period (SOW, MOA) and the document date (Project Completion Agreement).
alter table public.company_documents add column if not exists contract_start date;
alter table public.company_documents add column if not exists contract_end date;
alter table public.company_documents add column if not exists document_date date;

-- A document can cover several projects (names saved with it for the PDF and the client page).
alter table public.company_documents add column if not exists project_ids uuid[] not null default '{}';
alter table public.company_documents add column if not exists project_names text[] not null default '{}';
