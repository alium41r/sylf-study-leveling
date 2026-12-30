import { plannerRoute, readBody } from "@/lib/planner/server/http";
import { z } from "zod";
import { durablePlanner, isDurablePlannerRequest } from "@/lib/planner/v2/server/web";
import { PLANNER_V2_ENVELOPE, DurableIdV2Schema } from "@/lib/planner/v2/contracts";
import { reject } from "@/lib/planner/v2/server/database";
import { PlannerError } from "@/lib/planner/errors";
type Context = { params: Promise<{ id: string; key: string }> };
export const dynamic = "force-dynamic";
export function GET(req: Request, ctx: Context) {
  return plannerRoute(req, async userId => {
    const { id, key } = await ctx.params;
    if (!isDurablePlannerRequest(req)) throw new PlannerError(410, "PLANNER_MODES_REMOVED");
    const attempt = await durablePlanner().attempts.read(userId, DurableIdV2Schema.parse(key));
    if (attempt.kind === "RESEARCH_ADVICE") return durablePlanner().research.readAdvice(userId, id, key);
    if (!attempt.targets.some(target => target.planId === id)) reject("REFERENCE_NOT_OWNED", "This operation does not belong to the selected plan.");
    return attempt;
  });
}
export function POST(req: Request, ctx: Context) {
  return plannerRoute(req, async userId => {
    if (!isDurablePlannerRequest(req)) throw new PlannerError(410, "PLANNER_MODES_REMOVED");
    z.strictObject({ schemaVersion: z.literal(2), action: z.literal("CANCEL") }).parse(await readBody(req, PLANNER_V2_ENVELOPE.serializedBytes));
    const { id, key } = await ctx.params; const core = durablePlanner();
    const attempt = await core.attempts.read(userId, DurableIdV2Schema.parse(key));
    if (attempt.kind === "RESEARCH_ADVICE") { await core.research.readAdvice(userId, id, key); return core.attempts.cancel(userId, key); }
    if (!attempt.targets.some(target => target.planId === id)) reject("REFERENCE_NOT_OWNED", "This operation does not belong to the selected plan.");
    return core.attempts.cancel(userId, key);
  });
}
