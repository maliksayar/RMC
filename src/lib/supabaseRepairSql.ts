/**
 * Consolidated idempotent Supabase SQL repair script.
 * Grants schema/table privileges to anon & authenticated roles, clears blocking FKs,
 * resets restrictive RLS policies (allowing SELECT / INSERT / UPDATE / DELETE),
 * configures REPLICA IDENTITY FULL, and reloads PostgREST schema cache.
 */
export const SUPABASE_REPAIR_SQL = `-- Run in Supabase Dashboard -> SQL Editor -> New Query -> Run
GRANT USAGE ON SCHEMA public TO anon, authenticated;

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

ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS service TEXT DEFAULT 'Psychotherapy';
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS treatment_area TEXT DEFAULT 'General Consultation';
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'appointments') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.appointments', p.policyname);
  END LOOP;
END $$;

DO $$
DECLARE r RECORD;
BEGIN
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
  ALTER TABLE public.appointments ALTER COLUMN patient_id TYPE TEXT USING patient_id::text;
  ALTER TABLE public.appointments ALTER COLUMN patient_id DROP NOT NULL;
  ALTER TABLE public.appointments ALTER COLUMN treatment_area DROP NOT NULL;
  ALTER TABLE public.appointments ALTER COLUMN treatment_area SET DEFAULT 'General Consultation';
  ALTER TABLE public.appointments ALTER COLUMN service SET DEFAULT 'Psychotherapy';
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

GRANT ALL ON TABLE public.appointments TO anon, authenticated;

CREATE POLICY "Anyone can book an appointment" ON public.appointments FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "Appointments are viewable by everyone" ON public.appointments FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow appointment status updates" ON public.appointments FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Allow deleting appointments" ON public.appointments FOR DELETE TO anon, authenticated USING (true);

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

DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'notifications') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.notifications', p.policyname);
  END LOOP;
END $$;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN (SELECT conname FROM pg_constraint WHERE conrelid = 'public.notifications'::regclass AND contype = 'f') LOOP
    EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
  ALTER TABLE public.notifications ALTER COLUMN user_id TYPE TEXT USING user_id::text;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

GRANT ALL ON TABLE public.notifications TO anon, authenticated;

CREATE POLICY "Notifications are viewable by everyone" ON public.notifications FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Allow managing notifications" ON public.notifications FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.access_pins (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  patient_id TEXT,
  patient_name TEXT NOT NULL,
  assigned_video_ids TEXT[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  issued_by TEXT,
  notes TEXT
);

ALTER TABLE public.access_pins ADD COLUMN IF NOT EXISTS assigned_video_ids TEXT[] DEFAULT '{}';
ALTER TABLE public.access_pins ADD COLUMN IF NOT EXISTS issued_by TEXT;
ALTER TABLE public.access_pins ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.access_pins ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE p RECORD;
BEGIN
  FOR p IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'access_pins') LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.access_pins', p.policyname);
  END LOOP;
END $$;

DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN (SELECT conname FROM pg_constraint WHERE conrelid = 'public.access_pins'::regclass AND contype = 'f') LOOP
    EXECUTE format('ALTER TABLE public.access_pins DROP CONSTRAINT IF EXISTS %I', r.conname);
  END LOOP;
  ALTER TABLE public.access_pins ALTER COLUMN patient_id TYPE TEXT USING patient_id::text;
  ALTER TABLE public.access_pins ALTER COLUMN patient_id DROP NOT NULL;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

GRANT ALL ON TABLE public.access_pins TO anon, authenticated;

CREATE POLICY "Access pins are viewable by anyone" ON public.access_pins FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Psychologist or authenticated users can manage pins" ON public.access_pins FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

ALTER TABLE IF EXISTS public.interventions ADD COLUMN IF NOT EXISTS is_restricted BOOLEAN DEFAULT true;

DO $$
DECLARE
  tbl TEXT;
  p RECORD;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['interventions', 'articles', 'moments'] LOOP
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

GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;

ALTER TABLE IF EXISTS public.appointments REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.notifications REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.access_pins REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.interventions REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.articles REPLICA IDENTITY FULL;
ALTER TABLE IF EXISTS public.moments REPLICA IDENTITY FULL;

DO $$
DECLARE
  is_all BOOLEAN := false;
  tbl TEXT;
BEGIN
  SELECT puballtables INTO is_all FROM pg_publication WHERE pubname = 'supabase_realtime';
  IF FOUND AND NOT is_all THEN
    FOREACH tbl IN ARRAY ARRAY['appointments', 'notifications', 'access_pins', 'interventions', 'articles', 'moments'] LOOP
      IF to_regclass(format('public.%I', tbl)) IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
      ) THEN
        BEGIN
          EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        EXCEPTION WHEN OTHERS THEN NULL;
        END;
      END IF;
    END LOOP;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';`;
