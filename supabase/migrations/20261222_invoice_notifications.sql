-- Invoice and quotation notifications.
-- source_quote_id: the quotation an invoice was created from (so its creator can be told).
-- created_notified_at: when the "created" notification went out, so it is sent once.
alter table public.invoices add column if not exists source_quote_id uuid references public.invoices(id) on delete set null;
alter table public.invoices add column if not exists created_notified_at timestamptz;

alter table public.tasks drop constraint if exists tasks_source_check;
alter table public.tasks add constraint tasks_source_check check (source = any (array[
  'operations', 'admin', 'social_workflow', 'leave', 'document_request', 'seo_workflow',
  'email_workflow', 'client_feedback', 'brand_briefing', 'document', 'creative', 'equipment', 'invoice'
]));
