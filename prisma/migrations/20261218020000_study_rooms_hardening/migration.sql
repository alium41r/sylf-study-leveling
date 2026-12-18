-- ============================================================================
-- Study rooms hardening (security review follow-up).
-- ============================================================================
--  1. Removing someone from a scope now removes them from that scope's active
--     study room (previously membership of the FocusParty outlived the scope,
--     so a kicked/left user could keep reading room chat and state):
--       StudyServerMember   AFTER DELETE  -> leave the server's rooms
--       ConversationParticipant AFTER DELETE -> leave the conversation's rooms
--       ConversationParticipant AFTER INSERT into the official "left members"
--                                           conversation -> leave official rooms
--       StudyServer         AFTER DELETE  -> disband the server's rooms
--     All go through public.leave_focus_party (via study_room_evict) so session
--     exit, leader transfer and disband stay correct.
--  2. StudyServerBan: a kick bans, so the invite code can't be used to rejoin.
--  3. disband_study_rooms(): used by the app when a study channel is deleted.
--  4. study_room_scope_check: private channels are owner/admin only.
--  5. is_study_server_member no longer executable by PUBLIC/anon.
--
-- Rollback: DROP the four triggers and their functions, DROP TABLE "StudyServerBan",
-- drop study_room_evict / disband_study_rooms, and restore study_room_scope_check
-- from 20261218000000_study_rooms and the is_study_server_member grants from
-- 20261218010000_study_servers.
-- ============================================================================

-- 1. Bans
CREATE TABLE IF NOT EXISTS public."StudyServerBan" (
  "id" SERIAL NOT NULL,
  "serverId" TEXT NOT NULL,
  "userId" INTEGER NOT NULL,
  "bannedById" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudyServerBan_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudyServerBan_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES public."StudyServer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "StudyServerBan_userId_fkey" FOREIGN KEY ("userId") REFERENCES public."User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "StudyServerBan_serverId_userId_key" ON public."StudyServerBan" ("serverId", "userId");
CREATE INDEX IF NOT EXISTS "StudyServerBan_userId_idx" ON public."StudyServerBan" ("userId");

-- App-only table: RLS on, no policies, no client grants.
ALTER TABLE public."StudyServerBan" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public."StudyServerBan" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public."StudyServerBan_id_seq" FROM PUBLIC, anon, authenticated;

-- 2. RLS helper: closed to PUBLIC/anon. `authenticated` keeps EXECUTE because the
--    StudyServerMessage SELECT policy is evaluated as the querying role.
REVOKE EXECUTE ON FUNCTION public.is_study_server_member(TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_study_server_member(TEXT, INT) TO authenticated;

-- 3. Remove one user from one room. Prefers leave_focus_party; if that refuses
--    (identity guard, user row already being deleted by a cascade, ...) falls back
--    to a direct delete with the same disband / leader-transfer outcome.
CREATE OR REPLACE FUNCTION public.study_room_evict(p_party_id INT, p_user_id INT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_leader INT;
  v_remaining INT;
  v_new_leader INT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."FocusPartyMember" WHERE "partyId" = p_party_id AND "userId" = p_user_id
  ) THEN
    RETURN;
  END IF;

  BEGIN
    PERFORM public.leave_focus_party(p_party_id, p_user_id);
  EXCEPTION WHEN OTHERS THEN
    DELETE FROM public."FocusPartyMember" WHERE "partyId" = p_party_id AND "userId" = p_user_id;

    SELECT "leaderId" INTO v_leader FROM public."FocusParty" WHERE id = p_party_id;
    SELECT count(*) INTO v_remaining FROM public."FocusPartyMember" WHERE "partyId" = p_party_id;

    IF v_remaining = 0 THEN
      UPDATE public."FocusParty"
      SET "disbandedAt" = COALESCE("disbandedAt", CURRENT_TIMESTAMP), "updatedAt" = CURRENT_TIMESTAMP
      WHERE id = p_party_id;
    ELSIF v_leader = p_user_id THEN
      SELECT "userId" INTO v_new_leader FROM public."FocusPartyMember"
      WHERE "partyId" = p_party_id ORDER BY "joinedAt" ASC, id ASC LIMIT 1;
      UPDATE public."FocusParty" SET "leaderId" = v_new_leader, "updatedAt" = CURRENT_TIMESTAMP WHERE id = p_party_id;
    END IF;
  END;
END;
$$;

-- 4. Disband a server's active rooms (all, or only those on the given channels).
CREATE OR REPLACE FUNCTION public.disband_study_rooms(p_server_id TEXT, p_channel_ids TEXT[] DEFAULT NULL)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_party INT;
  v_member INT;
  v_count INT := 0;
BEGIN
  FOR v_party IN
    SELECT id FROM public."FocusParty"
    WHERE "kind" = 'SERVER' AND "serverId" = p_server_id AND "disbandedAt" IS NULL
      AND (p_channel_ids IS NULL OR "channelId" = ANY (p_channel_ids))
  LOOP
    FOR v_member IN SELECT "userId" FROM public."FocusPartyMember" WHERE "partyId" = v_party LOOP
      PERFORM public.study_room_evict(v_party, v_member);
    END LOOP;
    -- Empty rooms are disbanded by leave_focus_party; this covers rooms that were already empty.
    UPDATE public."FocusParty"
    SET "disbandedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
    WHERE id = v_party AND "disbandedAt" IS NULL;
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

-- 5. Triggers. Eviction only deletes FocusPartyMember rows, which none of these
--    tables' triggers watch, so there is no recursion; the depth guard is a backstop.
CREATE OR REPLACE FUNCTION public.trg_study_server_member_removed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_party INT;
BEGIN
  IF pg_trigger_depth() > 8 THEN RETURN NULL; END IF;
  FOR v_party IN
    SELECT fp.id FROM public."FocusParty" fp
    JOIN public."FocusPartyMember" m ON m."partyId" = fp.id AND m."userId" = OLD."userId"
    WHERE fp."kind" = 'SERVER' AND fp."serverId" = OLD."serverId" AND fp."disbandedAt" IS NULL
  LOOP
    PERFORM public.study_room_evict(v_party, OLD."userId");
  END LOOP;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS "StudyServerMember_evict_rooms" ON public."StudyServerMember";
CREATE TRIGGER "StudyServerMember_evict_rooms"
  AFTER DELETE ON public."StudyServerMember"
  FOR EACH ROW EXECUTE FUNCTION public.trg_study_server_member_removed();

CREATE OR REPLACE FUNCTION public.trg_conversation_participant_removed()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_party INT;
BEGIN
  IF pg_trigger_depth() > 8 THEN RETURN NULL; END IF;
  FOR v_party IN
    SELECT fp.id FROM public."FocusParty" fp
    JOIN public."FocusPartyMember" m ON m."partyId" = fp.id AND m."userId" = OLD."userId"
    WHERE fp."kind" IN ('DM', 'GROUP') AND fp."conversationId" = OLD."conversationId" AND fp."disbandedAt" IS NULL
  LOOP
    PERFORM public.study_room_evict(v_party, OLD."userId");
  END LOOP;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS "ConversationParticipant_evict_rooms" ON public."ConversationParticipant";
CREATE TRIGGER "ConversationParticipant_evict_rooms"
  AFTER DELETE ON public."ConversationParticipant"
  FOR EACH ROW EXECUTE FUNCTION public.trg_conversation_participant_removed();

-- Leaving the official server = joining its hidden "left members" conversation.
CREATE OR REPLACE FUNCTION public.trg_official_server_left()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_party INT;
BEGIN
  IF pg_trigger_depth() > 8 THEN RETURN NULL; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public."Conversation"
    WHERE id = NEW."conversationId" AND "name" = '__sylf_srv__:left_members' AND "isGroup" = TRUE
  ) THEN
    RETURN NULL;
  END IF;
  FOR v_party IN
    SELECT fp.id FROM public."FocusParty" fp
    JOIN public."FocusPartyMember" m ON m."partyId" = fp.id AND m."userId" = NEW."userId"
    WHERE fp."kind" = 'SERVER' AND fp."serverId" = 'srv-sylf-official' AND fp."disbandedAt" IS NULL
  LOOP
    PERFORM public.study_room_evict(v_party, NEW."userId");
  END LOOP;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS "ConversationParticipant_official_left_rooms" ON public."ConversationParticipant";
CREATE TRIGGER "ConversationParticipant_official_left_rooms"
  AFTER INSERT ON public."ConversationParticipant"
  FOR EACH ROW EXECUTE FUNCTION public.trg_official_server_left();

CREATE OR REPLACE FUNCTION public.trg_study_server_deleted()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 8 THEN RETURN NULL; END IF;
  PERFORM public.disband_study_rooms(OLD."id", NULL);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS "StudyServer_disband_rooms" ON public."StudyServer";
CREATE TRIGGER "StudyServer_disband_rooms"
  AFTER DELETE ON public."StudyServer"
  FOR EACH ROW EXECUTE FUNCTION public.trg_study_server_deleted();

-- 6. Scope check: private channels are visible to owners/admins only.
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
  v_role TEXT;
  v_private TEXT;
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

    IF to_regclass('public."StudyServerMember"') IS NULL OR to_regclass('public."StudyServer"') IS NULL THEN
      RETURN 'SCOPE_NOT_FOUND';
    END IF;

    SELECT "categories" INTO v_categories FROM public."StudyServer" WHERE id = p_server_id;
    IF NOT FOUND THEN RETURN 'SCOPE_NOT_FOUND'; END IF;

    SELECT "role" INTO v_role FROM public."StudyServerMember"
    WHERE "serverId" = p_server_id AND "userId" = p_user_id;
    IF NOT FOUND THEN RETURN 'SCOPE_FORBIDDEN'; END IF;

    IF jsonb_typeof(v_categories) <> 'array' THEN RETURN 'SCOPE_NOT_FOUND'; END IF;

    SELECT COALESCE(ch ->> 'private', 'false') INTO v_private
    FROM jsonb_array_elements(v_categories) AS cat,
         jsonb_array_elements(CASE WHEN jsonb_typeof(cat -> 'channels') = 'array' THEN cat -> 'channels' ELSE '[]'::jsonb END) AS ch
    WHERE ch ->> 'id' = p_channel_id AND ch ->> 'kind' IN ('focus', 'voice')
    LIMIT 1;
    IF NOT FOUND THEN RETURN 'SCOPE_NOT_FOUND'; END IF;

    -- Private channels look missing to plain members
    IF v_private = 'true' AND v_role NOT IN ('owner', 'admin') THEN RETURN 'SCOPE_NOT_FOUND'; END IF;
    RETURN 'OK';
  END IF;

  RETURN 'SCOPE_NOT_FOUND';
END;
$$;

-- App-only: the application connects as the owner. Triggers run as their owner.
REVOKE ALL ON FUNCTION public.study_room_scope_check(INT, TEXT, INT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.study_room_evict(INT, INT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.disband_study_rooms(TEXT, TEXT[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_study_server_member_removed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_conversation_participant_removed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_official_server_left() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_study_server_deleted() FROM PUBLIC, anon, authenticated;
