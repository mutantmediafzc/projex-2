-- Company page rebuilt like Brevo's company record: notes, tasks and an AI summary per company.

-- 1. Notes on a company (pinned notes show first on the company page).
create table if not exists public.company_notes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  body text not null,
  is_pinned boolean not null default false,
  author_user_id uuid,
  author_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists company_notes_company_idx on public.company_notes (company_id, created_at desc);

alter table public.company_notes enable row level security;
drop policy if exists "Users can view company notes" on public.company_notes;
create policy "Users can view company notes" on public.company_notes for select to authenticated using (true);
drop policy if exists "Users can create company notes" on public.company_notes;
create policy "Users can create company notes" on public.company_notes for insert to authenticated with check (true);
drop policy if exists "Users can update company notes" on public.company_notes;
create policy "Users can update company notes" on public.company_notes for update to authenticated using (true);
drop policy if exists "Users can delete company notes" on public.company_notes;
create policy "Users can delete company notes" on public.company_notes for delete to authenticated using (true);

-- The old single notes box on each company becomes its first pinned note (once).
insert into public.company_notes (company_id, body, is_pinned, author_name, created_at)
select c.id, trim(c.notes), true, coalesce(c.created_by, 'Imported'), coalesce(c.created_at, now())
from public.companies c
where coalesce(trim(c.notes), '') <> ''
  and not exists (select 1 from public.company_notes n where n.company_id = c.id);

-- 2. Tasks can belong to a company directly (project_id stays optional).
alter table public.tasks add column if not exists company_id uuid references public.companies(id) on delete set null;
create index if not exists tasks_company_idx on public.tasks (company_id);

-- 3. AI company summary, kept until someone regenerates it.
alter table public.companies add column if not exists ai_summary jsonb;
alter table public.companies add column if not exists ai_summary_at timestamptz;
