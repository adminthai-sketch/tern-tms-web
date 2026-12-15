-- LINE messaging foundation. Apply after the existing TMS migrations (001-014).
-- Adds LINE tables only. Does not change Booking/Order/financial data or send messages.
-- Channel access tokens, channel secrets and reply tokens must NOT be stored here.
BEGIN;

CREATE TABLE IF NOT EXISTS public.line_channels (
    id bigserial PRIMARY KEY,
    channel_id text NOT NULL UNIQUE CHECK (channel_id ~ '^[0-9]{1,30}$'),
    name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
    bot_user_id text CHECK (bot_user_id IS NULL OR bot_user_id ~ '^U[0-9a-f]{32}$'),
    basic_id text,
    is_active boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.line_recipients (
    id bigserial PRIMARY KEY,
    channel_id bigint NOT NULL REFERENCES public.line_channels(id) ON DELETE RESTRICT,
    recipient_type text NOT NULL CHECK (recipient_type IN ('user','group')),
    external_id text NOT NULL,
    display_name text NOT NULL DEFAULT '' CHECK (char_length(display_name)<=200),
    label text NOT NULL DEFAULT '' CHECK (char_length(label)<=200),
    audience text NOT NULL DEFAULT 'unassigned' CHECK (audience IN ('unassigned','internal','customer')),
    customer_id integer REFERENCES public.customers(id) ON DELETE RESTRICT,
    connection_status text NOT NULL DEFAULT 'pending' CHECK (connection_status IN ('pending','active','blocked','left')),
    is_enabled boolean NOT NULL DEFAULT false,
    approved_by integer REFERENCES public.users(id) ON DELETE SET NULL,
    approved_at timestamptz,
    last_event_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(channel_id,external_id),
    UNIQUE(id,channel_id),
    CHECK ((recipient_type='user' AND external_id ~ '^U[0-9a-f]{32}$')
        OR (recipient_type='group' AND external_id ~ '^C[0-9a-f]{32}$')),
    CHECK ((audience='customer' AND customer_id IS NOT NULL) OR (audience<>'customer' AND customer_id IS NULL)),
    CHECK (NOT is_enabled OR (audience<>'unassigned' AND connection_status='active' AND approved_at IS NOT NULL)),
    CHECK ((recipient_type='user' AND connection_status<>'left') OR (recipient_type='group' AND connection_status<>'blocked'))
);
CREATE INDEX IF NOT EXISTS line_recipients_customer_idx ON public.line_recipients(customer_id) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS line_recipients_pending_idx ON public.line_recipients(channel_id,created_at) WHERE audience='unassigned';

CREATE TABLE IF NOT EXISTS public.line_subscriptions (
    id bigserial PRIMARY KEY,
    recipient_id bigint NOT NULL REFERENCES public.line_recipients(id) ON DELETE RESTRICT,
    message_kind text NOT NULL CHECK (message_kind IN ('internal_daily_report','customer_job_update','customer_billing_notice')),
    send_mode text NOT NULL DEFAULT 'manual' CHECK (send_mode IN ('manual','daily','on_event')),
    local_send_time time without time zone,
    time_zone text NOT NULL DEFAULT 'Asia/Bangkok' CHECK (time_zone='Asia/Bangkok'),
    is_enabled boolean NOT NULL DEFAULT false,
    created_by integer REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(recipient_id,message_kind),
    CHECK ((send_mode='daily' AND local_send_time IS NOT NULL AND local_send_time<time '24:00') OR (send_mode<>'daily' AND local_send_time IS NULL))
);
CREATE INDEX IF NOT EXISTS line_subscriptions_due_idx ON public.line_subscriptions(local_send_time,recipient_id) WHERE is_enabled AND send_mode='daily';

CREATE TABLE IF NOT EXISTS public.line_webhook_events (
    id bigserial PRIMARY KEY,
    channel_id bigint NOT NULL REFERENCES public.line_channels(id) ON DELETE RESTRICT,
    webhook_event_id text NOT NULL CHECK (char_length(btrim(webhook_event_id)) BETWEEN 1 AND 200),
    recipient_id bigint,
    event_type text NOT NULL CHECK (char_length(btrim(event_type)) BETWEEN 1 AND 80),
    event_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    processed_at timestamptz,
    status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','processed','ignored','failed')),
    error_code text,
    UNIQUE(channel_id,webhook_event_id),
    FOREIGN KEY(recipient_id,channel_id) REFERENCES public.line_recipients(id,channel_id) ON DELETE RESTRICT,
    CHECK (status NOT IN ('processed','ignored') OR processed_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS line_webhook_events_status_idx ON public.line_webhook_events(status,received_at);
CREATE INDEX IF NOT EXISTS line_webhook_events_recipient_idx ON public.line_webhook_events(recipient_id);

CREATE TABLE IF NOT EXISTS public.line_message_jobs (
    id bigserial PRIMARY KEY,
    recipient_id bigint NOT NULL,
    channel_id bigint NOT NULL,
    recipient_type text NOT NULL CHECK (recipient_type IN ('user','group')),
    external_id text NOT NULL,
    audience text NOT NULL CHECK (audience IN ('internal','customer')),
    customer_id integer REFERENCES public.customers(id) ON DELETE RESTRICT,
    message_kind text NOT NULL CHECK (message_kind IN ('internal_daily_report','customer_job_update','customer_billing_notice','manual')),
    idempotency_key text NOT NULL CHECK (char_length(btrim(idempotency_key)) BETWEEN 1 AND 250),
    messages jsonb NOT NULL CHECK (CASE WHEN jsonb_typeof(messages)='array' THEN jsonb_array_length(messages) BETWEEN 1 AND 5 ELSE false END),
    retry_key uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','processing','accepted','failed','cancelled')),
    attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count>=0),
    next_attempt_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    locked_until timestamptz,
    first_attempt_at timestamptz,
    retry_deadline_at timestamptz,
    accepted_at timestamptz,
    provider_request_id text,
    last_error_code text,
    requested_by integer REFERENCES public.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(recipient_id,channel_id) REFERENCES public.line_recipients(id,channel_id) ON DELETE RESTRICT,
    UNIQUE(recipient_id,idempotency_key),
    CHECK ((audience='customer' AND customer_id IS NOT NULL) OR (audience='internal' AND customer_id IS NULL)),
    CHECK (status<>'accepted' OR accepted_at IS NOT NULL),
    CHECK (status<>'processing' OR locked_until IS NOT NULL),
    CHECK ((first_attempt_at IS NULL AND retry_deadline_at IS NULL)
        OR (first_attempt_at IS NOT NULL AND retry_deadline_at=first_attempt_at+interval '24 hours'))
);
CREATE INDEX IF NOT EXISTS line_message_jobs_due_idx ON public.line_message_jobs(next_attempt_at,id) WHERE status='queued';
CREATE INDEX IF NOT EXISTS line_message_jobs_lease_idx ON public.line_message_jobs(locked_until) WHERE status='processing';
CREATE INDEX IF NOT EXISTS line_message_jobs_customer_idx ON public.line_message_jobs(customer_id,created_at DESC) WHERE customer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS line_message_jobs_channel_idx ON public.line_message_jobs(channel_id,created_at DESC);

CREATE TABLE IF NOT EXISTS public.line_message_attempts (
    id bigserial PRIMARY KEY,
    message_job_id bigint NOT NULL REFERENCES public.line_message_jobs(id) ON DELETE RESTRICT,
    attempt_no integer NOT NULL CHECK (attempt_no>0),
    result text NOT NULL CHECK (result IN ('accepted','retryable_failure','permanent_failure','unknown')),
    http_status integer CHECK (http_status BETWEEN 100 AND 599),
    provider_request_id text,
    error_code text,
    attempted_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(message_job_id,attempt_no)
);

CREATE OR REPLACE FUNCTION public.line_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME='line_recipients' THEN
        IF (NEW.channel_id,NEW.recipient_type,NEW.external_id) IS DISTINCT FROM (OLD.channel_id,OLD.recipient_type,OLD.external_id) THEN
            RAISE EXCEPTION 'LINE recipient identity is immutable; add a new recipient' USING ERRCODE='23514';
        END IF;
        IF (NEW.audience,NEW.customer_id) IS DISTINCT FROM (OLD.audience,OLD.customer_id) THEN
            NEW.is_enabled=false;
            NEW.approved_by=NULL;
            NEW.approved_at=NULL;
        END IF;
        IF NEW.connection_status<>'active' THEN
            IF NEW.is_enabled AND NOT OLD.is_enabled THEN
                RAISE EXCEPTION 'LINE recipient is not connected' USING ERRCODE='23514';
            END IF;
            NEW.is_enabled=false;
        END IF;
    END IF;
    NEW.updated_at=CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.line_validate_subscription() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target record;
BEGIN
    IF NOT NEW.is_enabled THEN RETURN NEW; END IF;
    SELECT r.*,c.is_active AS channel_active INTO target FROM public.line_recipients r
        JOIN public.line_channels c ON c.id=r.channel_id WHERE r.id=NEW.recipient_id FOR SHARE OF r,c;
    IF NOT FOUND THEN RAISE EXCEPTION 'LINE recipient does not exist' USING ERRCODE='23503'; END IF;
    IF NOT target.is_enabled OR target.connection_status<>'active' OR NOT target.channel_active THEN
        RAISE EXCEPTION 'LINE recipient must be approved and active before enabling messages' USING ERRCODE='23514';
    END IF;
    IF (NEW.message_kind='internal_daily_report' AND target.audience<>'internal')
        OR (NEW.message_kind<>'internal_daily_report' AND target.audience<>'customer') THEN
        RAISE EXCEPTION 'LINE message type does not match recipient audience' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.line_validate_message_job() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target record;
BEGIN
    IF TG_OP='UPDATE' THEN
        IF (NEW.recipient_id,NEW.channel_id,NEW.recipient_type,NEW.external_id,NEW.audience,NEW.customer_id,
            NEW.message_kind,NEW.idempotency_key,NEW.messages,NEW.retry_key,NEW.created_at)
            IS DISTINCT FROM
            (OLD.recipient_id,OLD.channel_id,OLD.recipient_type,OLD.external_id,OLD.audience,OLD.customer_id,
            OLD.message_kind,OLD.idempotency_key,OLD.messages,OLD.retry_key,OLD.created_at) THEN
            RAISE EXCEPTION 'LINE queued message content and destination are immutable; create a new job' USING ERRCODE='23514';
        END IF;
        IF NEW.requested_by IS DISTINCT FROM OLD.requested_by AND NEW.requested_by IS NOT NULL THEN
            RAISE EXCEPTION 'LINE message actor cannot be reassigned' USING ERRCODE='23514';
        END IF;
        IF OLD.first_attempt_at IS NOT NULL AND (NEW.first_attempt_at,NEW.retry_deadline_at)
            IS DISTINCT FROM (OLD.first_attempt_at,OLD.retry_deadline_at) THEN
            RAISE EXCEPTION 'LINE first attempt time and retry deadline cannot be reset' USING ERRCODE='23514';
        END IF;
        IF OLD.status IN ('accepted','cancelled') AND NEW.status<>OLD.status THEN
            RAISE EXCEPTION 'LINE accepted or cancelled messages cannot be resent' USING ERRCODE='23514';
        END IF;
    END IF;
    IF TG_OP='INSERT' AND NEW.status<>'queued' THEN
        RAISE EXCEPTION 'LINE messages must start queued' USING ERRCODE='23514';
    END IF;
    IF TG_OP='INSERT' OR NEW.status IN ('queued','processing') THEN
        SELECT r.*,c.is_active AS channel_active INTO target FROM public.line_recipients r
            JOIN public.line_channels c ON c.id=r.channel_id WHERE r.id=NEW.recipient_id FOR SHARE OF r,c;
        IF NOT FOUND THEN RAISE EXCEPTION 'LINE recipient does not exist' USING ERRCODE='23503'; END IF;
        IF NOT target.is_enabled OR target.connection_status<>'active' OR NOT target.channel_active THEN
            RAISE EXCEPTION 'LINE recipient must be approved and active before sending' USING ERRCODE='23514';
        END IF;
        IF NEW.channel_id<>target.channel_id OR NEW.recipient_type<>target.recipient_type OR NEW.external_id<>target.external_id
            OR NEW.audience<>target.audience OR NEW.customer_id IS DISTINCT FROM target.customer_id THEN
            RAISE EXCEPTION 'LINE message recipient or customer does not match current binding' USING ERRCODE='23514';
        END IF;
        IF (NEW.message_kind='internal_daily_report' AND target.audience<>'internal')
            OR (NEW.message_kind IN ('customer_job_update','customer_billing_notice') AND target.audience<>'customer') THEN
            RAISE EXCEPTION 'LINE message type does not match recipient audience' USING ERRCODE='23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.line_suspend_recipient_messages() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME='line_channels' THEN
        IF OLD.is_active AND NOT NEW.is_active THEN
            UPDATE public.line_subscriptions SET is_enabled=false
                WHERE recipient_id IN (SELECT id FROM public.line_recipients WHERE channel_id=NEW.id) AND is_enabled;
            UPDATE public.line_message_jobs SET status='cancelled',last_error_code='CHANNEL_DISABLED'
                WHERE channel_id=NEW.id AND status='queued';
        END IF;
    ELSIF (NEW.audience,NEW.customer_id,NEW.connection_status,NEW.is_enabled)
        IS DISTINCT FROM (OLD.audience,OLD.customer_id,OLD.connection_status,OLD.is_enabled) THEN
        UPDATE public.line_subscriptions SET is_enabled=false WHERE recipient_id=NEW.id AND is_enabled;
        UPDATE public.line_message_jobs SET status='cancelled',last_error_code='RECIPIENT_BINDING_CHANGED'
            WHERE recipient_id=NEW.id AND status='queued';
    END IF;
    RETURN NEW;
END;
$$;

-- Re-running this migration preserves all records, bindings, approval and send history.
DO $$
DECLARE table_name text;
BEGIN
    FOREACH table_name IN ARRAY ARRAY['line_channels','line_recipients','line_subscriptions','line_message_jobs'] LOOP
        IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid=('public.'||table_name)::regclass AND tgname='line_touch_updated_at') THEN
            EXECUTE format('CREATE TRIGGER line_touch_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.line_touch_updated_at()',table_name);
        END IF;
    END LOOP;
    IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.line_subscriptions'::regclass AND tgname='line_validate_subscription') THEN
        CREATE TRIGGER line_validate_subscription BEFORE INSERT OR UPDATE ON public.line_subscriptions FOR EACH ROW EXECUTE FUNCTION public.line_validate_subscription();
    END IF;
    IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.line_message_jobs'::regclass AND tgname='line_validate_message_job') THEN
        CREATE TRIGGER line_validate_message_job BEFORE INSERT OR UPDATE ON public.line_message_jobs FOR EACH ROW EXECUTE FUNCTION public.line_validate_message_job();
    END IF;
    IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.line_recipients'::regclass AND tgname='line_suspend_recipient_messages') THEN
        CREATE TRIGGER line_suspend_recipient_messages AFTER UPDATE ON public.line_recipients FOR EACH ROW EXECUTE FUNCTION public.line_suspend_recipient_messages();
    END IF;
    IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.line_channels'::regclass AND tgname='line_suspend_channel_messages') THEN
        CREATE TRIGGER line_suspend_channel_messages AFTER UPDATE ON public.line_channels FOR EACH ROW EXECUTE FUNCTION public.line_suspend_recipient_messages();
    END IF;
END;
$$;

COMMENT ON TABLE public.line_channels IS 'Non-secret LINE OA channel metadata. Tokens and channel secret belong in server environment variables.';
COMMENT ON TABLE public.line_recipients IS 'User/group recipients; each recipient is unassigned, internal, or linked to one TMS customer. A customer may have many recipients.';
COMMENT ON TABLE public.line_webhook_events IS 'Verified webhook event deduplication and processing metadata. Do not store raw bodies, reply tokens or unverified events.';
COMMENT ON TABLE public.line_message_jobs IS 'Immutable outbound request snapshot and stable retry key. accepted means LINE API accepted; not proof of delivery or reading.';
COMMENT ON TABLE public.line_message_attempts IS 'Redacted attempt metadata only; no authorization headers, secrets or raw LINE responses.';

COMMIT;

-- Read-only verification. This migration does not add a bot or enable any recipient.
SELECT table_name FROM information_schema.tables WHERE table_schema='public'
    AND table_name IN ('line_channels','line_recipients','line_subscriptions','line_webhook_events','line_message_jobs','line_message_attempts')
ORDER BY table_name;
