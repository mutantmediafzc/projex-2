-- When a project is marked Completed, its calendars are marked completed too:
--   * the linked Social Media / SEO & GEO / Email & WhatsApp clients (social_calendar_id, seo_client_id, email_client_id)
--     unless another project that is still open uses the same client;
--   * the client's Creatives calendar once none of its Branding, Social Media or Performance Marketing projects is open.
-- Branding and Performance Marketing lists follow the project's own status, so they move to Completed by themselves.
-- Reopening a project (Completed -> New/Ongoing) makes those calendars active again.
create or replace function public.project_status_sync_calendars() returns trigger language plpgsql security definer set search_path = public as $$
declare
  link uuid;
  open_statuses text[] := array['New', 'Ongoing'];
begin
  if new.status is not distinct from old.status then return new; end if;

  if new.status = 'Completed' then
    foreach link in array array[new.social_calendar_id, new.seo_client_id, new.email_client_id] loop
      continue when link is null;
      if not exists (
        select 1 from projects other
        where other.id <> new.id and not other.is_archived and other.status = any(open_statuses)
          and link in (other.social_calendar_id, other.seo_client_id, other.email_client_id)
      ) then
        update social_projects set status = 'completed', updated_at = now() where id = link and status is distinct from 'completed';
      end if;
    end loop;

    if new.company_id is not null and not exists (
      select 1 from projects other
      where other.company_id = new.company_id and other.id <> new.id and not other.is_archived and other.status = any(open_statuses)
        and coalesce(other.project_types, array[other.project_type]) && array['brand_development', 'social_media_seo', 'performance_marketing']
    ) then
      insert into creative_clients (company_id, status, updated_at) values (new.company_id, 'completed', now())
      on conflict (company_id) do update set status = 'completed', updated_at = now() where creative_clients.status <> 'removed';
    end if;

  elsif old.status = 'Completed' and new.status = any(open_statuses) then
    update social_projects set status = 'active', updated_at = now()
      where id in (new.social_calendar_id, new.seo_client_id, new.email_client_id) and status = 'completed';
    if new.company_id is not null then
      update creative_clients set status = 'active', updated_at = now() where company_id = new.company_id and status = 'completed';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists projects_status_sync_calendars on public.projects;
create trigger projects_status_sync_calendars after update of status on public.projects
  for each row execute function public.project_status_sync_calendars();
