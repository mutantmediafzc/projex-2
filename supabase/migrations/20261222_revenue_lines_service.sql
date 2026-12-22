-- Revenue Tracker: what each cost is for (a service, or general office cost).
alter table public.revenue_lines add column if not exists service text;
alter table public.revenue_lines drop constraint if exists revenue_lines_service_check;
alter table public.revenue_lines add constraint revenue_lines_service_check check (
  service is null or service in ('social_media', 'content', 'branding', 'email_whatsapp', 'seo_geo', 'performance', 'web_app', 'amc', 'office')
);
