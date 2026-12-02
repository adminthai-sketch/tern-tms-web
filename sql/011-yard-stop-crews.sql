-- Run after 008-dispatch-stops.sql. Adds separate crews without deleting old stops.
BEGIN;
ALTER TABLE public.shipment_stops
    ADD COLUMN IF NOT EXISTS drop_plate text,
    ADD COLUMN IF NOT EXISTS drop_driver text,
    ADD COLUMN IF NOT EXISTS drop_time timestamp without time zone,
    ADD COLUMN IF NOT EXISTS pickup_plate text,
    ADD COLUMN IF NOT EXISTS pickup_driver text,
    ADD COLUMN IF NOT EXISTS pickup_time timestamp without time zone;
-- Backfill legacy outgoing crews once. A rerun does not overwrite either new crew.
UPDATE public.shipment_stops
SET pickup_plate=plate,pickup_driver=driver
WHERE pickup_plate IS NULL AND pickup_driver IS NULL
  AND drop_plate IS NULL AND drop_driver IS NULL
  AND (plate IS NOT NULL OR driver IS NOT NULL);
COMMIT;

SELECT column_name,data_type FROM information_schema.columns
WHERE table_schema='public' AND table_name='shipment_stops'
AND column_name IN ('drop_plate','drop_driver','drop_time','pickup_plate','pickup_driver','pickup_time')
ORDER BY column_name;
