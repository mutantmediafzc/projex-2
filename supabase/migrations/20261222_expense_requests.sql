-- Expenses become requests: Requested → Approved / Rejected → Paid, with who asked, the payee and notes.
-- Approved and Paid expenses are the Revenue Tracker's Operation costs from now on, so the tracker's
-- operation cost lines (Sep to Dec 2026) are moved into Expenses as Paid and taken out of revenue_lines.

alter table public.financial_expenses add column if not exists payee text;
alter table public.financial_expenses add column if not exists notes text;
alter table public.financial_expenses add column if not exists cost_for text not null default 'office';
alter table public.financial_expenses add column if not exists requested_by uuid references public.users(id) on delete set null;
alter table public.financial_expenses add column if not exists decided_by uuid references public.users(id) on delete set null;
alter table public.financial_expenses add column if not exists decided_at timestamptz;
alter table public.financial_expenses add column if not exists source_line_id uuid unique;
update public.financial_expenses set requested_by = created_by where requested_by is null;

alter table public.financial_expenses drop constraint if exists financial_expenses_type_check;
update public.financial_expenses set type = 'Office Utilities' where type in ('DEWA', 'DU', 'Office Internet');
alter table public.financial_expenses add constraint financial_expenses_type_check check (type in (
  'Office Rent', 'Office Utilities', 'Office Grocery', 'Office Cleaning', 'Office Equipment', 'Phones & Lines',
  'Software & Subscriptions', 'Ad Spend', 'PR & Media', 'Shoots & Production', 'Visa Expenses', 'Travel & Transport',
  'Staff Welfare & Bonuses', 'Commission', 'Recruitment', 'Loan Repayment', 'Tax & Accounting', 'Others'));

alter table public.financial_expenses drop constraint if exists financial_expenses_status_check;
update public.financial_expenses set status = 'requested' where status = 'pending';
alter table public.financial_expenses alter column status set default 'requested';
alter table public.financial_expenses add constraint financial_expenses_status_check check (status in ('requested', 'approved', 'paid', 'rejected'));
create index if not exists financial_expenses_requested_by_idx on public.financial_expenses(requested_by);

-- Expense notifications.
alter table public.tasks drop constraint if exists tasks_source_check;
alter table public.tasks add constraint tasks_source_check check (source = any (array[
  'operations', 'admin', 'social_workflow', 'leave', 'document_request', 'seo_workflow',
  'email_workflow', 'client_feedback', 'brand_briefing', 'document', 'creative', 'equipment', 'invoice', 'expense'
]));

-- Move the tracker's operation costs into Expenses (one expense per line and month; old months were split by team).
insert into public.financial_expenses (title, type, other_type, payee, notes, cost_for, price, includes_vat, vat_amount, total, expense_date, status, requested_by, created_by, source_line_id)
select
  l.label,
  case
    when l.label = 'Office Rent' then 'Office Rent'
    when l.label in ('DEWA', 'Du', 'AC') then 'Office Utilities'
    when l.label = 'Office Grocery' then 'Office Grocery'
    when l.label = 'Office Cleaner' then 'Office Cleaning'
    when l.label like 'Camera%' or l.label = 'SD Card' then 'Office Equipment'
    when l.label in ('Corinne''s Phone', 'Raven''s Line') then 'Phones & Lines'
    when l.label in ('Adobe', 'Canva', 'Figma', 'Higgsfield', 'Milanote', 'Semrush', 'Vercel', 'Windsurf', 'Mutant Emails')
      or l.label like 'Claude%' or l.label like 'Claudette%' or l.label like 'Supabase%' or l.label like 'Art % Architecture%' then 'Software & Subscriptions'
    when l.label = 'Ad Spend' then 'Ad Spend'
    when l.label = 'EIN Press' then 'PR & Media'
    when l.label in ('Photoshoot Studio', 'Shoot Allowance') then 'Shoots & Production'
    when l.label in ('Raven Visa', 'Cleo Visa Cancellation') then 'Visa Expenses'
    when l.label like '%Ticket%' or l.label like '%Tiket%' or l.label like '%Petrol%' then 'Travel & Transport'
    when l.label in ('Bonus', 'Christmas Lunch', 'Dan Birthday', 'Prizes', 'Cleo Final Settlement') then 'Staff Welfare & Bonuses'
    when l.label in ('Majd Com', 'Majd Commission') then 'Commission'
    when l.label = 'Linkedin Recruitment' then 'Recruitment'
    when l.label like 'Loan%' then 'Loan Repayment'
    when l.label = 'ECO Tax Auditor' then 'Tax & Accounting'
    else 'Others'
  end,
  null, null, 'Moved from the Revenue Tracker', coalesce(max(l.service), 'office'),
  sum(l.amount), false, 0, sum(l.amount), m.month, 'paid',
  (select id from public.users where email = 'jeano@mutant.ae'), (select id from public.users where email = 'jeano@mutant.ae'),
  (array_agg(l.id order by l.id))[1]
from public.revenue_lines l
join public.revenue_months m on m.id = l.month_id
where l.kind = 'external_cost'
group by m.month, l.label
having sum(l.amount) > 0
on conflict (source_line_id) do nothing;

create table if not exists public.revenue_lines_removed_backup as select *, now() as removed_at from public.revenue_lines where false;
alter table public.revenue_lines_removed_backup enable row level security;
insert into public.revenue_lines_removed_backup select *, now() from public.revenue_lines where kind = 'external_cost';
delete from public.revenue_lines where kind = 'external_cost';
