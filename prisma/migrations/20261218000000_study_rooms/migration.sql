-- ============================================================================
-- Study rooms: scoped Focus Parties, room chat, and a 200-member ceiling.
-- ============================================================================
-- A study room is a FocusParty with a scope:
--   PRIVATE  the original invite-only Focus Party (default, unchanged)
--   DM       one direct conversation          (conversationId)
--   GROUP    one private group conversation   (conversationId)
--   SERVER   one server study channel         (serverId + channelId)
-- Each scope has at most one active (disbandedAt IS NULL) room. Scoped rooms
-- are open to the scope's members without an invite; joining one atomically
-- leaves the user's previous active room (join_or_create_study_room).
--
-- "serverId" has no foreign key: the official server (srv-sylf-official) is not
-- a table row, and user servers (StudyServer) are created by a later migration.
--
-- The application connects as the table owner, so the new RPCs are app-only
-- (no grant to authenticated). Realtime reads FocusPartyMessage under RLS.
--
-- Rollback: DROP TABLE "FocusPartyMessage"; drop the two RPC/helper functions;
-- drop the scope columns/indexes/constraints; restore the earlier definitions of
-- check_focus_party_capacity, join_focus_party and get_focus_party_state.
-- ============================================================================

-- 1. Scope columns on FocusParty
ALTER TABLE public."FocusParty" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'PRIVATE';
ALTER TABLE public."FocusParty" ADD COLUMN IF NOT EXISTS "conversationId" INTEGER;
ALTER TABLE public."FocusParty" ADD COLUMN IF NOT EXISTS "serverId" TEXT;
ALTER TABLE public."FocusParty" ADD COLUMN IF NOT EXISTS "channelId" TEXT;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FocusParty_conversationId_fkey') THEN
    ALTER TABLE public."FocusParty"
      ADD CONSTRAINT "FocusParty_conversationId_fkey"
      FOREIGN KEY ("conversationId") REFERENCES public."Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FocusParty_kind_check') THEN
    ALTER TABLE public."FocusParty"
      ADD CONSTRAINT "FocusParty_kind_check" CHECK ("kind" IN ('PRIVATE', 'DM', 'GROUP', 'SERVER'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FocusParty_scope_check') THEN
    ALTER TABLE public."FocusParty"
      ADD CONSTRAINT "FocusParty_scope_check" CHECK (
        ("kind" = 'PRIVATE' AND "conversationId" IS NULL AND "serverId" IS NULL AND "channelId" IS NULL)
        OR ("kind" IN ('DM', 'GROUP') AND "conversationId" IS NOT NULL AND "serverId" IS NULL AND "channelId" IS NULL)
        OR ("kind" = 'SERVER' AND "conversationId" IS NULL AND "serverId" IS NOT NULL AND "channelId" IS NOT NULL)
      );
  END IF;
END $$;

-- One active room per scope
CREATE UNIQUE INDEX IF NOT EXISTS "FocusParty_active_conversation_key"
  ON public."FocusParty" ("conversationId")
  WHERE "conversationId" IS NOT NULL AND "disbandedAt" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "FocusParty_active_channel_key"
  ON public."FocusParty" ("serverId", "channelId")
  WHERE "serverId" IS NOT NULL AND "channelId" IS NOT NULL AND "disbandedAt" IS NULL;

-- 2. Capacity: 4 -> 200
CREATE OR REPLACE FUNCTION public.check_focus_party_capacity()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count INT;
BEGIN
  PERFORM 1 FROM public."FocusParty" WHERE id = NEW."partyId" FOR UPDATE;

  SELECT count(*) INTO v_count
  FROM public."FocusPartyMember"
  WHERE "partyId" = NEW."partyId";

  IF v_count >= 200 THEN
    RAISE EXCEPTION 'Party is full (maximum 200 members)' USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

-- 3. Scope authorisation helper. Returns 'OK', 'SCOPE_NOT_FOUND' or 'SCOPE_FORBIDDEN'.
CREATE OR REPLACE FUNCTION public.study_room_scope_check(
  p_user_id INT,
  p_kind TEXT,
  p_conversation_id INT,
  p_server_id TEXT,
  p_channel_id TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_group BOOLEAN;
  v_name TEXT;
  v_other INT;
  v_left_id INT;
  v_categories JSONB;
BEGIN
  IF p_kind IN ('DM', 'GROUP') THEN
    SELECT "isGroup", "name" INTO v_is_group, v_name
    FROM public."Conversation" WHERE id = p_conversation_id;
    IF NOT FOUND THEN RETURN 'SCOPE_NOT_FOUND'; END IF;

    -- Internal official-server channel conversations are not user groups
    IF v_name IS NOT NULL AND left(v_name, 13) = '__sylf_srv__:' THEN RETURN 'SCOPE_NOT_FOUND'; END IF;
    IF (p_kind = 'GROUP') <> v_is_group THEN RETURN 'SCOPE_NOT_FOUND'; END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public."ConversationParticipant"
      WHERE "conversationId" = p_conversation_id AND "userId" = p_user_id
    ) THEN
      RETURN 'SCOPE_FORBIDDEN';
    END IF;

    IF p_kind = 'DM' THEN
      FOR v_other IN
        SELECT "userId" FROM public."ConversationParticipant"
        WHERE "conversationId" = p_conversation_id AND "userId" <> p_user_id
      LOOP
        IF EXISTS (
          SELECT 1 FROM public."BlockedUser"
          WHERE ("userId" = p_user_id AND "blockedId" = v_other)
             OR ("userId" = v_other AND "blockedId" = p_user_id)
        ) THEN
          RETURN 'SCOPE_FORBIDDEN';
        END IF;
      END LOOP;
    END IF;
    RETURN 'OK';
  END IF;

  IF p_kind = 'SERVER' THEN
    IF p_server_id = 'srv-sylf-official' THEN
      -- Everyone is a member of the official server unless they opted out
      SELECT id INTO v_left_id FROM public."Conversation"
      WHERE "name" = '__sylf_srv__:left_members' AND "isGroup" = TRUE
      ORDER BY id ASC LIMIT 1;
      IF v_left_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public."ConversationParticipant"
        WHERE "conversationId" = v_left_id AND "userId" = p_user_id
      ) THEN
        RETURN 'SCOPE_FORBIDDEN';
      END IF;
      RETURN 'OK';
    END IF;

    -- User servers live in StudyServer / StudyServerMember (created by a later migration)
    IF to_regclass('public."StudyServerMember"') IS NULL OR to_regclass('public."StudyServer"') IS NULL THEN
      RETURN 'SCOPE_NOT_FOUND';
    END IF;

    SELECT "categories" INTO v_categories FROM public."StudyServer" WHERE id = p_server_id;
    IF NOT FOUND THEN RETURN 'SCOPE_NOT_FOUND'; END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public."StudyServerMember"
      WHERE "serverId" = p_server_id AND "userId" = p_user_id
    ) THEN
      RETURN 'SCOPE_FORBIDDEN';
    END IF;

    IF jsonb_typeof(v_categories) <> 'array' OR NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(v_categories) AS cat,
           jsonb_array_elements(CASE WHEN jsonb_typeof(cat -> 'channels') = 'array' THEN cat -> 'channels' ELSE '[]'::jsonb END) AS ch
      WHERE ch ->> 'id' = p_channel_id AND ch ->> 'kind' IN ('focus', 'voice')
    ) THEN
      RETURN 'SCOPE_NOT_FOUND';
    END IF;
    RETURN 'OK';
  END IF;

  RETURN 'SCOPE_NOT_FOUND';
END;
$$;

-- 4. join_focus_party: scoped rooms authorise by scope instead of an invite
CREATE OR REPLACE FUNCTION public.join_focus_party(
  p_party_id INT,
  p_user_id INT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_party RECORD;
  v_already BOOLEAN;
  v_has_invite BOOLEAN;
  v_scope_ok BOOLEAN := FALSE;
BEGIN
  -- S2 identity guard
  IF NULLIF(current_setting('request.jwt.claims', true), '') IS NOT NULL OR NULLIF(current_setting('request.jwt.claim.sub', true), '') IS NOT NULL THEN
    IF COALESCE((auth.jwt() ->> 'sub'), NULLIF(current_setting('request.jwt.claim.sub', true), ''), '') <> p_user_id::text THEN
      RAISE EXCEPTION 'S2 identity guard: caller identity does not match p_user_id' USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Row lock on user to serialize concurrent join/create requests
  PERFORM 1 FROM public."User" WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User % not found', p_user_id USING ERRCODE = '23503';
  END IF;

  SELECT * INTO v_party FROM public."FocusParty" WHERE id = p_party_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FocusParty % not found', p_party_id USING ERRCODE = '23503';
  END IF;

  IF v_party."disbandedAt" IS NOT NULL THEN
    RAISE EXCEPTION 'FocusParty % is disbanded', p_party_id USING ERRCODE = 'check_violation';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public."FocusPartyMember"
    WHERE "partyId" = p_party_id AND "userId" = p_user_id
  ) INTO v_already;

  IF v_already THEN
    RETURN jsonb_build_object('success', true, 'partyId', p_party_id, 'alreadyMember', true);
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public."FocusPartyMember" fpm
    JOIN public."FocusParty" fp ON fp.id = fpm."partyId"
    WHERE fpm."userId" = p_user_id
      AND fp."disbandedAt" IS NULL
      AND fpm."partyId" <> p_party_id
  ) THEN
    RAISE EXCEPTION 'User already belongs to an active Focus Party' USING ERRCODE = 'check_violation';
  END IF;

  IF v_party."kind" <> 'PRIVATE' THEN
    v_scope_ok := public.study_room_scope_check(
      p_user_id, v_party."kind", v_party."conversationId", v_party."serverId", v_party."channelId"
    ) = 'OK';
  END IF;

  IF NOT v_scope_ok THEN
    SELECT EXISTS (
      SELECT 1 FROM public."SessionInvite"
      WHERE "partyId" = p_party_id AND "receiverId" = p_user_id AND "status" = 'PENDING'
    ) INTO v_has_invite;

    IF NOT v_has_invite AND v_party."leaderId" <> p_user_id THEN
      RAISE EXCEPTION 'Unauthorized: user has no pending invitation to party %', p_party_id USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Insert member (also triggers capacity and single active checks)
  INSERT INTO public."FocusPartyMember" ("partyId", "userId", "joinedAt")
  VALUES (p_party_id, p_user_id, CURRENT_TIMESTAMP);

  UPDATE public."SessionInvite"
  SET "status" = 'ACCEPTED'
  WHERE "partyId" = p_party_id AND "receiverId" = p_user_id AND "status" = 'PENDING';

  RETURN jsonb_build_object(
    'success', true,
    'partyId', p_party_id,
    'userId', p_user_id
  );
END;
$$;

-- 5. join_or_create_study_room: find-or-create the room for a scope and join it
CREATE OR REPLACE FUNCTION public.join_or_create_study_room(
  p_user_id INT,
  p_kind TEXT,
  p_conversation_id INT,
  p_server_id TEXT,
  p_channel_id TEXT,
  p_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_party_id INT;
  v_current_id INT;
  v_created BOOLEAN := FALSE;
  v_status TEXT;
  v_name TEXT;
  v_convo_name TEXT;
BEGIN
  -- S2 identity guard
  IF NULLIF(current_setting('request.jwt.claims', true), '') IS NOT NULL OR NULLIF(current_setting('request.jwt.claim.sub', true), '') IS NOT NULL THEN
    IF COALESCE((auth.jwt() ->> 'sub'), NULLIF(current_setting('request.jwt.claim.sub', true), ''), '') <> p_user_id::text THEN
      RAISE EXCEPTION 'S2 identity guard: caller identity does not match p_user_id' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_kind NOT IN ('DM', 'GROUP', 'SERVER') THEN
    RAISE EXCEPTION 'STUDY_ROOM_SCOPE_NOT_FOUND: invalid kind' USING ERRCODE = 'check_violation';
  END IF;
  IF p_kind IN ('DM', 'GROUP') AND (p_conversation_id IS NULL OR p_server_id IS NOT NULL OR p_channel_id IS NOT NULL) THEN
    RAISE EXCEPTION 'STUDY_ROOM_SCOPE_NOT_FOUND: invalid conversation scope' USING ERRCODE = 'check_violation';
  END IF;
  IF p_kind = 'SERVER' AND (p_server_id IS NULL OR p_channel_id IS NULL OR p_conversation_id IS NOT NULL) THEN
    RAISE EXCEPTION 'STUDY_ROOM_SCOPE_NOT_FOUND: invalid server scope' USING ERRCODE = 'check_violation';
  END IF;

  -- Serialise this user's membership changes
  PERFORM 1 FROM public."User" WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'User % not found', p_user_id USING ERRCODE = '23503';
  END IF;

  v_status := public.study_room_scope_check(p_user_id, p_kind, p_conversation_id, p_server_id, p_channel_id);
  IF v_status = 'SCOPE_FORBIDDEN' THEN
    RAISE EXCEPTION 'STUDY_ROOM_SCOPE_FORBIDDEN: not a member of this scope' USING ERRCODE = '42501';
  ELSIF v_status <> 'OK' THEN
    RAISE EXCEPTION 'STUDY_ROOM_SCOPE_NOT_FOUND: scope not found' USING ERRCODE = '23503';
  END IF;

  -- Existing active room for the scope
  IF p_kind = 'SERVER' THEN
    SELECT id INTO v_party_id FROM public."FocusParty"
    WHERE "serverId" = p_server_id AND "channelId" = p_channel_id AND "disbandedAt" IS NULL
    FOR UPDATE;
  ELSE
    SELECT id INTO v_party_id FROM public."FocusParty"
    WHERE "conversationId" = p_conversation_id AND "disbandedAt" IS NULL
    FOR UPDATE;
  END IF;

  -- Already in it: idempotent
  IF v_party_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public."FocusPartyMember" WHERE "partyId" = v_party_id AND "userId" = p_user_id
  ) THEN
    RETURN jsonb_build_object('success', true, 'partyId', v_party_id, 'created', false);
  END IF;

  -- Leave the user's current active room first (leader transfer / disband still apply)
  SELECT fp.id INTO v_current_id
  FROM public."FocusPartyMember" fpm
  JOIN public."FocusParty" fp ON fp.id = fpm."partyId"
  WHERE fpm."userId" = p_user_id AND fp."disbandedAt" IS NULL
  LIMIT 1;

  IF v_current_id IS NOT NULL THEN
    PERFORM public.leave_focus_party(v_current_id, p_user_id);
  END IF;

  IF v_party_id IS NULL THEN
    IF p_kind = 'SERVER' THEN
      SELECT ch ->> 'name' INTO v_convo_name
      FROM public."StudyServer" s,
           jsonb_array_elements(CASE WHEN jsonb_typeof(s."categories") = 'array' THEN s."categories" ELSE '[]'::jsonb END) AS cat,
           jsonb_array_elements(CASE WHEN jsonb_typeof(cat -> 'channels') = 'array' THEN cat -> 'channels' ELSE '[]'::jsonb END) AS ch
      WHERE s.id = p_server_id AND ch ->> 'id' = p_channel_id
      LIMIT 1;
    ELSIF p_kind = 'GROUP' THEN
      SELECT "name" INTO v_convo_name FROM public."Conversation" WHERE id = p_conversation_id;
    END IF;

    v_name := SUBSTRING(COALESCE(
      NULLIF(TRIM(p_name), ''),
      NULLIF(TRIM(v_convo_name), ''),
      CASE WHEN p_kind = 'DM' THEN 'Study together' WHEN p_kind = 'GROUP' THEN 'Group study' ELSE 'Study room' END
    ) FROM 1 FOR 50);

    INSERT INTO public."FocusParty" ("name", "leaderId", "kind", "conversationId", "serverId", "channelId", "createdAt", "updatedAt")
    VALUES (
      v_name, p_user_id, p_kind,
      CASE WHEN p_kind = 'SERVER' THEN NULL ELSE p_conversation_id END,
      CASE WHEN p_kind = 'SERVER' THEN p_server_id ELSE NULL END,
      CASE WHEN p_kind = 'SERVER' THEN p_channel_id ELSE NULL END,
      CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_party_id;

    IF v_party_id IS NOT NULL THEN
      v_created := TRUE;
    ELSE
      -- Lost a creation race: join the room the other transaction made
      IF p_kind = 'SERVER' THEN
        SELECT id INTO v_party_id FROM public."FocusParty"
        WHERE "serverId" = p_server_id AND "channelId" = p_channel_id AND "disbandedAt" IS NULL
        FOR UPDATE;
      ELSE
        SELECT id INTO v_party_id FROM public."FocusParty"
        WHERE "conversationId" = p_conversation_id AND "disbandedAt" IS NULL
        FOR UPDATE;
      END IF;
      IF v_party_id IS NULL THEN
        RAISE EXCEPTION 'FocusParty not found for scope' USING ERRCODE = '23503';
      END IF;
    END IF;
  END IF;

  INSERT INTO public."FocusPartyMember" ("partyId", "userId", "joinedAt")
  VALUES (v_party_id, p_user_id, CURRENT_TIMESTAMP)
  ON CONFLICT ("partyId", "userId") DO NOTHING;

  RETURN jsonb_build_object('success', true, 'partyId', v_party_id, 'created', v_created);
END;
$$;

-- 6. get_focus_party_state: expose the scope on the party summary
CREATE OR REPLACE FUNCTION public.get_focus_party_state(
  p_party_id INT,
  p_user_id INT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_party RECORD;
  v_members JSONB;
  v_session RECORD;
  v_session_members JSONB := '[]'::jsonb;
  v_collective_seconds INT := 0;
BEGIN
  -- S2 identity guard
  IF NULLIF(current_setting('request.jwt.claims', true), '') IS NOT NULL OR NULLIF(current_setting('request.jwt.claim.sub', true), '') IS NOT NULL THEN
    IF COALESCE((auth.jwt() ->> 'sub'), NULLIF(current_setting('request.jwt.claim.sub', true), ''), '') <> p_user_id::text THEN
      RAISE EXCEPTION 'S2 identity guard: caller identity does not match p_user_id' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT * INTO v_party FROM public."FocusParty" WHERE id = p_party_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'FocusParty % not found', p_party_id USING ERRCODE = '23503';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public."FocusPartyMember"
    WHERE "partyId" = p_party_id AND "userId" = p_user_id
  ) THEN
    RAISE EXCEPTION 'User does not belong to party' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'userId', u.id,
      'username', u.username,
      'name', u.name,
      'hunterRank', u."hunterRank",
      'avatarUrl', u."avatarUrl",
      'characterConfig', u."characterConfig",
      'joinedAt', fpm."joinedAt",
      'isLeader', (u.id = v_party."leaderId")
    ) ORDER BY fpm."joinedAt" ASC
  ), '[]'::jsonb)
  INTO v_members
  FROM public."FocusPartyMember" fpm
  JOIN public."User" u ON u.id = fpm."userId"
  WHERE fpm."partyId" = p_party_id;

  SELECT * INTO v_session
  FROM public."FocusSession"
  WHERE "partyId" = p_party_id AND "endedAt" IS NULL;

  IF v_session.id IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'userId', fsm."userId",
        'timerState', fsm."timerState",
        'accumulatedSeconds', fsm."accumulatedSeconds",
        'currentStartedAt', fsm."currentStartedAt",
        'joinedAt', fsm."joinedAt",
        'leftAt', fsm."leftAt",
        'liveSeconds', (
          fsm."accumulatedSeconds" +
          CASE
            WHEN fsm."timerState" = 'FOCUSING' AND fsm."currentStartedAt" IS NOT NULL
            THEN LEAST(43200, GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - fsm."currentStartedAt"))))::int)
            ELSE 0
          END
        )
      )
    ), '[]'::jsonb),
    COALESCE(SUM(
      fsm."accumulatedSeconds" +
      CASE
        WHEN fsm."timerState" = 'FOCUSING' AND fsm."currentStartedAt" IS NOT NULL
        THEN LEAST(43200, GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - fsm."currentStartedAt"))))::int)
        ELSE 0
      END
    ), 0)::int
    INTO v_session_members, v_collective_seconds
    FROM public."FocusSessionMember" fsm
    WHERE fsm."sessionId" = v_session.id;
  END IF;

  RETURN jsonb_build_object(
    'party', jsonb_build_object(
      'id', v_party.id,
      'name', v_party.name,
      'leaderId', v_party."leaderId",
      'createdAt', v_party."createdAt",
      'updatedAt', v_party."updatedAt",
      'disbandedAt', v_party."disbandedAt",
      'kind', v_party."kind",
      'conversationId', v_party."conversationId",
      'serverId', v_party."serverId",
      'channelId', v_party."channelId"
    ),
    'members', v_members,
    'activeSession', CASE WHEN v_session.id IS NOT NULL THEN jsonb_build_object(
      'id', v_session.id,
      'startedAt', v_session."startedAt",
      'collectiveSeconds', v_collective_seconds,
      'members', v_session_members
    ) ELSE NULL END
  );
END;
$$;

-- The application connects as the owner; keep the new RPCs closed to client roles.
REVOKE ALL ON FUNCTION public.study_room_scope_check(INT, TEXT, INT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.join_or_create_study_room(INT, TEXT, INT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- 7. Room chat
CREATE TABLE IF NOT EXISTS public."FocusPartyMessage" (
  "id" SERIAL NOT NULL,
  "partyId" INTEGER NOT NULL,
  "senderId" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FocusPartyMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FocusPartyMessage_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES public."FocusParty"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FocusPartyMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES public."User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FocusPartyMessage_content_length_check" CHECK (char_length("content") BETWEEN 1 AND 1000)
);

CREATE INDEX IF NOT EXISTS "FocusPartyMessage_partyId_id_idx" ON public."FocusPartyMessage" ("partyId", "id");
CREATE INDEX IF NOT EXISTS "FocusPartyMessage_senderId_idx" ON public."FocusPartyMessage" ("senderId");

ALTER TABLE public."FocusPartyMessage" ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public."FocusPartyMessage" FROM authenticated, anon;
GRANT SELECT ON public."FocusPartyMessage" TO authenticated;

DROP POLICY IF EXISTS "focus_party_message_select" ON public."FocusPartyMessage";
CREATE POLICY "focus_party_message_select" ON public."FocusPartyMessage"
  FOR SELECT TO public
  USING (
    public.is_focus_party_member("partyId", COALESCE((auth.jwt() ->> 'sub')::bigint, (auth.jwt() ->> 'userId')::bigint, 0)::int)
  );

ALTER TABLE public."FocusPartyMessage" REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public."FocusPartyMessage";
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
