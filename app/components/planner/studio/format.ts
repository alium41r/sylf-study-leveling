import {
  addDays,
  blockMinutes,
  calibratedEstimate,
  clockLabel,
  dayLabel,
  diffDays,
  formatMinutes,
  parseCommand,
  parseTopicCommand,
  type Block,
  type Confidence,
  type PlanPreset,
  type PlanningSnapshot,
  type Syllabus,
  type UnitCoverageState,
  type WorkItem,
  type WorkModel,
} from "@/lib/planner/kernel";
import type { StudioState } from "@/lib/planner/studio-client";

export type PresetChoice = PlanPreset | "auto";

export const PRESET_ORDER: PresetChoice[] = [
  "auto",
  "exam",
  "course",
  "mastery",
  "skill",
  "reading",
  "assignment",
];

export const PRESET_META: Record<
  PresetChoice,
  { label: string; short: string; due: string; detail: string; placeholder: string }
> = {
  auto: {
    label: "Auto",
    short: "Auto",
    due: "Deadline",
    detail: "Sylf picks the best study path automatically.",
    placeholder: "Subject or exam (e.g. A-Level Physics Paper 2)",
  },
  exam: {
    label: "Exam",
    short: "Exam",
    due: "Exam date",
    detail: "Topics, spaced practice, mixed reviews, and timed past papers.",
    placeholder: "e.g. CAIE A-Level Physics Paper 2",
  },
  course: {
    label: "Whole course",
    short: "Course",
    due: "End date",
    detail: "Learn each topic in order with spaced recall and checkpoints.",
    placeholder: "e.g. Thermodynamics (MECH 2210)",
  },
  mastery: {
    label: "Topic mastery",
    short: "Mastery",
    due: "Target date",
    detail: "Break one tough topic into parts with widening recall checks.",
    placeholder: "e.g. Integration by parts",
  },
  skill: {
    label: "Skill",
    short: "Skill",
    due: "Target date",
    detail: "Steady weekly stages with lessons, practice, and milestones.",
    placeholder: "e.g. Conversational Spanish",
  },
  reading: {
    label: "Reading",
    short: "Reading",
    due: "Finish by",
    detail: "Chapters paced across your week with written recaps.",
    placeholder: "e.g. Crime and Punishment",
  },
  assignment: {
    label: "Assignment",
    short: "Assignment",
    due: "Due date",
    detail: "Research, drafting, and revision sized to the real workload.",
    placeholder: "e.g. History essay: causes of WW1, 2,000 words",
  },
};

export const UNIT_WORD: Record<PlanPreset, [string, string]> = {
  exam: ["topic", "Topics"],
  course: ["topic", "Topics"],
  mastery: ["part", "Parts"],
  skill: ["stage", "Stages"],
  reading: ["part", "Parts"],
  assignment: ["part", "Parts"],
};

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  weak: "Weak",
  okay: "Okay",
  strong: "Strong",
};

export const COVERAGE_LABELS: Record<UnitCoverageState, string> = {
  practiced: "Practiced",
  reinforced: "Reviewed",
  scheduled: "Scheduled",
  unscheduled: "Later",
};

export const SYLLABUS_SOURCE_LABEL: Record<Syllabus["source"], string> = {
  catalog: "Sylf syllabus catalog",
  model: "Mapped by Sylvie",
  student: "Your topic list",
  subject: "Your Sylf syllabus",
};

export const DATE_PRESETS = [
  { days: 14, label: "2 weeks" },
  { days: 30, label: "1 month" },
  { days: 91, label: "3 months" },
  { days: 182, label: "6 months" },
] as const;

export function relativeDay(date: string, today: string): string {
  const d = diffDays(date, today);
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d === -1) return "Yesterday";
  if (d > 1 && d < 7) return `In ${d} days`;
  if (d < -1) return `${Math.abs(d)}d ago`;
  return dayLabel(date);
}

export function sessionLabel(item: WorkItem): string {
  switch (item.details?.role) {
    case "revise":
      return "Revision";
    case "learn":
      return "Study";
    case "practise":
      return "Practice";
    case "mixed":
      return "Mixed review";
    case "recall":
      return "Recall";
    case "checkpoint":
      return "Checkpoint";
    case "paper":
      return "Timed paper";
    case "corrections":
      return "Corrections";
    case "weak":
      return "Weak spots";
    case "final":
      return "Final review";
    case "lesson":
      return "Lesson";
    case "milestone":
      return "Milestone";
    case "read":
      return "Reading";
    default:
      return item.kind === "practice"
        ? "Practice"
        : item.kind === "review"
          ? "Review"
          : item.kind === "produce"
            ? "Work"
            : "Study";
  }
}

export function estimateText(item: WorkItem, snapshot: PlanningSnapshot): string {
  const [p50] = calibratedEstimate(item, snapshot.calibration);
  return formatMinutes(p50);
}

export function goalProgress(
  model: WorkModel,
  snapshot: PlanningSnapshot,
  goalKey: string
) {
  const items = model.items.filter(
    (i) => i.goal === goalKey && i.status !== "dropped"
  );
  let total = 0;
  let done = 0;
  let finished = 0;
  for (const item of items) {
    const [p50] = calibratedEstimate(item, snapshot.calibration);
    total += p50;
    if (item.status === "done") {
      done += p50;
      finished++;
    } else {
      done += Math.min(p50, item.done);
    }
  }
  return { total, done, finished, items: items.length };
}

export function agendaForGoal(
  model: WorkModel,
  goalKey: string,
  blocks: readonly Block[]
): { date: string; blocks: Block[] }[] {
  const own = new Set(
    model.items.filter((i) => i.goal === goalKey).map((i) => i.key)
  );
  const byDate = new Map<string, Block[]>();
  for (const b of blocks) {
    if (!own.has(b.item) || b.state === "skipped") continue;
    const list = byDate.get(b.date) ?? [];
    list.push(b);
    byDate.set(b.date, list);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, list]) => ({
      date,
      blocks: list.sort((a, b) => a.start - b.start),
    }));
}

export function isQuestionText(text: string): boolean {
  const t = text.trim();
  return (
    t.endsWith("?") ||
    /^(?:am i|how|what|when|why|which|where|can i|will i|do i)\b/i.test(t)
  );
}

export function interpretCommand(
  text: string,
  state: StudioState
): { text: string; fast: boolean } | null {
  const trimmed = text.trim();
  if (trimmed.length < 3) return null;
  const topical = parseTopicCommand(trimmed, state.model);
  if (topical) return { text: topical.interpretation, fast: true };
  if (isQuestionText(trimmed)) {
    return { text: "Question · answered from your plan", fast: false };
  }
  const parsed = parseCommand(trimmed, state.snapshot, state.model, {
    subjectRef: (id) => `S${id}`,
    goalRef: (key) => key,
  });
  if (parsed) {
    return {
      text: parsed.interpretation,
      fast: parsed.confident && !parsed.decompose.length,
    };
  }
  return {
    text: state.readiness.ai
      ? "Ask the planner"
      : "Try a quick phrasing like the chips below",
    fast: false,
  };
}

export function hostOfUrl(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export { addDays, blockMinutes, clockLabel, dayLabel, diffDays, formatMinutes };
