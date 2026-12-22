-- From January 2027 Mutant works as one team: cost lines no longer need a team (older months keep theirs).
alter table public.revenue_lines alter column team drop not null;
alter table public.revenue_lines drop constraint if exists revenue_lines_team_check;
alter table public.revenue_lines add constraint revenue_lines_team_check check (team is null or team in ('integrated', 'growth', 'digital'));
