-- Performance Marketing is now a list of campaigns: date range, project, objective, and platforms with their budget split.
alter table public.marketing_campaigns add column if not exists objective text
  check (objective is null or objective in ('brand_awareness', 'lead_generation', 'messaging', 'website_traffic'));
alter table public.marketing_campaigns add column if not exists platform_budgets jsonb not null default '[]'::jsonb;
alter table public.marketing_campaigns add column if not exists currency text not null default 'AED';
alter table public.marketing_campaigns alter column channel drop not null;
alter table public.marketing_campaigns alter column is_active set default true;
