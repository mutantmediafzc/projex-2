-- Performance Marketing reports list: each generated report can be renamed, as on SEO & GEO and Social Media.
alter table public.client_ad_reports add column if not exists title text;
