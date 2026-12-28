-- Private link a client opens to see their statement of account (Accounts > Share).
alter table public.companies
  add column if not exists statement_token text not null default replace(gen_random_uuid()::text, '-', '');

create unique index if not exists companies_statement_token_key on public.companies(statement_token);
