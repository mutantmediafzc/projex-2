-- The person a quote or invoice is addressed to at the client company (the company itself is client_name).
alter table public.invoices add column if not exists contact_name text;
