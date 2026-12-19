-- AZAAD Staff Admin: explicit branch + department assignment.
-- Existing staff remain unassigned; OWNER/ADMIN must assign both dimensions before a MANAGER can manage them.

CREATE TABLE IF NOT EXISTS public.clinic_branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_code text NOT NULL,
  name text NOT NULL,
  name_en text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS clinic_branches_code_lower_uidx
  ON public.clinic_branches (lower(btrim(branch_code)));

CREATE INDEX IF NOT EXISTS clinic_branches_active_idx
  ON public.clinic_branches (active, lower(name));

ALTER TABLE public.clinic_staff
  ADD COLUMN IF NOT EXISTS branch_id uuid
  REFERENCES public.clinic_branches(id)
  ON UPDATE CASCADE
  ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS clinic_staff_branch_department_active_idx
  ON public.clinic_staff (branch_id, lower(btrim(department)))
  WHERE active = true;
