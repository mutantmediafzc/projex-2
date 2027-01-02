-- Article languages per SEO & GEO client (Settings): the article editor shows one tab per language.
-- Clients keep English + Arabic unless set otherwise.
alter table public.seo_report_settings
  add column if not exists primary_language text not null default 'en',
  add column if not exists secondary_languages text[] not null default '{ar}';

-- Title, content and FAQs in languages other than English and Arabic, keyed by language code.
alter table public.website_blogs
  add column if not exists translations jsonb;
