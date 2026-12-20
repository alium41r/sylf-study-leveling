import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { readJsonBody } from "@/lib/api-validation";
import { executionTransaction } from "@/lib/execution-coordination";
import { isPlannerConflict } from "@/lib/planner/server/mutation-guards";
import { applyBulk, BulkError, bulkRequestSchema, plannerReviewMessage } from "@/lib/objectives/bulk";
import type { BulkRequest } from "@/app/goals/board/types";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" } as const;

/**
 * POST /api/objectives/bulk
 * Deletes or moves many goals and quests in one transaction. Rows the Planner
 * owns are skipped and reported; unknown or foreign ids are ignored.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });

    const parsedBody = await readJsonBody(req, { headers: NO_STORE_HEADERS });
    if (!parsedBody.ok) return parsedBody.response;
    const validation = bulkRequestSchema.safeParse(parsedBody.data);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Invalid data", message: validation.error.issues[0]?.message ?? "Check the selection and try again.", details: validation.error.format() },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const result = await executionTransaction(session.userId, tx => applyBulk(tx, session.userId, validation.data as BulkRequest));
    return NextResponse.json(result, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof BulkError) {
      return NextResponse.json({ error: error.code, message: error.message }, { status: error.status, headers: NO_STORE_HEADERS });
    }
    if (isPlannerConflict(error)) {
      return NextResponse.json({ error: "PLANNER_REVIEW_REQUIRED", message: plannerReviewMessage }, { status: 409, headers: NO_STORE_HEADERS });
    }
    console.error("Failed to apply bulk objectives change:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
