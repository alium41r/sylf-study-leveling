-- Phase 2 Web speed index: Message keyset pagination / latest-50 queries by conversationId and id
-- (GET /api/conversations/[id], GET /api/conversations/[id]/messages)
CREATE INDEX IF NOT EXISTS "Message_conversationId_id_idx"
  ON public."Message" ("conversationId", "id");
