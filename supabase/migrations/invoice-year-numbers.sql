-- Invoice and quote numbers carry the issue year; from 2027 they count up from 000001 per year.
alter table invoices add column if not exists legacy_invoice_number text;
alter table invoice_payments add column if not exists legacy_receipt_number text;

create table if not exists document_number_counters (
  prefix text not null,
  year int not null,
  last int not null default 0,
  primary key (prefix, year)
);
alter table document_number_counters enable row level security;

create or replace function next_document_number(p_prefix text, p_year int)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  insert into document_number_counters (prefix, year, last) values (p_prefix, p_year, 1)
  on conflict (prefix, year) do update set last = document_number_counters.last + 1
  returning last into n;
  return p_prefix || '-' || lpad((p_year % 100)::text, 2, '0') || '-' || lpad(n::text, 6, '0');
end
$$;
revoke all on function next_document_number(text, int) from public;
grant execute on function next_document_number(text, int) to authenticated;
-- The one-off renumbering of 2026 and 2027 documents was run separately; old numbers are kept in legacy_invoice_number / legacy_receipt_number.
