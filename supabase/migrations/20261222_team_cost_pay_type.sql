-- Revenue Tracker team costs: each staff line is a Salary or a Commission (stored in revenue_lines.service).
alter table public.revenue_lines drop constraint if exists revenue_lines_service_check;
alter table public.revenue_lines add constraint revenue_lines_service_check check (
  service is null or service in ('social_media', 'content', 'branding', 'email_whatsapp', 'seo_geo', 'performance', 'web_app', 'amc', 'office', 'salary', 'commission')
);
