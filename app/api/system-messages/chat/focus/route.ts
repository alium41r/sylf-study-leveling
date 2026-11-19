import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth-server";
import { parseFocusContextInput, resolveFocusContext, toFocusStudyPreview } from "@/lib/ai/sylvie/focus-context";

export async function GET(request: NextRequest) {
  const session = await getSession(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const keys = ["questId", "subjectId", "goalId"] as const;
  const values = keys.flatMap((key) => {
    const raw = request.nextUrl.searchParams.get(key);
    return raw === null ? [] : [[key, Number(raw)]];
  });
  const parsed = parseFocusContextInput(Object.fromEntries(values));
  if (!parsed || (!parsed.questId && !parsed.subjectId && !parsed.goalId)) {
    return NextResponse.json({ error: "Invalid study selection." }, { status: 400 });
  }
  const resolved = await resolveFocusContext(session.userId, parsed);
  const reference = toFocusStudyPreview(resolved);
  return reference
    ? NextResponse.json({ reference }, { headers: { "Cache-Control": "private, no-store" } })
    : NextResponse.json({ error: "Study context unavailable." }, { status: 404 });
}
