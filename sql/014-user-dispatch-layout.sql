-- Existing installations with users.grid_settings already need no schema change.
-- Safe to run once if the new layout screen reports that this column is missing.
BEGIN;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS grid_settings jsonb DEFAULT '{}'::jsonb;
COMMIT;
SELECT column_name,data_type FROM information_schema.columns
WHERE table_schema='public' AND table_name='users' AND column_name='grid_settings';
