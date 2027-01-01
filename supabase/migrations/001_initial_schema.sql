-- SafeRoute: initial PostgreSQL schema (Supabase or Neon).
-- Mirrors backend/app/models. Safe to run more than once.

BEGIN;

-- Stop early if an earlier version of this file (UUID ids) was already applied.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'users'
               AND column_name = 'id' AND data_type = 'uuid') THEN
    RAISE EXCEPTION 'Old UUID schema found. It does not match the backend. Back up any data, drop the old SafeRoute tables, then run this again.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.users (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    phone VARCHAR(20) UNIQUE,
    name VARCHAR(100) DEFAULT 'User',
    email VARCHAR(150),
    avatar_url VARCHAR(300),
    normal_pin VARCHAR(200),
    duress_pin VARCHAR(200),
    check_in_timeout INTEGER DEFAULT 30,
    shake_sensitivity VARCHAR(20) DEFAULT 'medium',
    voice_keyword VARCHAR(50) DEFAULT 'Help SafeRoute',
    auto_share_trips BOOLEAN DEFAULT TRUE,
    language VARCHAR(10) DEFAULT 'en',
    data_retention_days INTEGER DEFAULT 7,
    expo_push_token VARCHAR(200),
    is_volunteer BOOLEAN DEFAULT FALSE,
    volunteer_available BOOLEAN DEFAULT FALSE,
    volunteer_verified BOOLEAN DEFAULT FALSE,
    device_key_hash VARCHAR(64),
    last_lat DOUBLE PRECISION,
    last_lng DOUBLE PRECISION,
    created_at TIMESTAMP DEFAULT timezone('utc', now()),
    updated_at TIMESTAMP DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.contacts (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(150),
    relationship VARCHAR(50) DEFAULT 'Friend',
    notify_sms BOOLEAN DEFAULT TRUE,
    notify_email BOOLEAN DEFAULT TRUE,
    notify_whatsapp BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.trips (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(30) DEFAULT 'PLANNING',
    origin_name VARCHAR(200) DEFAULT 'Origin',
    origin_lat DOUBLE PRECISION NOT NULL,
    origin_lng DOUBLE PRECISION NOT NULL,
    destination_name VARCHAR(200) DEFAULT 'Destination',
    destination_lat DOUBLE PRECISION NOT NULL,
    destination_lng DOUBLE PRECISION NOT NULL,
    travel_mode VARCHAR(20) DEFAULT 'walking',
    route_type VARCHAR(20) DEFAULT 'safest',
    planned_route_geometry TEXT NOT NULL,
    planned_duration_s INTEGER DEFAULT 0,
    planned_distance_m DOUBLE PRECISION DEFAULT 0,
    safety_score DOUBLE PRECISION DEFAULT 85,
    start_time TIMESTAMP DEFAULT timezone('utc', now()),
    end_time TIMESTAMP,
    tracking_token VARCHAR(64) NOT NULL UNIQUE,
    token_expires_at TIMESTAMP NOT NULL,
    is_token_revoked BOOLEAN DEFAULT FALSE,
    battery_level INTEGER DEFAULT 100,
    current_speed DOUBLE PRECISION DEFAULT 0,
    created_at TIMESTAMP DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.location_breadcrumbs (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    trip_id VARCHAR(36) NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    speed DOUBLE PRECISION DEFAULT 0,
    battery INTEGER DEFAULT 100,
    accuracy DOUBLE PRECISION DEFAULT 5,
    created_at TIMESTAMP DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.sos_events (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    trip_id VARCHAR(36) REFERENCES trips(id) ON DELETE SET NULL,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trigger_type VARCHAR(40) NOT NULL,
    status VARCHAR(30) DEFAULT 'ACTIVE',
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    battery_level INTEGER DEFAULT 100,
    audio_url VARCHAR(500),
    photo_url VARCHAR(500),
    tracking_token VARCHAR(64) NOT NULL,
    hardware_device_id VARCHAR(100),
    created_at TIMESTAMP DEFAULT timezone('utc', now()),
    resolved_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.sos_volunteer_dispatches (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    sos_event_id VARCHAR(36) NOT NULL REFERENCES sos_events(id) ON DELETE CASCADE,
    volunteer_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status VARCHAR(30) DEFAULT 'NOTIFIED',
    distance_m DOUBLE PRECISION DEFAULT 0,
    created_at TIMESTAMP DEFAULT timezone('utc', now()),
    responded_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.incident_reports (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    category VARCHAR(50) NOT NULL,
    severity INTEGER DEFAULT 2 CHECK (severity BETWEEN 1 AND 3),
    lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
    address_label VARCHAR(200),
    description TEXT DEFAULT '',
    is_anonymous BOOLEAN DEFAULT FALSE,
    confirmations_count INTEGER DEFAULT 1,
    flags_count INTEGER DEFAULT 0,
    is_hidden BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.report_confirmations (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    report_id VARCHAR(36) NOT NULL REFERENCES incident_reports(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL,
    created_at TIMESTAMP DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.message_logs (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    recipient_phone VARCHAR(150) NOT NULL,
    channel VARCHAR(20) DEFAULT 'SMS',
    title VARCHAR(100) DEFAULT 'Alert',
    content TEXT NOT NULL,
    status VARCHAR(20) DEFAULT 'MOCKED',
    error_message TEXT,
    created_at TIMESTAMP DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.report_flags (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    report_id VARCHAR(36) NOT NULL REFERENCES incident_reports(id) ON DELETE CASCADE,
    user_id VARCHAR(36) NOT NULL,
    created_at TIMESTAMP DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.auth_codes (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    identifier VARCHAR(150) NOT NULL,
    code_hash VARCHAR(64) NOT NULL,
    attempts INTEGER DEFAULT 0,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.auth_sessions (
    id VARCHAR(36) PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id VARCHAR(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT timezone('utc', now())
);

-- Upgrade databases whose tables the backend created itself before this migration
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS email VARCHAR(150);
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS notify_email BOOLEAN DEFAULT TRUE;
ALTER TABLE public.users ALTER COLUMN email TYPE VARCHAR(150);
ALTER TABLE public.users ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE public.users ALTER COLUMN normal_pin TYPE VARCHAR(200);
ALTER TABLE public.users ALTER COLUMN duress_pin TYPE VARCHAR(200);
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS volunteer_verified BOOLEAN DEFAULT FALSE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS device_key_hash VARCHAR(64);
ALTER TABLE public.message_logs ALTER COLUMN recipient_phone TYPE VARCHAR(150);

CREATE INDEX IF NOT EXISTS ix_users_email ON public.users (email);
CREATE INDEX IF NOT EXISTS ix_contacts_user_id ON public.contacts (user_id);
CREATE INDEX IF NOT EXISTS ix_trips_user_id ON public.trips (user_id);
CREATE INDEX IF NOT EXISTS ix_trips_status ON public.trips (status);
CREATE INDEX IF NOT EXISTS ix_location_breadcrumbs_trip_id ON public.location_breadcrumbs (trip_id);
CREATE INDEX IF NOT EXISTS ix_location_breadcrumbs_created_at ON public.location_breadcrumbs (created_at);
CREATE INDEX IF NOT EXISTS ix_sos_events_user_id ON public.sos_events (user_id);
CREATE INDEX IF NOT EXISTS ix_sos_events_trip_id ON public.sos_events (trip_id);
CREATE INDEX IF NOT EXISTS ix_sos_events_status ON public.sos_events (status);
CREATE INDEX IF NOT EXISTS ix_sos_events_tracking_token ON public.sos_events (tracking_token);
CREATE INDEX IF NOT EXISTS ix_sos_volunteer_dispatches_sos_event_id ON public.sos_volunteer_dispatches (sos_event_id);
CREATE INDEX IF NOT EXISTS ix_sos_volunteer_dispatches_volunteer_id ON public.sos_volunteer_dispatches (volunteer_id);
CREATE INDEX IF NOT EXISTS ix_incident_reports_lat ON public.incident_reports (lat);
CREATE INDEX IF NOT EXISTS ix_incident_reports_lng ON public.incident_reports (lng);
CREATE INDEX IF NOT EXISTS ix_incident_reports_is_hidden ON public.incident_reports (is_hidden);
CREATE INDEX IF NOT EXISTS ix_incident_reports_created_at ON public.incident_reports (created_at);
CREATE INDEX IF NOT EXISTS ix_report_confirmations_report_id ON public.report_confirmations (report_id);
CREATE INDEX IF NOT EXISTS ix_message_logs_recipient_phone ON public.message_logs (recipient_phone);
CREATE INDEX IF NOT EXISTS ix_message_logs_created_at ON public.message_logs (created_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower ON public.users (lower(email));
CREATE INDEX IF NOT EXISTS ix_users_device_key_hash ON public.users (device_key_hash);
CREATE UNIQUE INDEX IF NOT EXISTS uq_report_confirmations_user ON public.report_confirmations (report_id, user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_report_flags_user ON public.report_flags (report_id, user_id);
CREATE INDEX IF NOT EXISTS ix_auth_codes_identifier ON public.auth_codes (identifier);
CREATE INDEX IF NOT EXISTS ix_auth_sessions_user_id ON public.auth_sessions (user_id);

-- Row Level Security: enabled with NO policies, so Supabase's public REST API
-- (anon / authenticated keys) cannot read or write any row. The FastAPI backend
-- connects as the table owner, which is not subject to RLS.
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.location_breadcrumbs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sos_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sos_volunteer_dispatches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incident_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_confirmations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_flags ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE %s FROM %I', 'public.users, public.contacts, public.trips, public.location_breadcrumbs, public.sos_events, public.sos_volunteer_dispatches, public.incident_reports, public.report_confirmations, public.message_logs, public.report_flags, public.auth_codes, public.auth_sessions', r);
    END IF;
  END LOOP;
END $$;

COMMIT;
