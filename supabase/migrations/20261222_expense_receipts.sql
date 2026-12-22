-- Paid expenses can carry a receipt number and a receipt file (PDF or image), both optional.
alter table public.financial_expenses add column if not exists receipt_number text;
alter table public.financial_expenses add column if not exists receipt_path text;
alter table public.financial_expenses add column if not exists receipt_name text;

-- Private bucket: files are only read and written by the server (/api/expenses/[id]/receipt), which checks access.
insert into storage.buckets (id, name, public, file_size_limit)
values ('expense-receipts', 'expense-receipts', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
