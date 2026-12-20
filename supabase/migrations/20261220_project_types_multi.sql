-- A project can cover several services. project_types holds all of them; project_type stays as the
-- first one so older screens and filters keep working.

alter table public.projects add column if not exists project_types text[] not null default '{}';

update public.projects set project_types = array[project_type]
where project_type is not null and project_types = '{}';

alter table public.projects drop constraint if exists projects_project_types_check;
alter table public.projects add constraint projects_project_types_check check (project_types <@ array[
  'social_media_seo', 'performance_marketing', 'seo_aeo', 'email_whatsapp', 'app_design', 'brand_development',
  'content_creation', 'digital_marketing', 'event_services', 'studio_rental', 'technical_assistance', 'web_design']);

create index if not exists projects_project_types_idx on public.projects using gin (project_types);

-- Keep project_type and project_types in step, whichever one a screen writes.
create or replace function public.projects_sync_types() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(array_length(new.project_types, 1), 0) = 0 and new.project_type is not null then
      new.project_types := array[new.project_type];
    end if;
  elsif new.project_types is distinct from old.project_types then
    null; -- project_types was edited: project_type follows below
  elsif new.project_type is distinct from old.project_type then
    -- an older screen changed the single type: swap it in the list
    new.project_types := array_remove(new.project_types, old.project_type);
    if new.project_type is not null and not (new.project_type = any(new.project_types)) then
      new.project_types := array[new.project_type] || new.project_types;
    end if;
  end if;
  new.project_type := new.project_types[1];
  return new;
end $$;

drop trigger if exists projects_sync_types on public.projects;
create trigger projects_sync_types before insert or update of project_type, project_types on public.projects
for each row execute function public.projects_sync_types();

-- Link every service the project covers to its client list.
create or replace function public.projects_link_clients() returns trigger language plpgsql as $$
begin
  if coalesce(new.is_archived, false) then return new; end if;
  if 'social_media_seo' = any(new.project_types) and new.social_calendar_id is null then
    perform link_project_client(new.id, 'social');
  end if;
  if 'seo_aeo' = any(new.project_types) and new.seo_client_id is null then
    perform link_project_client(new.id, 'seo');
  end if;
  if 'email_whatsapp' = any(new.project_types) and new.email_client_id is null then
    perform link_project_client(new.id, 'email');
  end if;
  return new;
end $$;

drop trigger if exists projects_link_clients on public.projects;
create trigger projects_link_clients after insert or update of project_type, project_types, company_id, is_archived on public.projects
for each row execute function public.projects_link_clients();
