-- Email & WhatsApp works like Social Media and SEO & GEO:
--   clients are social_projects rows with service = 'email', linked from projects.email_client_id
--   campaigns live in email_campaigns with the five-stage workflow and English/Arabic content.

alter table public.social_projects drop constraint if exists social_projects_service_check;
alter table public.social_projects add constraint social_projects_service_check check (service in ('social', 'seo', 'email'));

alter table public.projects add column if not exists email_client_id uuid references public.social_projects(id) on delete set null;

-- New project type for Email & WhatsApp Marketing.
alter table public.projects drop constraint if exists projects_project_type_check;
alter table public.projects add constraint projects_project_type_check check (project_type in (
  'social_media_seo', 'performance_marketing', 'seo_aeo', 'email_whatsapp', 'app_design', 'brand_development',
  'content_creation', 'digital_marketing', 'event_services', 'studio_rental', 'technical_assistance', 'web_design'));

-- Campaign card fields
alter table public.email_campaigns add column if not exists title_ar text;
alter table public.email_campaigns add column if not exists content_ar text;
alter table public.email_campaigns add column if not exists moved_from_project_id uuid;

alter table public.email_campaigns drop constraint if exists email_campaigns_status_check;
do $$
declare c record;
begin
  for c in
    select con.conname from pg_constraint con join pg_class t on t.oid = con.conrelid
    where t.relname = 'email_campaigns' and con.contype = 'c' and pg_get_constraintdef(con.oid) like '%status%'
  loop
    execute format('alter table public.email_campaigns drop constraint %I', c.conname);
  end loop;
end $$;
update public.email_campaigns set status = case status
  when 'not_due' then 'draft' when 'in_progress' then 'draft' when 'published' then 'live' else status end
where status in ('not_due', 'in_progress', 'published');
alter table public.email_campaigns add constraint email_campaigns_status_check
  check (status in ('draft', 'content_approval', 'client_approval', 'scheduled', 'live'));

-- Email & WhatsApp KPI goals (alongside email_campaigns, whatsapp_campaigns, ewm_ctr_kpi, ewm_ctr_goal).
alter table public.social_kpis add column if not exists ewm_open_rate_goal numeric;
alter table public.social_kpis add column if not exists ewm_leads_goal integer;
alter table public.social_kpis add column if not exists ewm_list_size_goal integer;

-- Client approvals on shared campaign calendars.
alter table public.social_content_feedback add column if not exists campaign_id uuid references public.email_campaigns(id) on delete cascade;

-- Projects of type email_whatsapp link to (or create) the company's Email & WhatsApp client.
create or replace function public.link_project_client(p_project_id uuid, p_service text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  pr record;
  client_id uuid;
begin
  select p.id, p.name, p.company_id, p.status, c.name as company_name
    into pr from projects p left join companies c on c.id = p.company_id where p.id = p_project_id;
  if not found then return null; end if;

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
  elsif p_service = 'email' then
    update projects set email_client_id = client_id where id = p_project_id;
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
  if new.project_type = 'email_whatsapp' and new.email_client_id is null then
    perform link_project_client(new.id, 'email');
  end if;
  return new;
end $$;

-- Give every social client that already has campaigns its own Email & WhatsApp client and move the campaigns there.
-- moved_from_project_id keeps the original link so this can be undone.
with sources as (
  select distinct sp.* from public.social_projects sp
  join public.email_campaigns e on e.project_id = sp.id
  where sp.service = 'social'
), created as (
  insert into public.social_projects (company_id, name, description, brand_color, logo_url, status, platforms, service,
    project_manager_ids, account_manager_ids, email_whatsapp_specialist_ids)
  select company_id, name, null, brand_color, logo_url, status, '[]'::jsonb, 'email',
    project_manager_ids, account_manager_ids, email_whatsapp_specialist_ids
  from sources
  returning id, name, company_id
)
update public.email_campaigns e
set moved_from_project_id = e.project_id, project_id = c.id
from sources s join created c on c.name = s.name and c.company_id is not distinct from s.company_id
where e.project_id = s.id;
