import { RANK_LADDER } from "@/lib/game-engine";
import { seeded } from "./motion";

/** The sky a scholar builds: one star for every level, always in the same place, so each level-up adds to the sky they already have. */

export interface SkyStar {
  /** Position from the center, in units of half the stage: -1..1 each way. */
  x: number;
  y: number;
  size: number;
  /** Which rank the star was earned in, 0 for E. Stars of one rank are joined as a constellation. */
  group: number;
}

/** The first level of each rank, lowest rank first. */
const RANK_STARTS = RANK_LADDER.map((rung) => rung.level).sort((a, b) => a - b);
const MAX_STARS = 240;

export function skyStars(level: number): SkyStar[] {
  const random = seeded(90210);
  const stars: SkyStar[] = [];
  const count = Math.min(MAX_STARS, Math.max(0, Math.floor(level)));
  for (let index = 0; index < count; index += 1) {
    const earnedAt = index + 1;
    const group = Math.max(0, RANK_STARTS.filter((start) => start <= earnedAt).length - 1);
    const previous = stars[index - 1];
    // Always take the same number of draws per star, whatever is kept, so star N never moves when star N+1 arrives.
    const tries = Array.from({ length: 7 }, () => ({ x: random() * 2 - 1, y: random() * 2 - 1 }));
    const size = 0.55 + random() * 0.75;
    const open = tries.filter((spot) => isOpen(spot) && stars.every((star) => Math.hypot(star.x - spot.x, star.y - spot.y) > 0.075));
    const pool = open.length > 0 ? open : tries.map(pushOut);
    // Neighbours in one constellation sit near each other, so their lines stay short.
    const spot = previous && previous.group === group ? pool.reduce((best, next) => (gap(next, previous) < gap(best, previous) ? next : best)) : pool[0];
    stars.push({ x: spot.x * 0.95, y: spot.y * 0.95, size, group });
  }
  return stars;
}

const gap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** The middle belongs to the number and the words under it. */
const isOpen = ({ x, y }: { x: number; y: number }) => Math.abs(x) > 0.5 || y < -0.62 || y > 0.86;
const pushOut = ({ x, y }: { x: number; y: number }) => (isOpen({ x, y }) ? { x, y } : { x: (x < 0 ? -1 : 1) * (0.55 + Math.abs(x) * 0.8), y });

/** Pairs of star indexes to join: neighbours of the same rank that are close enough to read as one figure. */
export function constellationLines(stars: readonly SkyStar[]): [number, number][] {
  const lines: [number, number][] = [];
  for (let index = 1; index < stars.length; index += 1) {
    if (stars[index].group === stars[index - 1].group && gap(stars[index], stars[index - 1]) < 0.62) lines.push([index - 1, index]);
  }
  return lines;
}

export interface StudyStar {
  /** 0.35..1: how bright the session falls. An hour or more is full brightness. */
  weight: number;
  /** The subject's color, when it has one. */
  color: string | null;
}

export interface StudySky { stars: StudyStar[]; sessions: number; seconds: number }

interface SessionRow { durationSeconds?: unknown; subjectColor?: unknown }

/** Recent finished sessions, newest first, as falling stars. Accepts whatever the server sent and keeps what is usable. */
export function studySky(rows: unknown, limit = 36): StudySky {
  const sky: StudySky = { stars: [], sessions: 0, seconds: 0 };
  if (!Array.isArray(rows)) return sky;
  for (const row of rows as (SessionRow | null)[]) {
    const seconds = Number(row?.durationSeconds);
    if (!Number.isFinite(seconds) || seconds < 60 || sky.stars.length >= limit) continue;
    const color = typeof row?.subjectColor === "string" && /^#[0-9a-f]{6}$/i.test(row.subjectColor) ? row.subjectColor : null;
    sky.stars.push({ weight: 0.35 + 0.65 * Math.min(1, seconds / 3600), color });
    sky.sessions += 1;
    sky.seconds += seconds;
  }
  return sky;
}

export function speakStudyTime(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes}m`;
  return minutes % 60 === 0 ? `${hours}h` : `${hours}h ${minutes % 60}m`;
}
