-- Boards page: folders (like Milanote's home columns) that group boards, in an order the team sets.
create table if not exists public.danote_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Untitled',
  position integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.danote_folders enable row level security;
drop policy if exists "Staff manage board folders" on public.danote_folders;
create policy "Staff manage board folders" on public.danote_folders for all to authenticated using (true) with check (true);

alter table public.danote_boards add column if not exists folder_id uuid references public.danote_folders(id) on delete set null;
alter table public.danote_boards add column if not exists position integer not null default 0;
create index if not exists danote_boards_folder on public.danote_boards (folder_id, position);
