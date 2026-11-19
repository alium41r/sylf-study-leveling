const SUBJECT_COLOURS: Record<string, string> = {
  violet: "#8B5CF6",
  purple: "#8B5CF6",
  blue: "#3B82F6",
  green: "#10B981",
  emerald: "#10B981",
  amber: "#F59E0B",
  yellow: "#F59E0B",
  orange: "#F97316",
  red: "#EF4444",
  pink: "#EC4899",
  teal: "#14B8A6",
  cyan: "#06B6D4",
  slate: "#64748B",
};

const FALLBACK_COLOURS = ["#8B5CF6", "#3B82F6", "#10B981", "#F59E0B", "#EF4444", "#EC4899"];

/** A subject's own colour as a hex value. The server stores a name or a hex string, and a subject with neither gets a steady one from its id. */
export function subjectColour(subject: { id: number; color?: string | null }): string {
  const given = subject.color?.trim();
  if (given && /^#[0-9a-f]{6}$/i.test(given)) return given;
  if (given && SUBJECT_COLOURS[given.toLowerCase()]) return SUBJECT_COLOURS[given.toLowerCase()]!;
  return FALLBACK_COLOURS[Math.abs(subject.id) % FALLBACK_COLOURS.length]!;
}
