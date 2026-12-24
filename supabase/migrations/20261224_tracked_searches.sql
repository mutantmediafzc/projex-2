-- The client's tracked searches (about 40, English and Arabic), each mapped to the page that should rank: [{ "q": "...", "page": "https://..." }]
alter table public.seo_report_settings add column if not exists tracked_searches jsonb not null default '[]'::jsonb;
