-- One brand profile per client company, read by every AI feature in Cream.
create table if not exists public.company_brand_profiles (
  company_id uuid primary key references public.companies(id) on delete cascade,
  tone text,
  banned_words text[] not null default '{}',
  audience text,
  offers text,
  key_messages text[] not null default '{}',
  naming_rules text,
  arabic_notes text,
  ctas text[] not null default '{}',
  hashtags text[] not null default '{}',
  links text[] not null default '{}',
  drafted_at timestamptz,
  updated_by uuid references public.users(id),
  updated_at timestamptz not null default now()
);
alter table public.company_brand_profiles enable row level security;
drop policy if exists "Authenticated users can manage company_brand_profiles" on public.company_brand_profiles;
create policy "Authenticated users can manage company_brand_profiles" on public.company_brand_profiles for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
