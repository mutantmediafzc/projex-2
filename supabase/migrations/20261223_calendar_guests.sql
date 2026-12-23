-- Google-style event details: guests with their replies, the organiser and the event's Google link.
alter table public.appointments
  add column if not exists google_attendees jsonb not null default '[]'::jsonb,
  add column if not exists google_organizer_email text,
  add column if not exists google_html_link text;
