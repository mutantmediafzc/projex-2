-- Equipment: laptops, mobiles and SIM cards issued to staff, and staff requests for them.
create table if not exists public.equipment_items (
  id uuid primary key default gen_random_uuid(),
  item_type text not null check (item_type in ('laptop', 'mobile', 'sim')),
  name text not null,
  serial_number text,
  phone_number text,
  user_id uuid references public.users(id) on delete set null,
  issued_on date,
  returned_on date,
  status text not null default 'issued' check (status in ('issued', 'returned')),
  notes text,
  request_id uuid,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists equipment_items_user_id_idx on public.equipment_items(user_id);

create table if not exists public.equipment_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  item_type text not null check (item_type in ('laptop', 'mobile', 'sim')),
  reason text,
  status text not null default 'pending' check (status in ('pending', 'issued', 'rejected')),
  review_notes text,
  reviewed_by uuid references public.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists equipment_requests_user_id_idx on public.equipment_requests(user_id);

-- Reads and writes go through the API (service role); no direct client access.
alter table public.equipment_items enable row level security;
alter table public.equipment_requests enable row level security;

-- Equipment notifications live in the tasks table like the others.
alter table public.tasks drop constraint if exists tasks_source_check;
alter table public.tasks add constraint tasks_source_check check (source = any (array[
  'operations', 'admin', 'social_workflow', 'leave', 'document_request', 'seo_workflow',
  'email_workflow', 'client_feedback', 'brand_briefing', 'document', 'creative', 'equipment'
]));
