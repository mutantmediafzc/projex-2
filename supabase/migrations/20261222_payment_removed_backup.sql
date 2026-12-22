-- Payments removed in Cream (Super Admins only) are kept here first, so a removal can be undone.
create table if not exists public.invoice_payment_removed_backup as
  select *, now() as removed_at from public.invoice_payments where false;
alter table public.invoice_payment_removed_backup enable row level security;
