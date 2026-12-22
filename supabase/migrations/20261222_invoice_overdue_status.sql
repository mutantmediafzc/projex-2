-- Invoices are Active until due, then Overdue. "Unpaid" is retired.
update public.invoices set status = 'active', updated_at = now()
where invoice_type = 'invoice' and status = 'unpaid';

-- Bring today's statuses in line (the daily 08:00 job keeps them in line after this).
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
