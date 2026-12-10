-- Run after the existing TMS migrations. Stores report rules and goals only.
-- No shipment, financial amount or historical operational data is modified.
BEGIN;
CREATE TABLE IF NOT EXISTS public.analytics_report_settings (
    report_month date PRIMARY KEY CHECK (extract(day FROM report_month)=1),
    settings jsonb NOT NULL CHECK (jsonb_typeof(settings)='object'),
    revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
    updated_by integer REFERENCES public.users(id),
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS public.analytics_report_settings_history (
    id bigserial PRIMARY KEY,
    report_month date NOT NULL,
    revision integer NOT NULL,
    settings jsonb NOT NULL,
    changed_by integer REFERENCES public.users(id),
    changed_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(report_month,revision)
);
COMMIT;
SELECT to_regclass('public.analytics_report_settings') AS settings_table,
       to_regclass('public.analytics_report_settings_history') AS history_table;
