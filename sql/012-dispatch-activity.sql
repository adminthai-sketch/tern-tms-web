-- Apply after 001-010. Also compatible with databases that already applied 011-yard-stop-crews.
-- Existing rows keep NULL (not yet recorded). No old progress is guessed or backfilled.
BEGIN;
ALTER TABLE public.shipment_legs
    ADD COLUMN IF NOT EXISTS activity_status text,
    ADD COLUMN IF NOT EXISTS activity_updated_at timestamp without time zone;
ALTER TABLE public.shipment_stops
    ADD COLUMN IF NOT EXISTS released_at timestamp without time zone;
COMMENT ON COLUMN public.shipment_legs.activity_status IS 'Actual activity: waiting, travelling, to_yard, parked, arrived, working, waiting_unload; NULL means not recorded. Independent of planned crew and appointment.';
COMMENT ON COLUMN public.shipment_stops.released_at IS 'Actual departure from this yard. NULL on a completed stop means the container remains deposited.';
COMMIT;

SELECT table_name,column_name,data_type FROM information_schema.columns
WHERE table_schema='public' AND
    ((table_name='shipment_legs' AND column_name IN ('activity_status','activity_updated_at')) OR
     (table_name='shipment_stops' AND column_name='released_at'))
ORDER BY table_name,column_name;
