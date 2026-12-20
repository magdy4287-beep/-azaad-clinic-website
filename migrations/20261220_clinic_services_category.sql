-- AZAAD: align the canonical service catalogue with the Admin API contract.
-- Existing services remain uncategorized until an administrator assigns a category.
ALTER TABLE public.clinic_services
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT '';

COMMENT ON COLUMN public.clinic_services.category IS
  'Optional service grouping; an empty string represents an uncategorized service.';
