import { plannerRoute, readBody } from "@/lib/planner/server/http";
import { durablePlanner, requireDurablePlannerAdmission } from "@/lib/planner/v2/server/web";
import { CanonicalIntentV2Schema, PLANNER_V2_ENVELOPE } from "@/lib/planner/v2/contracts";
import { PlannerError } from "@/lib/planner/errors";
import { z } from "zod";
export const dynamic = "force-dynamic";
export function GET(req: Request) {
  return plannerRoute(req, async () => {
    throw new PlannerError(410, "PLANNER_MODES_REMOVED");
  });
}

export function POST(req: Request) {
  return plannerRoute(req, async userId => {
    requireDurablePlannerAdmission();
    const body = z.strictObject({ schemaVersion: z.literal(2), idempotencyKey: z.string().min(8).max(100), intent: CanonicalIntentV2Schema })
      .parse(await readBody(req, PLANNER_V2_ENVELOPE.serializedBytes));
    return durablePlanner().intents.create(userId, body.idempotencyKey, body.intent);
  });
}
