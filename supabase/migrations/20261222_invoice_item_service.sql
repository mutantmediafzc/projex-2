-- Which service each quote/invoice line item is for (drives Finance > Revenue Tracker).
alter table public.invoice_items add column if not exists service text;
alter table public.invoice_items drop constraint if exists invoice_items_service_check;
alter table public.invoice_items add constraint invoice_items_service_check check (
  service is null or service in ('social_media', 'content', 'branding', 'email_whatsapp', 'seo_geo', 'performance', 'web_app', 'amc')
);

-- Best guess for existing items: the first line of the description first, then the project's type. Anything unclear stays empty
-- and shows under "Needs a service" in the Revenue Tracker.
update public.invoice_items it set service = guess.service
from (
  select it2.id,
    case
      when d ~ '\m(amc|maintenance|hosting|cdn|domain)\M' then 'amc'
      when d ~ '(seo|geo\M|aeo)' then 'seo_geo'
      when d ~ '(meta ads|google ads|paid ads|performance marketing|ad management|ads management|campaign management|ppc)' then 'performance'
      when d ~ '(website|web design|web development|web & app|mobile app|\mapp\M|landing page|e-?commerce|shopify|wix)' then 'web_app'
      when d ~ '(social media|instagram|tiktok|linkedin management|community management)' then 'social_media'
      when d ~ '(brand|logo|identity|guideline)' then 'branding'
      when d ~ '(shoot|photo|video|content creation|reel|studio)' then 'content'
      when d ~ '(email|whatsapp|newsletter)' then 'email_whatsapp'
      when pt in ('seo_aeo') then 'seo_geo'
      when pt in ('web_design', 'app_design') then 'web_app'
      when pt in ('social_media_seo') then 'social_media'
      when pt in ('brand_development') then 'branding'
      when pt in ('performance_marketing') then 'performance'
      when pt in ('content_creation', 'studio_rental') then 'content'
      when pt in ('email_whatsapp') then 'email_whatsapp'
    end as service
  from (
    select it3.id, lower(split_part(coalesce(it3.description, ''), E'\n', 1)) as d, p.project_type as pt
    from public.invoice_items it3
    join public.invoices i on i.id = it3.invoice_id
    left join public.projects p on p.id = i.project_id
  ) it2
) guess
where it.id = guess.id and it.service is null and guess.service is not null;
