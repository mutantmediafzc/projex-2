-- Content Approval and Client Approval alerts for SEO & GEO articles and Email & WhatsApp campaigns,
-- raised by the database whenever an item reaches those statuses: from the article window, a bulk
-- import or a direct insert alike. Replaces the browser's call to /api/content/notify.
-- The person who made the change is not alerted (auth.uid()); writes without a signed-in user
-- (imports, server jobs) alert every approver.
create or replace function public.notify_content_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  client record;
  actor uuid := auth.uid();
  actor_name text;
  noun text := case when tg_table_name = 'website_blogs' then 'article' else 'campaign' end;
  service_label text := case when tg_table_name = 'website_blogs' then 'SEO & GEO' else 'Email & WhatsApp' end;
  service_path text := case when tg_table_name = 'website_blogs' then '/seo' else '/email-whatsapp' end;
  recipients uuid[];
  heading text;
  body text;
begin
  if new.status not in ('content_approval', 'client_approval') then return new; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return new; end if;
  if new.project_id is null then return new; end if;
  -- Client Approval is for SEO & GEO articles only.
  if new.status = 'client_approval' and tg_table_name <> 'website_blogs' then return new; end if;

  select sp.id, sp.content_approver_ids, sp.client_approver_ids, coalesce(c.name, sp.name) as client_name
    into client
    from social_projects sp left join companies c on c.id = sp.company_id
    where sp.id = new.project_id;
  if not found then return new; end if;

  recipients := case when new.status = 'client_approval' then client.client_approver_ids else client.content_approver_ids end;
  if recipients is null or cardinality(recipients) = 0 then return new; end if;
  if actor is not null then
    recipients := array_remove(recipients, actor);
    select full_name into actor_name from users where id = actor;
  end if;
  if cardinality(recipients) = 0 then return new; end if;

  if new.status = 'client_approval' then
    heading := service_label || ': Client Approval';
    body := coalesce(actor_name, 'Cream') || ' sent the ' || noun || ' "' || coalesce(nullif(new.title, ''), 'Untitled') || '" for ' || client.client_name
      || ' to Client Approval. You can approve it on the client''s behalf.';
  else
    heading := service_label || ': Content Approval';
    body := case when actor_name is null
      then 'The ' || noun || ' "' || coalesce(nullif(new.title, ''), 'Untitled') || '" for ' || client.client_name || ' is waiting for Content Approval.'
      else actor_name || ' sent the ' || noun || ' "' || coalesce(nullif(new.title, ''), 'Untitled') || '" for ' || client.client_name || ' to Content Approval.' end;
  end if;

  insert into tasks (assigned_user_id, assigned_user_name, name, content, status, priority, type, source, created_by_name, activity_date, link)
  select u.id, u.full_name, heading, body, 'not_started', 'medium', 'todo',
         case when tg_table_name = 'website_blogs' then 'seo_workflow' else 'email_workflow' end,
         coalesce(actor_name, 'Cream'), (now() at time zone 'Asia/Dubai')::date,
         service_path || '/' || client.id || '?open=' || new.id
    from users u where u.id = any(recipients);
  return new;
end;
$$;

drop trigger if exists website_blogs_status_alerts on public.website_blogs;
create trigger website_blogs_status_alerts after insert or update of status on public.website_blogs
  for each row execute function public.notify_content_status();

drop trigger if exists email_campaigns_status_alerts on public.email_campaigns;
create trigger email_campaigns_status_alerts after insert or update of status on public.email_campaigns
  for each row execute function public.notify_content_status();
