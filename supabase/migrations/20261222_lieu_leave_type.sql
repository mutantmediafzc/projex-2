-- Lieu leave as its own leave type, drawn from users.lieu_leave_total.
ALTER TABLE leaves DROP CONSTRAINT IF EXISTS leaves_leave_type_check;
ALTER TABLE leaves ADD CONSTRAINT leaves_leave_type_check
  CHECK (leave_type IN ('annual', 'sick', 'unpaid', 'maternity', 'lieu'));

CREATE OR REPLACE FUNCTION public.update_leave_balance_on_approval()
RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  IF NEW.status = 'approved' AND OLD.status = 'pending' THEN
    IF NEW.leave_type = 'annual' THEN
      UPDATE users SET annual_leave_used = annual_leave_used + NEW.days_count WHERE id = NEW.user_id;
    ELSIF NEW.leave_type = 'sick' THEN
      UPDATE users SET sick_leave_used = sick_leave_used + NEW.days_count WHERE id = NEW.user_id;
    ELSIF NEW.leave_type = 'maternity' THEN
      UPDATE users SET maternity_leave_used = maternity_leave_used + NEW.days_count WHERE id = NEW.user_id;
    ELSIF NEW.leave_type = 'lieu' THEN
      UPDATE users SET lieu_leave_used = lieu_leave_used + NEW.days_count WHERE id = NEW.user_id;
    END IF;
    NEW.reviewed_at = NOW();
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.restore_leave_balance_on_delete()
RETURNS trigger LANGUAGE plpgsql AS $function$
BEGIN
  IF OLD.status = 'approved' THEN
    IF OLD.leave_type = 'annual' THEN
      UPDATE users SET annual_leave_used = GREATEST(0, annual_leave_used - OLD.days_count) WHERE id = OLD.user_id;
    ELSIF OLD.leave_type = 'sick' THEN
      UPDATE users SET sick_leave_used = GREATEST(0, sick_leave_used - OLD.days_count) WHERE id = OLD.user_id;
    ELSIF OLD.leave_type = 'maternity' THEN
      UPDATE users SET maternity_leave_used = GREATEST(0, maternity_leave_used - OLD.days_count) WHERE id = OLD.user_id;
    ELSIF OLD.leave_type = 'lieu' THEN
      UPDATE users SET lieu_leave_used = GREATEST(0, lieu_leave_used - OLD.days_count) WHERE id = OLD.user_id;
    END IF;
  END IF;
  RETURN OLD;
END;
$function$;

-- Lieu now has its own balance instead of topping up annual leave.
-- Annual days already used beyond the annual allowance were drawn from lieu: move them to lieu used.
WITH allowance AS (
  SELECT u.id,
         CASE WHEN e.user_id IS NOT NULL THEN p.excalibur_annual_total ELSE p.standard_annual_total END AS annual_total
  FROM users u
  CROSS JOIN leave_policy_settings p
  LEFT JOIN excalibur_leave_members e ON e.user_id = u.id
  WHERE p.id = 'default'
), moves AS (
  SELECT u.id, LEAST(u.annual_leave_used - a.annual_total, u.lieu_leave_total - u.lieu_leave_used) AS days
  FROM users u JOIN allowance a ON a.id = u.id
  WHERE u.annual_leave_used > a.annual_total AND u.lieu_leave_total > u.lieu_leave_used
)
UPDATE users u
SET annual_leave_used = u.annual_leave_used - m.days,
    lieu_leave_used = u.lieu_leave_used + m.days
FROM moves m
WHERE m.id = u.id AND m.days > 0;
