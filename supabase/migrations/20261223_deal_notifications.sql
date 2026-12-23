-- Deal notifications (Settings > Notification settings > Deals) are tasks with source 'deal'.
alter table public.tasks drop constraint if exists tasks_source_check;
alter table public.tasks add constraint tasks_source_check check (source = any (array[
  'operations', 'admin', 'social_workflow', 'leave', 'document_request', 'seo_workflow', 'email_workflow',
  'client_feedback', 'brand_briefing', 'document', 'creative', 'equipment', 'invoice', 'expense', 'deal'
]));

-- SEO & GEO > Articles & PR: monthly targets per client, e.g. {"on_page": 4, "linkedin": 4, "gmb": 4, "pr": 1}.
alter table public.social_projects add column if not exists article_targets jsonb not null default '{}'::jsonb;
