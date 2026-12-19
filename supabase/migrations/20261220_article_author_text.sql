-- Author on SEO & GEO articles is typed in (a client's own author name, not only Cream users).
alter table public.website_blogs add column if not exists author text;
