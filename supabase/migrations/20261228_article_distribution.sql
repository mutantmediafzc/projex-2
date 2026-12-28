-- LinkedIn Article and press release versions of an SEO article, and where each was posted.
alter table public.website_blogs
  add column if not exists linkedin_post text,
  add column if not exists linkedin_url text,
  add column if not exists press_release jsonb,
  add column if not exists press_url text;
