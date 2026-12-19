/** Small formatting helpers shared by the Stats page parts. */

export function duration(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(value / 3600),
    minutes = Math.floor((value % 3600) / 60),
    remainder = value % 60;
  if (hours) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes) return `${minutes}m${remainder ? ` ${remainder}s` : ""}`;
  return `${remainder}s`;
}

export function minutesLabel(minutes: number) {
  if (minutes >= 60) return duration(Math.round(minutes * 60));
  return `${Number(minutes.toFixed(1))}m`;
}

export function dayLabel(date: string, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, options);
}
