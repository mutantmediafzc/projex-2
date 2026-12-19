-- Social Media and SEO & GEO clients come from Projects automatically:
--   project_type social_media_seo ("Social Media Marketing") -> a Social Media client (projects.social_calendar_id)
--   project_type seo_aeo ("SEO & GEO")                       -> an SEO & GEO client (projects.seo_client_id)
-- If the company already has a client for that service, the project links to it instead of creating a duplicate.

alter table public.projects add column if not exists seo_client_id uuid references public.social_projects(id) on delete set null;

create or replace function public.client_name_for_project(project_name text, company_name text)
returns text language sql immutable as $$
  -- The client name from Companies (companies.name, not the legal name).
  select coalesce(nullif(company_name, ''), project_name)
$$;

create or replace function public.link_project_client(p_project_id uuid, p_service text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  pr record;
  client_id uuid;
begin
  select p.id, p.name, p.company_id, p.status, c.name as company_name
    into pr from projects p left join companies c on c.id = p.company_id where p.id = p_project_id;
  if not found then return null; end if;

  -- Reuse the company's existing client for this service (active first, then most recent).
  select sp.id into client_id from social_projects sp
   where sp.service = p_service and pr.company_id is not null and sp.company_id = pr.company_id and coalesce(sp.status, 'active') <> 'archived'
   order by (sp.status = 'active') desc, sp.created_at desc
   limit 1;

  if client_id is null then
    insert into social_projects (company_id, name, status, platforms, service)
    values (pr.company_id, client_name_for_project(pr.name, pr.company_name),
            case when pr.status in ('Completed', 'Cancelled') then 'completed' else 'active' end, '[]'::jsonb, p_service)
    returning id into client_id;
  end if;

  if p_service = 'seo' then
    update projects set seo_client_id = client_id where id = p_project_id;
  else
    update projects set social_calendar_id = client_id where id = p_project_id;
  end if;
  return client_id;
end $$;

create or replace function public.projects_link_clients() returns trigger language plpgsql as $$
begin
  if coalesce(new.is_archived, false) then return new; end if;
  if new.project_type = 'social_media_seo' and new.social_calendar_id is null then
    perform link_project_client(new.id, 'social');
  end if;
  if new.project_type = 'seo_aeo' and new.seo_client_id is null then
    perform link_project_client(new.id, 'seo');
  end if;
  return new;
end $$;

drop trigger if exists projects_link_clients on public.projects;
create trigger projects_link_clients after insert or update of project_type, company_id, is_archived on public.projects
for each row execute function public.projects_link_clients();

-- Existing open SEO & GEO projects (New or Ongoing, not archived). Social Media projects are linked once
-- their types have been checked (some "Social Media Marketing & SEO" projects were SEO only or other work).
select link_project_client(id, 'seo') from public.projects
 where project_type = 'seo_aeo' and seo_client_id is null and coalesce(is_archived, false) = false and status in ('New', 'Ongoing');
