-- Editable calendar titles (shown next to the logo on the SEO & GEO, Social
-- Media, Email & WhatsApp, Performance Marketing and Web & App Development
-- pages). Null means "use the company name".
alter table public.social_projects add column if not exists calendar_name text;
alter table public.projects add column if not exists calendar_name text;
