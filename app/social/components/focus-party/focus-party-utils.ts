import type { FocusTimerState } from "@/lib/focus-party-types";

/**
 * Formats total seconds into MM:SS (or HH:MM:SS if >= 1 hour).
 */
export function formatFocusTime(totalSeconds: number): string {
  const safeSec = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSec / 3600);
  const minutes = Math.floor((safeSec % 3600) / 60);
  const seconds = safeSec % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");

  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Returns Sylf theme badge styles for Hunter Rank.
 */
export function getRankBadgeStyles(rank?: string | null): string {
  switch (rank?.toUpperCase()) {
    case "S":
      return "border-rose-500/50 text-rose-400 bg-rose-500/10 shadow-[0_0_8px_rgba(244,63,94,0.25)]";
    case "A":
      return "border-amber-500/50 text-amber-400 bg-amber-500/10 shadow-[0_0_8px_rgba(245,158,11,0.2)]";
    case "B":
      return "border-purple-500/50 text-purple-300 bg-purple-500/10";
    case "C":
      return "border-sky-500/50 text-sky-300 bg-sky-500/10";
    case "D":
      return "border-emerald-500/50 text-emerald-300 bg-emerald-500/10";
    default:
      return "border-slate-500/40 text-slate-300 bg-slate-500/10";
  }
}

/**
 * Returns badge styling for focus timer state.
 */
export function getTimerStateBadgeStyles(state: FocusTimerState): {
  badgeClass: string;
  label: string;
  dotClass: string;
} {
  switch (state) {
    case "FOCUSING":
      return {
        badgeClass: "border-emerald-500/40 text-emerald-400 bg-emerald-500/10 shadow-[0_0_10px_rgba(16,185,129,0.2)]",
        label: "FOCUSING",
        dotClass: "bg-emerald-400 animate-pulse",
      };
    case "PAUSED":
      return {
        badgeClass: "border-amber-500/40 text-amber-300 bg-amber-500/10",
        label: "PAUSED",
        dotClass: "bg-amber-400",
      };
    case "LEFT":
      return {
        badgeClass: "border-slate-500/30 text-slate-400 bg-slate-500/10",
        label: "LEFT",
        dotClass: "bg-slate-500",
      };
    case "NOT_STARTED":
    default:
      return {
        badgeClass: "border-slate-600/30 text-slate-300 bg-slate-800/40",
        label: "NOT STARTED",
        dotClass: "bg-slate-400",
      };
  }
}

// ─── Campfire: the party's collective focus, shown as a growing fire ────────
// Purely presentational tiers derived from the session's collective seconds.
// They grant nothing; they make shared progress visible in the lobby and room.

export interface CampfireTier {
  key: "unlit" | "spark" | "kindling" | "campfire" | "bonfire" | "beacon";
  label: string;
  /** Collective seconds at which this tier begins. */
  atSeconds: number;
}

export const CAMPFIRE_TIERS: readonly CampfireTier[] = [
  { key: "unlit", label: "Unlit", atSeconds: 0 },
  { key: "spark", label: "Spark", atSeconds: 1 },
  { key: "kindling", label: "Kindling", atSeconds: 15 * 60 },
  { key: "campfire", label: "Campfire", atSeconds: 60 * 60 },
  { key: "bonfire", label: "Bonfire", atSeconds: 3 * 60 * 60 },
  { key: "beacon", label: "Beacon", atSeconds: 6 * 60 * 60 },
];

export interface CampfireProgress {
  tier: CampfireTier;
  /** Zero-based index into CAMPFIRE_TIERS. */
  level: number;
  next: CampfireTier | null;
  /** 0..1 progress from this tier toward the next; 1 at the top tier. */
  progress: number;
  secondsToNext: number;
}

export function getCampfireProgress(collectiveSeconds: number): CampfireProgress {
  const seconds = Math.max(0, Math.floor(collectiveSeconds || 0));
  let level = 0;
  for (let i = CAMPFIRE_TIERS.length - 1; i >= 0; i--) {
    if (seconds >= CAMPFIRE_TIERS[i].atSeconds) {
      level = i;
      break;
    }
  }
  const tier = CAMPFIRE_TIERS[level];
  const next = CAMPFIRE_TIERS[level + 1] ?? null;
  if (!next) return { tier, level, next: null, progress: 1, secondsToNext: 0 };
  const span = next.atSeconds - tier.atSeconds;
  return {
    tier,
    level,
    next,
    progress: span > 0 ? Math.min(1, (seconds - tier.atSeconds) / span) : 0,
    secondsToNext: Math.max(0, next.atSeconds - seconds),
  };
}

// ─── Personal session target (the lobby's "mode select") ─────────────────────
// The party session API keeps one shared session without per-member goals, so
// a member's target is a personal, device-local choice. It is never sent to
// other members and does not change how time is recorded.

export interface PartyFocusTarget {
  /** null = open session with no target length. */
  minutes: number | null;
  /** What the member is working on; optional and local. */
  label: string;
}

export const PARTY_TARGET_PRESETS: ReadonlyArray<{ minutes: number | null; label: string; hint: string }> = [
  { minutes: null, label: "Open", hint: "No target" },
  { minutes: 25, label: "25", hint: "Sprint" },
  { minutes: 50, label: "50", hint: "Deep" },
  { minutes: 90, label: "90", hint: "Marathon" },
];

const TARGET_KEY_PREFIX = "sylf:party-target:";

function safeStorage(kind: "local" | "session"): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function readPartyTarget(userId: number | null | undefined): PartyFocusTarget {
  const fallback: PartyFocusTarget = { minutes: null, label: "" };
  if (!userId) return fallback;
  try {
    const raw = safeStorage("local")?.getItem(`${TARGET_KEY_PREFIX}${userId}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PartyFocusTarget>;
    const minutes =
      typeof parsed.minutes === "number" && parsed.minutes > 0 && parsed.minutes <= 600
        ? Math.round(parsed.minutes)
        : null;
    const label = typeof parsed.label === "string" ? parsed.label.slice(0, 60) : "";
    return { minutes, label };
  } catch {
    return fallback;
  }
}

export function writePartyTarget(userId: number | null | undefined, target: PartyFocusTarget): void {
  if (!userId) return;
  try {
    safeStorage("local")?.setItem(
      `${TARGET_KEY_PREFIX}${userId}`,
      JSON.stringify({ minutes: target.minutes, label: target.label.slice(0, 60) })
    );
  } catch {
    // Storage full or blocked: the target simply is not remembered.
  }
}

// ─── Drop-in handoff: start the timer once the room opens ────────────────────
// Launching from the lobby marks the party so the room starts the member's
// timer on arrival, turning "enter room, then press start" into one action.

const AUTOSTART_KEY_PREFIX = "sylf:party-autostart:";
const AUTOSTART_TTL_MS = 2 * 60 * 1000;

export function markPartyAutostart(partyId: number): void {
  try {
    safeStorage("session")?.setItem(`${AUTOSTART_KEY_PREFIX}${partyId}`, String(Date.now()));
  } catch {
    // Without storage the member presses Start in the room instead.
  }
}

/** Returns true once if a fresh drop-in mark exists for this party, clearing it. */
export function consumePartyAutostart(partyId: number): boolean {
  const storage = safeStorage("session");
  if (!storage) return false;
  try {
    const key = `${AUTOSTART_KEY_PREFIX}${partyId}`;
    const raw = storage.getItem(key);
    if (!raw) return false;
    storage.removeItem(key);
    const markedAt = Number(raw);
    return Number.isFinite(markedAt) && Date.now() - markedAt <= AUTOSTART_TTL_MS;
  } catch {
    return false;
  }
}

/** Short duration label: 42s, 12m, 1h 05m. */
export function formatShortDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  if (s < 60) return `${s}s`;
  const minutes = Math.floor(s / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${String(minutes % 60).padStart(2, "0")}m`;
}

const PARTY_NAME_FIRST = ["Midnight", "Library", "Quiet", "Pixel", "Lantern", "Comet", "Velvet", "Iron", "Moonlit", "Turbo"];
const PARTY_NAME_SECOND = ["Grind", "Raiders", "Scholars", "Crew", "Circle", "Brigade", "Guild", "Owls", "Squad", "Collective"];

/** A friendly random party name for the lobby's name dice. */
export function rollPartyName(random: () => number = Math.random): string {
  const pick = (list: string[]) => list[Math.floor(random() * list.length) % list.length];
  return `${pick(PARTY_NAME_FIRST)} ${pick(PARTY_NAME_SECOND)}`;
}
