// The student's choices for their messages in the website's Sylvie conversation, as in Sylf Native (`native/apps/sylf/src/shell/sylvie/
// choices.ts`): how hard she thinks, and what she should include in her replies.
//
// How hard she thinks is a browser preference (localStorage). The website keeps an Auto level, which sends nothing and leaves the choice to
// the server's router exactly as before (it thinks on hard maths and science); Native has no Auto and starts on Low. Low, Medium and High
// are sent with every message. What to include belongs to one conversation: it stays on for every message until the student clears it or
// switches conversation, and is never stored. The server checks both again against its own allowlists (`turn-options.ts`).
import type { SylvieSkill, SylvieThinking } from "../turn-options";

export type ThinkingChoice = "auto" | SylvieThinking;
export const DEFAULT_THINKING: ThinkingChoice = "auto";
export const THINKING_CHOICES: readonly { value: ThinkingChoice; label: string; detail: string }[] = [
  { value: "auto", label: "Auto", detail: "Sylvie decides. She thinks first on hard maths and science." },
  { value: "low", label: "Low", detail: "Quick answers, without thinking first." },
  { value: "medium", label: "Medium", detail: "Thinks a little before answering. A bit slower." },
  { value: "high", label: "High", detail: "Thinks hard before answering. Slowest, best for tricky problems." },
];
/** What she can include, in the order the menu lists them. The same names as the server's allowlist (`SYLVIE_SKILLS`). */
export const SKILL_CHOICES: readonly { value: SylvieSkill; label: string }[] = [
  { value: "plot", label: "Graph" },
  { value: "diagram", label: "Diagram" },
  { value: "flashcards", label: "Flashcards" },
  { value: "quiz", label: "Quiz" },
  { value: "steps", label: "Worked steps" },
  { value: "table", label: "Table" },
  { value: "chart", label: "Chart" },
  { value: "checklist", label: "Checklist" },
];
/** The most she is asked to include at once (the server allows the same). */
export const SKILL_LIMIT = 6;
export const THINKING_STORAGE_KEY = "sylf.sylvie.thinking.v1";

export const isThinkingChoice = (value: unknown): value is ThinkingChoice => THINKING_CHOICES.some((choice) => choice.value === value);
/** A stored level, or Auto for anything missing or unreadable. */
export const readThinkingChoice = (raw: unknown): ThinkingChoice => (isThinkingChoice(raw) ? raw : DEFAULT_THINKING);
/** The level a request carries: none for Auto. */
export const thinkingForRequest = (choice: ThinkingChoice): SylvieThinking | null => (choice === "auto" ? null : choice);

/** Turns one on or off; past the limit, nothing more is turned on. Always a new list. */
export function toggleSkill(skills: readonly SylvieSkill[], skill: SylvieSkill): SylvieSkill[] {
  if (!SKILL_CHOICES.some((choice) => choice.value === skill)) return [...skills];
  if (skills.includes(skill)) return skills.filter((item) => item !== skill);
  return skills.length < SKILL_LIMIT ? [...skills, skill] : [...skills];
}

/** A short summary for the button: "Graph +1 · High", or null when nothing differs from the default. */
export function choicesSummary(thinking: ThinkingChoice, skills: readonly SylvieSkill[]): string | null {
  const first = SKILL_CHOICES.find((choice) => choice.value === skills[0])?.label;
  const made = first ? `${first}${skills.length > 1 ? ` +${skills.length - 1}` : ""}` : null;
  const level = thinking === DEFAULT_THINKING ? null : THINKING_CHOICES.find((choice) => choice.value === thinking)?.label ?? null;
  return [made, level].filter(Boolean).join(" · ") || null;
}
