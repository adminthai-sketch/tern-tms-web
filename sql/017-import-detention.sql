-- Run after 001 through 016 on the TMS database. No existing appointment is changed into an actual completion.
BEGIN;
ALTER TABLE public.bookings
    ADD COLUMN IF NOT EXISTS detention_date date,
    ADD COLUMN IF NOT EXISTS detention_manual boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS import_return_actual_at timestamp without time zone;
ALTER TABLE public.shipment_operations
    ADD COLUMN IF NOT EXISTS order_rent_date date,
    ADD COLUMN IF NOT EXISTS order_demurrage timestamp without time zone,
    ADD COLUMN IF NOT EXISTS order_detention_date date,
    ADD COLUMN IF NOT EXISTS order_detention_manual boolean NOT NULL DEFAULT false;
-- Reruns never overwrite a date edited by staff.
UPDATE public.bookings SET detention_date = unload_date::date + 3
WHERE upper(mode) = 'IMPORT' AND NOT detention_manual AND detention_date IS NULL AND unload_date IS NOT NULL;
COMMIT;

-- Read-only verification
SELECT booking_no, unload_date, detention_date, detention_manual
FROM public.bookings WHERE upper(mode) = 'IMPORT' ORDER BY id DESC LIMIT 20;
