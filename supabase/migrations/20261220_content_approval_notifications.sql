-- Notification types: internal content approvals, client replies on shared calendars, brand briefing submissions.

-- 1. Content Approval role on every client team (Social Media, SEO & GEO, Email & WhatsApp).
alter table public.social_projects add column if not exists content_approver_ids uuid[];

-- Carlo approves Social Media content; Jeano approves SEO & GEO and Email & WhatsApp (only where nobody is set yet).
update public.social_projects
set content_approver_ids = array['8c8f10f9-2703-43dc-962a-88ab52731dbb'::uuid]
where service = 'social' and coalesce(cardinality(content_approver_ids), 0) = 0;

update public.social_projects
set content_approver_ids = array['3ef3f06c-bae7-44e9-8637-feefae8a581c'::uuid]
where service in ('seo', 'email') and coalesce(cardinality(content_approver_ids), 0) = 0;

-- 2. A notification can point at the page it is about, and carry an image (Live social posts already send one).
alter table public.tasks add column if not exists link text;
alter table public.tasks add column if not exists image_url text;

-- 3. New notification sources.
alter table public.tasks drop constraint if exists tasks_source_check;
alter table public.tasks add constraint tasks_source_check check (
  source = any (array['operations', 'admin', 'social_workflow', 'leave', 'document_request', 'seo_workflow', 'email_workflow', 'client_feedback', 'brand_briefing'])
);
