-- People leave every project team when their account is deactivated (users.is_active set to false):
-- the role lists in projects.team and the service records' role columns (social_projects).
-- Their past work (tasks, posts, history) is not touched.

create or replace function public.remove_user_from_project_teams(target uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update projects p
     set team = (
       select jsonb_object_agg(
                key,
                case when jsonb_typeof(value) = 'array'
                     then coalesce((select jsonb_agg(e) from jsonb_array_elements(value) e where e #>> '{}' <> target::text), '[]'::jsonb)
                     else value end)
         from jsonb_each(p.team))
   where p.team is not null
     and jsonb_typeof(p.team) = 'object'
     and p.team::text like '%' || target::text || '%';

  update social_projects
     set account_manager_ids = array_remove(account_manager_ids, target),
         client_approver_ids = array_remove(client_approver_ids, target),
         content_approver_ids = array_remove(content_approver_ids, target),
         content_creator_ids = array_remove(content_creator_ids, target),
         creative_ids = array_remove(creative_ids, target),
         creative_team_lead_ids = array_remove(creative_team_lead_ids, target),
         email_whatsapp_specialist_ids = array_remove(email_whatsapp_specialist_ids, target),
         performance_marketer_ids = array_remove(performance_marketer_ids, target),
         production_traffic_coordinator_ids = array_remove(production_traffic_coordinator_ids, target),
         project_manager_ids = array_remove(project_manager_ids, target),
         social_media_specialist_ids = array_remove(social_media_specialist_ids, target),
         videographer_ids = array_remove(videographer_ids, target),
         website_blogs_specialist_ids = array_remove(website_blogs_specialist_ids, target)
   where target = any (coalesce(account_manager_ids, '{}') || coalesce(client_approver_ids, '{}') || coalesce(content_approver_ids, '{}')
                       || coalesce(content_creator_ids, '{}') || coalesce(creative_ids, '{}') || coalesce(creative_team_lead_ids, '{}')
                       || coalesce(email_whatsapp_specialist_ids, '{}') || coalesce(performance_marketer_ids, '{}')
                       || coalesce(production_traffic_coordinator_ids, '{}') || coalesce(project_manager_ids, '{}')
                       || coalesce(social_media_specialist_ids, '{}') || coalesce(videographer_ids, '{}') || coalesce(website_blogs_specialist_ids, '{}'));
end;
$$;

create or replace function public.users_leave_teams_when_deactivated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_active is false and coalesce(old.is_active, true) is true then
    perform public.remove_user_from_project_teams(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists users_leave_teams_when_deactivated on public.users;
create trigger users_leave_teams_when_deactivated
  after update of is_active on public.users
  for each row execute function public.users_leave_teams_when_deactivated();

-- People already deactivated leave their teams now.
select public.remove_user_from_project_teams(id) from public.users where is_active is false;
