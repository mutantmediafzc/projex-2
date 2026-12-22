-- Invoices are Active until due, then Overdue. "Unpaid" is retired.
-- Previous statuses are kept in invoice_status_backup_20261222 so this can be undone.
create table if not exists public.invoice_status_backup_20261222 as
  select id, status, paid_date, now() as backed_up_at from public.invoices
  where invoice_type = 'invoice' and status in ('unpaid', 'active', 'sent', 'partially_paid', 'overdue');

-- 1. Payments already cover the total: Paid, dated by the last payment.
with paid as (
  select invoice_id, sum(amount) as amount, max(payment_date) as last_date from public.invoice_payments group by invoice_id
)
update public.invoices i set status = 'paid', paid_date = coalesce(i.paid_date, p.last_date), updated_at = now()
from paid p
where p.invoice_id = i.id
  and i.invoice_type = 'invoice'
  and i.status in ('unpaid', 'active', 'sent', 'partially_paid', 'overdue')
  and p.amount > 0 and i.total - p.amount <= 0.01;

-- 2. Unpaid becomes Active.
update public.invoices set status = 'active', updated_at = now()
where invoice_type = 'invoice' and status = 'unpaid';

-- 3. Past due with money still owed: Overdue (the daily 08:00 job keeps this in line).
with paid as (
  select invoice_id, sum(amount) as amount from public.invoice_payments group by invoice_id
)
update public.invoices i set status = 'overdue', updated_at = now()
from public.invoices src left join paid p on p.invoice_id = src.id
where i.id = src.id
  and src.invoice_type = 'invoice'
  and src.status in ('active', 'sent', 'partially_paid')
  and coalesce(src.due_date, src.issue_date) <= (now() at time zone 'Asia/Dubai')::date
  and src.total - coalesce(p.amount, 0) > 0.01;
