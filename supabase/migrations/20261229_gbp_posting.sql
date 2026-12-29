-- Google Business Profile posting from Cream (SEO & GEO).
-- The client's profile (location) chosen in SEO & GEO > Settings, and what Cream posted for each article.
alter table public.seo_report_settings add column if not exists gbp_location text;
alter table public.seo_report_settings add column if not exists gbp_location_title text;
alter table public.website_blogs add column if not exists gbp_posted_at timestamptz;
alter table public.website_blogs add column if not exists gbp_post_name text;
alter table public.website_blogs add column if not exists gbp_post_url text;
