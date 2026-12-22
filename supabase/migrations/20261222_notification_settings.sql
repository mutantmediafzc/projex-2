-- Notification settings (Settings > Notification settings): which notifications are on and who gets them.
-- Everyone signed in can read them (the server reads them when sending); only Super Admins can change them.
create table if not exists public.notification_settings (
  key text primary key,
  enabled boolean not null default true,
  roles text[] not null default '{}',
  audiences text[] not null default '{}',
  user_ids uuid[] not null default '{}',
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid() and role = 'super_admin');
$$;
grant execute on function public.is_super_admin() to authenticated;

alter table public.notification_settings enable row level security;
drop policy if exists "Staff read notification settings" on public.notification_settings;
create policy "Staff read notification settings" on public.notification_settings for select to authenticated using (true);
drop policy if exists "Super Admins change notification settings" on public.notification_settings;
create policy "Super Admins change notification settings" on public.notification_settings for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- Start from how notifications worked before the page existed.
insert into public.notification_settings (key, enabled, roles, audiences, user_ids) values
  ('social.production', true, '{content_creator_ids,videographer_ids}', '{}', '{}'),
  ('social.creatives_approval', true, '{creative_ids}', '{}', '{}'),
  ('social.creative_approval', true, '{creative_team_lead_ids,content_approver_ids}', '{}', '{}'),
  ('social.captions', true, '{social_media_specialist_ids,performance_marketer_ids}', '{}', '{}'),
  ('social.final_approval', true, '{}', '{}', array(select id from public.users where full_name ilike 'Jeano Pangan')),
  ('social.for_publishing', true, '{social_media_specialist_ids,performance_marketer_ids}', '{}', '{}'),
  ('social.published', true, '{}', '{}', array(select id from public.users where full_name ilike 'Jeano Pangan' or full_name ilike 'Carlo Nickson')),
  ('client.feedback', true, '{}', '{channel_owner,content_approvers}', '{}'),
  ('creative.request', true, '{}', '{}', array(select id from public.users where email ilike 'ravenperalta@mutant.ae')),
  ('leave.request', true, '{}', '{leave_approvers}', '{}'),
  ('leave.decision', true, '{}', '{requester}', '{}'),
  ('document_request.new', true, '{}', '{}', array(select id from public.users where id = '74c38799-f057-4125-9eb2-dcdb1c4c5600' or email ilike 'ralf@mutant.ae')),
  ('document_request.outcome', true, '{}', '{requester}', '{}'),
  ('document.signed', true, '{}', '{creator,signatory}', '{}'),
  ('brand_briefing.submitted', true, '{}', '{link_owner}', '{}')
on conflict (key) do nothing;
