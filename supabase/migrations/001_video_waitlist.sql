-- biboystories Video Stories waitlist
-- Canonical copy also lives at apps/mobile/supabase/migrations/001_video_waitlist.sql
-- Apply in the Supabase SQL editor or with the Supabase CLI.
-- No login is required: anonymous clients identify themselves with the
-- x-device-id request header, which RLS matches to video_waitlist.device_id.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.video_waitlist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id TEXT UNIQUE NOT NULL,
  push_token TEXT,
  email TEXT,
  preferred_genres TEXT[],
  upvoted_story_ids TEXT[],
  platform TEXT,
  app_version TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

COMMENT ON TABLE public.video_waitlist IS
  'Anonymous Video Stories waitlist. device_id is generated on-device and stored in AsyncStorage.';
COMMENT ON COLUMN public.video_waitlist.platform IS
  'ios or android';

CREATE OR REPLACE FUNCTION public.current_device_id()
RETURNS text
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  headers json;
  header_value text;
BEGIN
  header_value := NULLIF(current_setting('request.header.x-device-id', true), '');
  IF header_value IS NOT NULL THEN
    RETURN header_value;
  END IF;

  BEGIN
    headers := current_setting('request.headers', true)::json;
    RETURN NULLIF(headers ->> 'x-device-id', '');
  EXCEPTION
    WHEN others THEN
      RETURN NULL;
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.current_device_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_device_id() TO anon, authenticated;

ALTER TABLE public.video_waitlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_waitlist FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS video_waitlist_select_own ON public.video_waitlist;
CREATE POLICY video_waitlist_select_own
  ON public.video_waitlist
  FOR SELECT
  TO anon, authenticated
  USING (device_id = public.current_device_id());

DROP POLICY IF EXISTS video_waitlist_insert_own ON public.video_waitlist;
CREATE POLICY video_waitlist_insert_own
  ON public.video_waitlist
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    device_id = public.current_device_id()
    AND char_length(device_id) >= 8
  );

DROP POLICY IF EXISTS video_waitlist_update_own ON public.video_waitlist;
CREATE POLICY video_waitlist_update_own
  ON public.video_waitlist
  FOR UPDATE
  TO anon, authenticated
  USING (device_id = public.current_device_id())
  WITH CHECK (device_id = public.current_device_id());

-- No-login unsubscribe from Settings: the same device may delete its own row.
DROP POLICY IF EXISTS video_waitlist_delete_own ON public.video_waitlist;
CREATE POLICY video_waitlist_delete_own
  ON public.video_waitlist
  FOR DELETE
  TO anon, authenticated
  USING (device_id = public.current_device_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_waitlist TO anon, authenticated;

-- Optional helper for Settings unsubscribe. Clients may also UPDATE/DELETE directly.
CREATE OR REPLACE FUNCTION public.unsubscribe_video_waitlist()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  request_device text := public.current_device_id();
BEGIN
  IF request_device IS NULL THEN
    RAISE EXCEPTION 'device id header required';
  END IF;

  UPDATE public.video_waitlist
  SET push_token = NULL,
      email = NULL
  WHERE device_id = request_device;
END;
$$;

REVOKE ALL ON FUNCTION public.unsubscribe_video_waitlist() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unsubscribe_video_waitlist() TO anon, authenticated;
