/** World waits while a study session is running, because time in World never counts as study. */
interface LocalSession {
  paused: boolean;
  /** When this device last wrote the timer snapshot. */
  updatedAt: number;
  subjectId: string | null;
  questId: string | null;
}

// The same horizon Sylf uses to stop believing an old session is still running (lib/session-math.ts).
const ABANDONED_MS = 12 * 3600_000;

export function studyBlock(local: LocalSession | null, serverStartedAt: string | null | undefined, now: number): { href: string } | null {
  if (local && !local.paused && now - local.updatedAt < ABANDONED_MS) {
    const query = new URLSearchParams();
    if (local.subjectId) query.set("subjectId", local.subjectId);
    if (local.questId) query.set("questId", local.questId);
    const text = query.toString();
    return { href: text ? `/focus?${text}` : "/focus" };
  }
  return serverStartedAt ? { href: "/timer" } : null;
}
