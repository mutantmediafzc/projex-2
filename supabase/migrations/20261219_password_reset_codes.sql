-- One-time codes for "Forgot password" on the Cream login page.
-- Only the server (service role) reads or writes this table: RLS is on with no policies.
create table if not exists public.password_reset_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  code_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists password_reset_codes_email_idx on public.password_reset_codes (lower(email), created_at desc);

alter table public.password_reset_codes enable row level security;
