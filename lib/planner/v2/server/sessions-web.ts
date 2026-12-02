import "server-only";
import { getApplicationPool } from "../../../prisma";
import { PlannerDatabase } from "./database";
import { SessionService } from "./sessions";

/**
 * Lean entry point for timer/session routes (`/api/sessions`, `/api/quests/[id]`).
 * Avoids pulling Planner V2 AI/LLM/research/OCR/assistant modules into hot
 * serverless route cold starts while sharing the exact same pool and SessionService.
 */
export function durableSessions(): SessionService {
  return new SessionService(new PlannerDatabase(getApplicationPool()));
}
