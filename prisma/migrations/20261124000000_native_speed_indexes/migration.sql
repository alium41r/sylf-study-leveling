-- Phase 2 Native speed indexes (proven missing in Phase 1 server audit).
-- Standard CREATE INDEX IF NOT EXISTS is used here so `prisma migrate deploy`
-- executes cleanly inside a transaction on disposable/dev/new databases.
-- On a live production database with large tables, pre-create these outside a
-- transaction using CREATE INDEX CONCURRENTLY IF NOT EXISTS before running
-- `prisma migrate deploy` so writes are never blocked.

-- 1. Quest daily/range schedule lookups (GET /api/quests, /api/calendar/month, Studio compileContext)
CREATE INDEX IF NOT EXISTS "Quest_userId_scheduledFor_createdAt_idx"
  ON public."Quest" ("userId", "scheduledFor", "createdAt");

-- 2. StudySession actualCivilDate lookups for execution-protocol v2 sessions
--    (GET /api/user/stats, /api/quests, /api/subjects, /api/friends, /api/native/home)
CREATE INDEX IF NOT EXISTS "StudySession_userId_actualCivilDate_idx"
  ON public."StudySession" ("userId", ("executionContext" ->> 'actualCivilDate'))
  WHERE "executionState" IS NOT NULL;

-- 3. XpLedger session receipt lookups (GET /api/sessions?id=X&receipt=1)
CREATE INDEX IF NOT EXISTS "XpLedger_userId_focus_sessionId_idx"
  ON public."XpLedger" ("userId", ((metadata ->> 'sessionId')::int))
  WHERE "reason" = 'FOCUS_SESSION' AND "metadata" ? 'sessionId';

-- 4. BlockedUser reverse lookup for bidirectional block checks
--    (GET /api/friends, selectedCompanionsForUsers, focus-party invites)
CREATE INDEX IF NOT EXISTS "BlockedUser_blockedId_userId_idx"
  ON public."BlockedUser" ("blockedId", "userId");

-- 5. SystemMessage notification and thread queries ordered newest-first
--    (GET /api/notifications, GET /api/system-messages?sessionId=...)
CREATE INDEX IF NOT EXISTS "SystemMessage_userId_sessionId_createdAt_idx"
  ON public."SystemMessage" ("userId", "sessionId", "createdAt" DESC);

-- 6. Message keyset pagination / latest-50 queries by conversationId and id
--    (GET /api/conversations/[id], GET /api/conversations/[id]/messages)
CREATE INDEX IF NOT EXISTS "Message_conversationId_id_idx"
  ON public."Message" ("conversationId", "id");
