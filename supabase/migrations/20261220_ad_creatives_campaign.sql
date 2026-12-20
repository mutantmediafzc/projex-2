-- An ad creative belongs to a Performance Marketing campaign (shown under the campaign on the client's Performance Marketing page).
alter table public.ad_creatives add column if not exists campaign_id uuid references public.marketing_campaigns(id) on delete set null;
create index if not exists ad_creatives_campaign_idx on public.ad_creatives (campaign_id);
