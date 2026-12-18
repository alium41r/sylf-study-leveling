-- Real, multi-user study servers (previously localStorage-only).
-- StudyServer / StudyServerMember / StudyServerMessage. The API (app/api/servers/**) is the writer;
-- RLS is enabled so only a member's Supabase Realtime token can read messages.

CREATE TABLE "StudyServer" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "icon" TEXT,
  "accentHex" TEXT,
  "description" TEXT,
  "ownerId" INTEGER NOT NULL,
  "inviteCode" TEXT NOT NULL,
  "categories" JSONB NOT NULL DEFAULT '[]',
  "roles" JSONB NOT NULL DEFAULT '[]',
  "nicknames" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudyServer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StudyServerMember" (
  "id" SERIAL NOT NULL,
  "serverId" TEXT NOT NULL,
  "userId" INTEGER NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'member',
  "nickname" TEXT,
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudyServerMember_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudyServerMember_role_check" CHECK ("role" IN ('owner', 'admin', 'member'))
);

CREATE TABLE "StudyServerMessage" (
  "id" SERIAL NOT NULL,
  "serverId" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "senderId" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "replyToId" INTEGER,
  "editedAt" TIMESTAMP(3),
  "deletedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudyServerMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StudyServerMessage_content_check" CHECK (char_length("content") BETWEEN 1 AND 2000)
);

CREATE UNIQUE INDEX "StudyServer_inviteCode_key" ON "StudyServer"("inviteCode");
CREATE INDEX "StudyServer_ownerId_idx" ON "StudyServer"("ownerId");
CREATE UNIQUE INDEX "StudyServerMember_serverId_userId_key" ON "StudyServerMember"("serverId", "userId");
CREATE INDEX "StudyServerMember_userId_idx" ON "StudyServerMember"("userId");
CREATE INDEX "StudyServerMessage_serverId_channelId_id_idx" ON "StudyServerMessage"("serverId", "channelId", "id");

ALTER TABLE "StudyServer" ADD CONSTRAINT "StudyServer_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudyServerMember" ADD CONSTRAINT "StudyServerMember_serverId_fkey"
  FOREIGN KEY ("serverId") REFERENCES "StudyServer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudyServerMember" ADD CONSTRAINT "StudyServerMember_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudyServerMessage" ADD CONSTRAINT "StudyServerMessage_serverId_fkey"
  FOREIGN KEY ("serverId") REFERENCES "StudyServer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudyServerMessage" ADD CONSTRAINT "StudyServerMessage_senderId_fkey"
  FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Membership check usable inside RLS without recursing into the member table's own policy.
CREATE OR REPLACE FUNCTION public.is_study_server_member(p_server_id TEXT, p_user_id INT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public."StudyServerMember" m
    WHERE m."serverId" = p_server_id AND m."userId" = p_user_id
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_study_server_member(TEXT, INT) TO authenticated;

ALTER TABLE public."StudyServer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."StudyServerMember" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."StudyServerMessage" ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public."StudyServerMessage" TO authenticated;

-- Members read their server's messages (used by Realtime; writes go through the API with the service role).
DROP POLICY IF EXISTS "study_server_message_select" ON public."StudyServerMessage";
CREATE POLICY "study_server_message_select" ON public."StudyServerMessage"
  FOR SELECT TO authenticated
  USING (
    public.is_study_server_member("serverId", COALESCE((auth.jwt() ->> 'sub')::bigint, (auth.jwt() ->> 'userId')::bigint, 0)::int)
  );

ALTER TABLE public."StudyServerMessage" REPLICA IDENTITY FULL;

-- The publication exists on Supabase; a plain PostgreSQL database may not have one.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public."StudyServerMessage";
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
