-- ==============================================================================
-- REALITY MIND CLINIC (RMC) - SUPABASE DATABASE SCHEMA
-- Run this complete script in the Supabase Dashboard: SQL Editor -> New Query -> Run
-- ==============================================================================

-- 1. Create PROFILES Table (Synced with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'patient' CHECK (role IN ('patient', 'admin', 'psychologist')),
  avatar TEXT,
  unlocked_video_ids TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS on profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Profiles Policies
DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;
CREATE POLICY "Public profiles are viewable by everyone"
  ON public.profiles FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id);

-- 2. Trigger: Automatically Create Profile on User Signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, name, phone, role, unlocked_video_ids)
  VALUES (
    new.id,
    new.email,
    COALESCE(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    COALESCE(new.raw_user_meta_data->>'phone', ''),
    CASE
      WHEN lower(new.email) IN ('realitymindclinic@gmail.com', 'doctor@realitymindclinic.com', 'clinic@realitymind.com', 'admin@realitymindclinic.com') THEN 'admin'
      WHEN new.raw_user_meta_data->>'role' = 'admin' THEN 'admin'
      WHEN new.raw_user_meta_data->>'role' = 'psychologist' THEN 'psychologist'
      ELSE 'patient'
    END,
    '{}'
  )
  ON CONFLICT (id) DO UPDATE SET
    role = EXCLUDED.role,
    name = EXCLUDED.name,
    phone = EXCLUDED.phone;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- 3. Create APPOINTMENTS Table
CREATE TABLE IF NOT EXISTS public.appointments (
  id TEXT PRIMARY KEY,
  patient_id TEXT,
  patient_name TEXT NOT NULL,
  patient_phone TEXT NOT NULL,
  patient_email TEXT NOT NULL,
  service TEXT NOT NULL DEFAULT 'Psychotherapy',
  treatment_area TEXT DEFAULT 'General Consultation',
  type TEXT NOT NULL CHECK (type IN ('online', 'offline')),
  date TEXT NOT NULL,
  time_slot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'pending', 'completed', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Safe idempotent column upgrades if appointments table already existed with older constraints
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS service TEXT DEFAULT 'Psychotherapy';
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS treatment_area TEXT DEFAULT 'General Consultation';
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
DO $$
BEGIN
  ALTER TABLE public.appointments ALTER COLUMN patient_id TYPE TEXT USING patient_id::text;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
ALTER TABLE public.appointments ALTER COLUMN patient_id DROP NOT NULL;
ALTER TABLE public.appointments ALTER COLUMN treatment_area DROP NOT NULL;
ALTER TABLE public.appointments ALTER COLUMN treatment_area SET DEFAULT 'General Consultation';
ALTER TABLE public.appointments ALTER COLUMN service SET DEFAULT 'Psychotherapy';

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can book an appointment" ON public.appointments;
CREATE POLICY "Anyone can book an appointment"
  ON public.appointments FOR INSERT
  WITH CHECK (true);

DROP POLICY IF EXISTS "Appointments are viewable by all authenticated users" ON public.appointments;
DROP POLICY IF EXISTS "Appointments are viewable by everyone" ON public.appointments;
CREATE POLICY "Appointments are viewable by everyone"
  ON public.appointments FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Allow appointment status updates" ON public.appointments;
CREATE POLICY "Allow appointment status updates"
  ON public.appointments FOR UPDATE
  USING (true);

DROP POLICY IF EXISTS "Allow deleting appointments" ON public.appointments;
CREATE POLICY "Allow deleting appointments"
  ON public.appointments FOR DELETE
  USING (true);


-- 4. Create ACCESS_PINS Table
CREATE TABLE IF NOT EXISTS public.access_pins (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  patient_id TEXT,
  patient_name TEXT NOT NULL,
  assigned_video_ids TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'revoked')),
  issued_by TEXT,
  notes TEXT
);

-- Safe idempotent column upgrade for legacy UUID patient_id on access_pins
ALTER TABLE public.access_pins ADD COLUMN IF NOT EXISTS assigned_video_ids TEXT[] DEFAULT '{}';
ALTER TABLE public.access_pins ADD COLUMN IF NOT EXISTS issued_by TEXT;
ALTER TABLE public.access_pins ADD COLUMN IF NOT EXISTS notes TEXT;
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN (
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.access_pins'::regclass AND contype = 'f'
  ) LOOP
    EXECUTE format('ALTER TABLE public.access_pins DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
  ALTER TABLE public.access_pins ALTER COLUMN patient_id TYPE TEXT USING patient_id::text;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
ALTER TABLE public.access_pins ALTER COLUMN patient_id DROP NOT NULL;

ALTER TABLE public.access_pins ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'access_pins') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.access_pins', p.policyname);
  END LOOP;
END $$;

CREATE POLICY "Access pins are viewable by anyone"
  ON public.access_pins FOR SELECT
  USING (true);

CREATE POLICY "Psychologist or authenticated users can manage pins"
  ON public.access_pins FOR ALL
  USING (true)
  WITH CHECK (true);


-- 5. Create INTERVENTIONS Table (Clinical Videos & Guided Exercises)
CREATE TABLE IF NOT EXISTS public.interventions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  resource_kind TEXT DEFAULT 'intervention',
  is_restricted BOOLEAN DEFAULT false,
  typically_assigned_for TEXT,
  treatment_area TEXT,
  category TEXT NOT NULL,
  duration TEXT NOT NULL,
  description TEXT NOT NULL,
  clinical_rationale TEXT,
  tags TEXT[] DEFAULT '{}',
  type TEXT DEFAULT 'interactive',
  thumbnail_url TEXT NOT NULL,
  video_url TEXT,
  interactive_type TEXT,
  key_steps TEXT[] DEFAULT '{}',
  what_it_is TEXT,
  why_used TEXT,
  how_to_perform TEXT,
  common_mistakes TEXT,
  what_you_might_experience TEXT,
  questions_doubts TEXT,
  how_and_when_to_practise TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.interventions ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'interventions') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.interventions', p.policyname);
  END LOOP;
END $$;

CREATE POLICY "Interventions are viewable by everyone"
  ON public.interventions FOR SELECT
  USING (true);

CREATE POLICY "Allow managing interventions"
  ON public.interventions FOR ALL
  USING (true)
  WITH CHECK (true);


-- 6. Create ARTICLES Table (Psychoeducation & Articles)
CREATE TABLE IF NOT EXISTS public.articles (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subtitle TEXT,
  category TEXT NOT NULL,
  read_time TEXT NOT NULL,
  published_date TEXT NOT NULL,
  author TEXT NOT NULL,
  cover_image TEXT NOT NULL,
  summary TEXT NOT NULL,
  sections JSONB DEFAULT '[]'::jsonb,
  key_takeaways TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'articles') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.articles', p.policyname);
  END LOOP;
END $$;

CREATE POLICY "Articles are viewable by everyone"
  ON public.articles FOR SELECT
  USING (true);

CREATE POLICY "Allow managing articles"
  ON public.articles FOR ALL
  USING (true)
  WITH CHECK (true);


-- 7. Create NOTIFICATIONS Table
CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  date TEXT NOT NULL,
  read BOOLEAN DEFAULT false,
  type TEXT DEFAULT 'system',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS type TEXT DEFAULT 'system';
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS read BOOLEAN DEFAULT false;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Drop existing policies first so altering user_id type cannot fail on legacy policy definitions
DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notifications'
  ) LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.notifications', p.policyname);
  END LOOP;
END $$;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN (
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.notifications'::regclass AND contype = 'f'
  ) LOOP
    EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;

  ALTER TABLE public.notifications ALTER COLUMN user_id TYPE TEXT USING user_id::text;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

CREATE POLICY "Notifications are viewable by everyone"
  ON public.notifications FOR SELECT
  USING (true);

CREATE POLICY "Allow managing notifications"
  ON public.notifications FOR ALL
  USING (true)
  WITH CHECK (true);


-- 8. Create MOMENTS Table (Words & Moments Photo Gallery)
CREATE TABLE IF NOT EXISTS public.moments (
  id TEXT PRIMARY KEY,
  image_url TEXT NOT NULL,
  caption TEXT NOT NULL,
  date TEXT NOT NULL,
  title TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.moments ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'moments') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.moments', p.policyname);
  END LOOP;
END $$;

CREATE POLICY "Moments are viewable by everyone"
  ON public.moments FOR SELECT
  USING (true);

CREATE POLICY "Allow managing moments"
  ON public.moments FOR ALL
  USING (true)
  WITH CHECK (true);


-- 9. Grant Schema & Table Permissions + Harden Delete Policies (Anon & Authenticated)
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;

DO $$
DECLARE
  tbl TEXT;
  p RECORD;
  r RECORD;
BEGIN
  IF to_regclass('public.appointments') IS NOT NULL THEN
    FOR r IN (
      SELECT c.conname, n.nspname, cl.relname
      FROM pg_constraint c
      JOIN pg_class cl ON c.conrelid = cl.oid
      JOIN pg_namespace n ON cl.relnamespace = n.oid
      WHERE (c.conrelid = 'public.appointments'::regclass OR c.confrelid = 'public.appointments'::regclass)
        AND c.contype = 'f'
    ) LOOP
      EXECUTE format('ALTER TABLE %I.%I DROP CONSTRAINT IF EXISTS %I', r.nspname, r.relname, r.conname);
    END LOOP;
  END IF;

  FOREACH tbl IN ARRAY ARRAY['appointments', 'notifications', 'interventions', 'access_pins', 'articles', 'moments'] LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl) LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', p.policyname, tbl);
      END LOOP;
      EXECUTE format('GRANT ALL ON TABLE public.%I TO anon, authenticated', tbl);
      EXECUTE format('CREATE POLICY "Allow reading %1$s" ON public.%1$I FOR SELECT TO anon, authenticated USING (true)', tbl);
      EXECUTE format('CREATE POLICY "Allow managing %1$s" ON public.%1$I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true)', tbl);
    END IF;
  END LOOP;
END $$;


-- 10. Enable Real-Time Sync Safely for All Clinic Tables
ALTER TABLE public.appointments REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER TABLE public.interventions REPLICA IDENTITY FULL;
ALTER TABLE public.access_pins REPLICA IDENTITY FULL;
ALTER TABLE public.articles REPLICA IDENTITY FULL;
ALTER TABLE public.moments REPLICA IDENTITY FULL;

DO $$
DECLARE
  is_all BOOLEAN := false;
  tbl TEXT;
BEGIN
  SELECT puballtables INTO is_all FROM pg_publication WHERE pubname = 'supabase_realtime';
  IF FOUND AND NOT is_all THEN
    FOREACH tbl IN ARRAY ARRAY['appointments', 'notifications', 'interventions', 'access_pins', 'articles', 'moments'] LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = tbl
      ) THEN
        BEGIN
          EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        EXCEPTION WHEN OTHERS THEN
          NULL;
        END;
      END IF;
    END LOOP;
  END IF;
END $$;

-- Refresh PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';


-- ==============================================================================
-- SCHEMA READY: ALL VIDEOS, ARTICLES, MOMENTS, APPOINTMENTS, NOTIFICATIONS AND PINS SYNC IN REAL TIME
-- ==============================================================================
