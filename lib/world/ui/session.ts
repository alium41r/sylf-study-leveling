/** The study session already under way, if there is one, and whether a desk in World can carry it on. */
interface LocalSession {
  paused: boolean;
  /** When this device last wrote the timer snapshot. */
  updatedAt: number;
  subjectId: string | null;
  questId: string | null;
}

export interface OpenSession {
  href: string;
  /** Kept on this device, so a desk picks it up where it is. */
  here: boolean;
}

// The same horizon Sylf uses to stop believing an old session is still running (lib/session-math.ts).
const ABANDONED_MS = 12 * 3600_000;

export function openSession(local: LocalSession | null, serverStartedAt: string | null | undefined, now: number): OpenSession | null {
  if (local && now - local.updatedAt < ABANDONED_MS) {
    // A paused session waits for as long as it likes. The server's own note of it says nothing more.
    if (local.paused) return null;
    const query = new URLSearchParams();
    if (local.subjectId) query.set("subjectId", local.subjectId);
    if (local.questId) query.set("questId", local.questId);
    const text = query.toString();
    return { href: text ? `/focus?${text}` : "/focus", here: true };
  }
  return serverStartedAt ? { href: "/timer", here: false } : null;
}
