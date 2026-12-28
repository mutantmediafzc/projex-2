-- Articles & PR: the author's job title, and a media contact (phone and email) for press releases.
alter table public.website_blogs add column if not exists author_title text;
alter table public.website_blogs add column if not exists contact_phone text;
alter table public.website_blogs add column if not exists contact_email text;

-- Code articles are written as Maryam Alrajei, Marketing Manager.
update public.website_blogs set author_title = 'Marketing Manager'
where author = 'Maryam Alrajei' and author_title is null;
