-- Client portal people settings:
--   avatar_url    profile picture (100x100 WebP in project-files/contact-avatars)
--   portal_roles  ticks the client sets on each person: 'main' (main contact, all notifications),
--                 'finance' (named on invoices, finance notifications only), 'staff' (all notifications)
alter table public.contacts add column if not exists avatar_url text;
alter table public.contacts add column if not exists portal_roles text[] not null default '{}';
