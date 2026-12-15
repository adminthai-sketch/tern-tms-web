-- Run after 015-line-messaging.sql. Stores encrypted credentials, never plaintext.
BEGIN;
CREATE TABLE IF NOT EXISTS public.line_connections (
    channel_id bigint PRIMARY KEY REFERENCES public.line_channels(id) ON DELETE RESTRICT,
    webhook_key uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    token_ciphertext text NOT NULL,
    secret_ciphertext text NOT NULL,
    receive_enabled boolean NOT NULL DEFAULT true,
    send_enabled boolean NOT NULL DEFAULT false,
    verified_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_by integer REFERENCES public.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS public.line_customer_shares (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id integer NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
    recipient_id bigint NOT NULL REFERENCES public.line_recipients(id) ON DELETE RESTRICT,
    token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[0-9a-f]{64}$'),
    token_ciphertext text NOT NULL,
    created_by integer REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_at timestamptz
);
CREATE TABLE IF NOT EXISTS public.line_share_bookings (
    share_id uuid NOT NULL REFERENCES public.line_customer_shares(id) ON DELETE CASCADE,
    booking_no varchar(50) NOT NULL REFERENCES public.bookings(booking_no) ON DELETE RESTRICT ON UPDATE CASCADE,
    closed_at timestamptz,
    PRIMARY KEY(share_id,booking_no)
);
CREATE INDEX IF NOT EXISTS line_customer_shares_customer_idx ON public.line_customer_shares(customer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS line_share_bookings_booking_idx ON public.line_share_bookings(booking_no);
COMMENT ON TABLE public.line_connections IS 'AES-256-GCM ciphertext; master key is LINE_CREDENTIALS_KEY in server environment only.';
COMMENT ON TABLE public.line_customer_shares IS 'Explicit customer/recipient scope; opaque token in URL fragment. Never expose internal finance or arbitrary filters.';
COMMIT;
SELECT to_regclass('public.line_connections'),to_regclass('public.line_customer_shares'),to_regclass('public.line_share_bookings');
