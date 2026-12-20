-- Teams move from each Social Media / SEO & GEO / Email client to the project (Production > Team Management).
-- projects.team: { role_key: [user ids] }. Saving a project's team copies it onto its linked clients
-- (social_calendar_id, seo_client_id, email_client_id) so workflow notifications and calendar access keep working.
-- SEO & GEO and Email have their own writer/creative keys on the project (seo_content_writer_ids, email_content_writer_ids,
-- email_creative_ids), which map to content_creator_ids / creative_ids on those clients.
alter table public.projects add column if not exists team jsonb not null default '{}'::jsonb;

-- Start each linked project with the team its clients already have.
update public.projects p set team = t.team
from (
  select p2.id, jsonb_build_object(
    'project_manager_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(s.project_manager_ids, '{}'::uuid[]) || coalesce(e.project_manager_ids, '{}'::uuid[]) || coalesce(m.project_manager_ids, '{}'::uuid[])) x where x is not null),
    'account_manager_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(s.account_manager_ids, '{}'::uuid[]) || coalesce(e.account_manager_ids, '{}'::uuid[]) || coalesce(m.account_manager_ids, '{}'::uuid[])) x where x is not null),
    'content_approver_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(s.content_approver_ids, '{}'::uuid[]) || coalesce(e.content_approver_ids, '{}'::uuid[]) || coalesce(m.content_approver_ids, '{}'::uuid[])) x where x is not null),
    'creative_team_lead_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(s.creative_team_lead_ids, '{}'::uuid[])) x where x is not null),
    'creative_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(s.creative_ids, '{}'::uuid[])) x where x is not null),
    'content_creator_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(s.content_creator_ids, '{}'::uuid[])) x where x is not null),
    'production_traffic_coordinator_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(s.production_traffic_coordinator_ids, '{}'::uuid[])) x where x is not null),
    'videographer_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(s.videographer_ids, '{}'::uuid[])) x where x is not null),
    'social_media_specialist_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(s.social_media_specialist_ids, '{}'::uuid[])) x where x is not null),
    'performance_marketer_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(s.performance_marketer_ids, '{}'::uuid[])) x where x is not null),
    'website_blogs_specialist_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(e.website_blogs_specialist_ids, '{}'::uuid[])) x where x is not null),
    'seo_content_writer_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(e.content_creator_ids, '{}'::uuid[])) x where x is not null),
    'email_whatsapp_specialist_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(m.email_whatsapp_specialist_ids, '{}'::uuid[])) x where x is not null),
    'email_content_writer_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(m.content_creator_ids, '{}'::uuid[])) x where x is not null),
    'email_creative_ids', (select coalesce(to_jsonb(array_agg(distinct x)), '[]'::jsonb) from unnest(coalesce(m.creative_ids, '{}'::uuid[])) x where x is not null)
  ) as team
  from public.projects p2
  left join public.social_projects s on s.id = p2.social_calendar_id
  left join public.social_projects e on e.id = p2.seo_client_id
  left join public.social_projects m on m.id = p2.email_client_id
  where p2.social_calendar_id is not null or p2.seo_client_id is not null or p2.email_client_id is not null
) t
where t.id = p.id and p.team = '{}'::jsonb;
