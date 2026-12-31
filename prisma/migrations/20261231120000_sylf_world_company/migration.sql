-- ============================================================================
-- Friends in Sylf World: who may use which Realtime channel
-- ----------------------------------------------------------------------------
-- One private channel per person, "world:<userId>". Only its owner may broadcast or track presence in it; the owner and
-- their accepted, unblocked friends may read it. A browser can therefore trust the topic, never a payload, to say who is
-- speaking. The JWT is Sylf's own, whose "sub" is the integer user id (see 20260827010000_s2_policy_jwt_semantics).
-- Safe to run again, and runs on a plain PostgreSQL that has no "realtime" schema.
-- ============================================================================

-- plpgsql, so that auth.jwt() is looked up when the function runs and not when it is made.
CREATE OR REPLACE FUNCTION public.can_read_world_topic(p_topic TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  claim TEXT := COALESCE(auth.jwt() ->> 'sub', auth.jwt() ->> 'userId', '');
  viewer INT;
  owner INT;
BEGIN
  IF claim !~ '^[0-9]{1,9}$' OR COALESCE(p_topic, '') !~ '^world:[0-9]{1,9}$' THEN
    RETURN FALSE;
  END IF;
  viewer := claim::INT;
  owner := substring(p_topic FROM 7)::INT;
  -- The exact text, so that "world:007" is not a second name for person 7's channel.
  IF p_topic <> 'world:' || owner THEN
    RETURN FALSE;
  END IF;
  IF viewer = owner THEN
    RETURN TRUE;
  END IF;
  RETURN EXISTS (
      SELECT 1 FROM public."Friendship" f
      WHERE (f."userId" = viewer AND f."friendId" = owner) OR (f."userId" = owner AND f."friendId" = viewer)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public."BlockedUser" b
      WHERE (b."userId" = viewer AND b."blockedId" = owner) OR (b."userId" = owner AND b."blockedId" = viewer)
    )
    -- No privacy row reads as public, as it does in lib/privacy.ts.
    AND NOT EXISTS (
      SELECT 1 FROM public."UserPrivacy" p
      WHERE p."userId" = owner AND p."showOnlineStatus"::TEXT = 'PRIVATE'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.can_read_world_topic(TEXT) FROM PUBLIC;
DO $$ BEGIN
  -- Supabase grants new functions to anon by default, which revoking from PUBLIC does not undo.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.can_read_world_topic(TEXT) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION public.can_read_world_topic(TEXT) TO authenticated;
  END IF;
END $$;

-- Row level security is already on for realtime.messages, which Supabase owns. Only the policies are ours.
DO $do$ BEGIN
  IF to_regclass('realtime.messages') IS NULL OR to_regprocedure('realtime.topic()') IS NULL
     OR to_regprocedure('auth.jwt()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    RETURN;
  END IF;

  DROP POLICY IF EXISTS "world_company_read" ON realtime.messages;
  CREATE POLICY "world_company_read" ON realtime.messages FOR SELECT TO authenticated
    USING (extension IN ('broadcast', 'presence') AND public.can_read_world_topic(realtime.topic()));

  DROP POLICY IF EXISTS "world_company_send" ON realtime.messages;
  CREATE POLICY "world_company_send" ON realtime.messages FOR INSERT TO authenticated
    WITH CHECK (
      extension IN ('broadcast', 'presence')
      AND realtime.topic() = 'world:' || COALESCE(auth.jwt() ->> 'sub', auth.jwt() ->> 'userId')
    );

  -- Permissive policies add up, so a broad one written for some other channel would open these too. The restrictive pair
  -- holds "world:" topics to the rule above and lets every other topic through untouched.
  DROP POLICY IF EXISTS "world_company_read_only_friends" ON realtime.messages;
  CREATE POLICY "world_company_read_only_friends" ON realtime.messages AS RESTRICTIVE FOR SELECT TO authenticated
    USING (COALESCE(realtime.topic(), '') NOT LIKE 'world:%' OR public.can_read_world_topic(realtime.topic()));

  DROP POLICY IF EXISTS "world_company_send_only_owner" ON realtime.messages;
  CREATE POLICY "world_company_send_only_owner" ON realtime.messages AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK (
      COALESCE(realtime.topic(), '') NOT LIKE 'world:%'
      OR realtime.topic() = 'world:' || COALESCE(auth.jwt() ->> 'sub', auth.jwt() ->> 'userId')
    );
END $do$;
