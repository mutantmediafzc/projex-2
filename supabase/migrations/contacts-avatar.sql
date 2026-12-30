-- Profile pictures for a company's people, set from the client portal (100x100 WebP in project-files/contact-avatars).
alter table public.contacts add column if not exists avatar_url text;
