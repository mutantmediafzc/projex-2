-- Public holidays: excluded, with weekends, from leave day counts.
CREATE TABLE IF NOT EXISTS public.public_holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  holiday_date date NOT NULL UNIQUE,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.public_holidays ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Signed-in users can read public holidays" ON public.public_holidays;
CREATE POLICY "Signed-in users can read public holidays" ON public.public_holidays
  FOR SELECT TO authenticated USING (true);
-- Writes go through /api/leaves/public-holidays (service role, Admin and Super Admin only).
