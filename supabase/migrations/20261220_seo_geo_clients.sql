-- SEO & GEO clients reuse social_projects (so Team, Strategies & KPIs, Reports and Share Calendar work unchanged),
-- marked by a service column. Articles & PR live in website_blogs.

alter table public.social_projects add column if not exists service text not null default 'social';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'social_projects_service_check') then
    alter table public.social_projects add constraint social_projects_service_check check (service in ('social', 'seo'));
  end if;
end $$;
create index if not exists social_projects_service_idx on public.social_projects (service);

-- Article card: English and Arabic content, FAQs, author, publish time, platforms and content type.
-- Workflow statuses: draft, content_approval, client_approval, scheduled, live.
alter table public.website_blogs add column if not exists title_ar text;
alter table public.website_blogs add column if not exists content_ar text;
alter table public.website_blogs add column if not exists faqs jsonb not null default '[]'::jsonb;
alter table public.website_blogs add column if not exists faqs_ar jsonb not null default '[]'::jsonb;
alter table public.website_blogs add column if not exists author_id uuid references public.users(id) on delete set null;
alter table public.website_blogs add column if not exists scheduled_time time;
alter table public.website_blogs add column if not exists content_type text not null default 'on_page';
alter table public.website_blogs add column if not exists platforms text[] not null default '{}';
alter table public.website_blogs add column if not exists indexing_confirmed_at timestamptz;
alter table public.website_blogs add column if not exists moved_from_project_id uuid;

do $$
declare c record;
begin
  for c in
    select con.conname from pg_constraint con join pg_class t on t.oid = con.conrelid
    where t.relname = 'website_blogs' and con.contype = 'c'
      and (pg_get_constraintdef(con.oid) like '%status%' or pg_get_constraintdef(con.oid) like '%publication_type%')
  loop
    execute format('alter table public.website_blogs drop constraint %I', c.conname);
  end loop;
end $$;

update public.website_blogs set status = case status
  when 'not_due' then 'draft'
  when 'in_progress' then 'draft'
  when 'published' then 'live'
  else status end
where status in ('not_due', 'in_progress', 'published');

update public.website_blogs
set platforms = case publication_type when 'linkedin_article' then array['linkedin'] else array['website'] end
where platforms = '{}';

alter table public.website_blogs add constraint website_blogs_status_check
  check (status in ('draft', 'content_approval', 'client_approval', 'scheduled', 'live'));
alter table public.website_blogs add constraint website_blogs_publication_type_check
  check (publication_type in ('website_blog', 'linkedin_article', 'press_release'));
alter table public.website_blogs add constraint website_blogs_content_type_check
  check (content_type in ('on_page', 'press_release'));
alter table public.website_blogs add constraint website_blogs_platforms_check
  check (platforms <@ array['website', 'linkedin', 'press_distribution', 'google_business_profile']);

-- SEO KPI goals (alongside the existing seo_website_blogs, seo_linkedin_articles, seo_pr_offpage, seo_impressions_*).
alter table public.social_kpis add column if not exists seo_organic_keywords_goal integer;
alter table public.social_kpis add column if not exists seo_search_queries_goal integer;
alter table public.social_kpis add column if not exists seo_clicks_goal integer;
alter table public.social_kpis add column if not exists seo_tracked_searches integer;
alter table public.social_kpis add column if not exists seo_top10_goal integer;
alter table public.social_kpis add column if not exists seo_top3_goal integer;

-- Client approvals on shared article calendars.
alter table public.social_content_feedback add column if not exists blog_id uuid references public.website_blogs(id) on delete cascade;

-- Give every social client that already has articles its own SEO & GEO client and move the articles there.
-- moved_from_project_id keeps the original link so this can be undone.
with sources as (
  select distinct sp.* from public.social_projects sp
  join public.website_blogs b on b.project_id = sp.id
  where sp.service = 'social'
), created as (
  insert into public.social_projects (company_id, name, description, brand_color, logo_url, status, platforms, service,
    project_manager_ids, account_manager_ids, website_blogs_specialist_ids)
  select company_id, name, null, brand_color, logo_url, status, '[]'::jsonb, 'seo',
    project_manager_ids, account_manager_ids, website_blogs_specialist_ids
  from sources
  returning id, name, company_id
)
update public.website_blogs b
set moved_from_project_id = b.project_id, project_id = c.id
from sources s join created c on c.name = s.name and c.company_id is not distinct from s.company_id
where b.project_id = s.id;
