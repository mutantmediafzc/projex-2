-- Job title shown in the Directory and on Profile. Separate from `designation`,
-- which is the department dropdown in User Management and the Scorecards filter.
alter table public.users add column if not exists job_title text;
