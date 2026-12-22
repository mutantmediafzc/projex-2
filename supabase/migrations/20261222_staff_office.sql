-- Where each person works (User Management > Edit team member > Office): Dubai Office or Remote.
alter table public.users add column if not exists office text not null default 'dubai';
alter table public.users drop constraint if exists users_office_check;
alter table public.users add constraint users_office_check check (office in ('dubai', 'remote'));

-- Revenue Tracker team costs are per staff member.
alter table public.revenue_lines add column if not exists user_id uuid references public.users(id) on delete set null;
