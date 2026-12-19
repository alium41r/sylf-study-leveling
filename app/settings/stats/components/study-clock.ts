/** Pure helpers for the 24-hour study clock. No React, no Date.now(): everything is passed in. */

export interface ClockSession {
  startedAt: string;
  durationSeconds: number;
}

/** Below this much focus in the period the clock stays quiet and makes no claim. */
export const MIN_CLAIM_SECONDS = 1800;
export const BEST_WINDOW_HOURS = 3;

interface LocalParts {
  hour: number;
  minute: number;
  second: number;
  date: string;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string | undefined): Intl.DateTimeFormat {
  const key = timeZone ?? "";
  let formatter = formatters.get(key);
  if (!formatter) {
    const options: Intl.DateTimeFormatOptions = {
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    };
    try {
      formatter = new Intl.DateTimeFormat("en-US", { ...options, timeZone });
    } catch {
      formatter = new Intl.DateTimeFormat("en-US", options);
    }
    formatters.set(key, formatter);
  }
  return formatter;
}

/** Wall-clock parts for an instant in a zone. Asking Intl every time keeps DST transitions correct. */
export function localParts(ms: number, timeZone?: string): LocalParts {
  const parts = formatterFor(timeZone).formatToParts(new Date(ms));
  const read = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    hour: read("hour") % 24,
    minute: read("minute"),
    second: read("second"),
    date: `${read("year")}-${pad(read("month"))}-${pad(read("day"))}`,
  };
}

export function currentLocalHour(ms: number, timeZone?: string): number {
  return localParts(ms, timeZone).hour;
}

/**
 * Focused seconds per local hour (0-23). A session is spread across every hour it touches,
 * so one that crosses midnight credits both days' hours. Sessions are kept when their local
 * start date is on or after `sinceDate` (YYYY-MM-DD).
 */
export function hourlyFocus(sessions: ClockSession[], timeZone?: string, sinceDate?: string): number[] {
  const hours = new Array<number>(24).fill(0);
  for (const session of sessions) {
    const start = Date.parse(session.startedAt);
    const total = Math.floor(session.durationSeconds);
    if (!Number.isFinite(start) || !(total > 0)) continue;
    if (sinceDate && localParts(start, timeZone).date < sinceDate) continue;
    let cursor = start;
    let remaining = total;
    for (let guard = 0; remaining > 0 && guard < 72; guard++) {
      const p = localParts(cursor, timeZone);
      const untilNextHour = Math.max(1, 3600 - (p.minute * 60 + p.second));
      const chunk = Math.min(remaining, untilNextHour);
      hours[p.hour] += chunk;
      remaining -= chunk;
      cursor += chunk * 1000;
    }
  }
  return hours;
}

/** Best run of `span` consecutive hours (wraps past midnight). Null when nothing is focused. */
export function bestWindow(hours: number[], span = BEST_WINDOW_HOURS): { start: number; end: number; seconds: number } | null {
  let best: { start: number; seconds: number } | null = null;
  for (let start = 0; start < 24; start++) {
    let seconds = 0;
    for (let i = 0; i < span; i++) seconds += hours[(start + i) % 24] ?? 0;
    if (seconds > 0 && (!best || seconds > best.seconds)) best = { start, seconds };
  }
  return best ? { start: best.start, end: (best.start + span) % 24, seconds: best.seconds } : null;
}

export function inWindow(hour: number, window: { start: number; end: number } | null, span = BEST_WINDOW_HOURS): boolean {
  if (!window) return false;
  return (hour - window.start + 24) % 24 < span;
}

/** Locale-aware hour label ("6 PM" or "18"). Formats a fixed UTC instant, so DST never shifts it. */
export function formatHour(hour: number, locale?: string): string {
  const instant = new Date(Date.UTC(2001, 0, 1, ((hour % 24) + 24) % 24));
  return new Intl.DateTimeFormat(locale, { hour: "numeric", timeZone: "UTC" }).format(instant);
}

export function formatWindow(window: { start: number; end: number }, locale?: string): string {
  return `${formatHour(window.start, locale)}–${formatHour(window.end, locale)}`;
}
