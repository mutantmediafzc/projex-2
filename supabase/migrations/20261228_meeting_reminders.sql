-- 30-minute meeting reminders (src/lib/meetingReminders.ts): each meeting is reminded once.
alter table public.appointments add column if not exists reminder_sent_at timestamptz;

alter table public.tasks drop constraint if exists tasks_source_check;
alter table public.tasks add constraint tasks_source_check check (source = any (array[
  'operations','admin','social_workflow','leave','document_request','seo_workflow','email_workflow',
  'client_feedback','brand_briefing','document','creative','equipment','invoice','expense','deal','meeting'
]));
