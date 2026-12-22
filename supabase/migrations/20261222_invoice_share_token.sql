-- A private link token per quote and invoice, for the client-facing page /public/invoice/<token>.
-- Every row (existing and new) gets its own random token when saved.
alter table public.invoices
  add column if not exists share_token text not null default replace(gen_random_uuid()::text, '-', '');

create unique index if not exists invoices_share_token_key on public.invoices(share_token);
