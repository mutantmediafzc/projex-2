-- Directory fields for Cream users: username (generated from the name), mobile and LinkedIn.
alter table public.users add column if not exists username text;
alter table public.users add column if not exists mobile text;
alter table public.users add column if not exists linkedin_url text;

-- Usernames are first name + last name in lower case with no spaces or symbols (Jeano Pangan -> jeanopangan).
-- Duplicates get a number on the end.
with base as (
  select id,
         coalesce(nullif(lower(regexp_replace(coalesce(full_name, ''), '[^A-Za-z0-9]', '', 'g')), ''), split_part(email, '@', 1)) as handle,
         created_at
  from public.users
  where username is null
), numbered as (
  select id, handle, row_number() over (partition by handle order by created_at, id) as n from base
)
update public.users u
set username = case when numbered.n = 1 then numbered.handle else numbered.handle || numbered.n end
from numbered
where u.id = numbered.id;

create unique index if not exists users_username_key on public.users (lower(username));
