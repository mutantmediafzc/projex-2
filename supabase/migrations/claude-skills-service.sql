-- Which service a Claude skill belongs to (Social Media, SEO & GEO, ...), chosen in Claude > Skills.
-- Empty means Cream works it out from the skill's command and name.
alter table public.claude_skills add column if not exists service text;
