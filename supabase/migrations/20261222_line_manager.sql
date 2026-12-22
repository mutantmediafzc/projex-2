-- Each team member can have a line manager, who approves their leave first.
alter table public.users
  add column if not exists line_manager_id uuid references public.users(id) on delete set null;

alter table public.users
  drop constraint if exists users_line_manager_not_self;
alter table public.users
  add constraint users_line_manager_not_self check (line_manager_id is null or line_manager_id <> id);

create index if not exists users_line_manager_id_idx on public.users(line_manager_id);
