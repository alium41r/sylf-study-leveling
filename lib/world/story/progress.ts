/**
 * How far along each task is. Pure, and shared: the server decides with it from what it has recorded and the saved island,
 * and the interface adds what has been done since the last save.
 */
import type { TaskProgress, WorldDoc, WorldProgress } from "../contracts";
import { CHAPTERS } from "./chapters";
import type { StoryTask } from "./types";

/** Every deed an island may record: what the chapters ask for, and the older first steps. */
export const DEEDS: ReadonlySet<string> = new Set([
  ...CHAPTERS.flatMap((chapter) => chapter.tasks.filter((task) => task.kind === "deed").map((task) => task.id)),
  "golden-tree", "cross-home", "open-build", "place-something", "starter-cottage", "glide", "find-echo", "visit-library",
]);

/** Ids that have been renamed, as older saves still spell them. */
export const RENAMED_DEEDS: Readonly<Record<string, string>> = { "greet-dragon": "greet-pet" };

type Island = Pick<WorldDoc, "guide" | "promise" | "letter">;

/** The deeds an island shows. Writing a promise or a letter is shown by the words themselves. */
export function deedsOf(doc: Island): Set<string> {
  const deeds = new Set(doc.guide);
  for (const id of ["promise", "letter"] as const) {
    if (doc[id]) deeds.add(id);
    else deeds.delete(id);
  }
  return deeds;
}

/** What has been done. The counts are from whenever the thing asking for them began. */
export interface TaskFacts {
  deeds: ReadonlySet<string>;
  echoes: number;
  studyMinutes: number;
  days: number;
  quests: number;
  jobs: number;
}

export function tasksOf(tasks: readonly StoryTask[], facts: TaskFacts): TaskProgress[] {
  const counts = { study: facts.studyMinutes, days: facts.days, quests: facts.quests, jobs: facts.jobs, echoes: facts.echoes };
  return tasks.map(({ id, kind, need }) => {
    const have = kind === "deed" ? (facts.deeds.has(id) ? need : 0) : Math.floor(counts[kind]);
    return { id, need, have: Math.max(0, Math.min(need, have)) };
  });
}

export const allDone = (tasks: readonly TaskProgress[]): boolean => tasks.every((task) => task.have >= task.need);

/** The current chapter's tasks, with deeds and echoes taken from the island as it is now. Empty once the story is told. */
export function liveTasks(progress: Pick<WorldProgress, "chapter" | "tasks">, doc: Island & Pick<WorldDoc, "echoes">): TaskProgress[] {
  const chapter = CHAPTERS[progress.chapter - 1];
  if (!chapter) return [];
  const live = tasksOf(chapter.tasks, { deeds: deedsOf(doc), echoes: doc.echoes.length, studyMinutes: 0, days: 0, quests: 0, jobs: 0 });
  return live.map((task) => ({ ...task, have: Math.max(task.have, progress.tasks.find((counted) => counted.id === task.id)?.have ?? 0) }));
}

/**
 * Puts the person's own words into a line of the story. Their words are never read as placeholders themselves. A promise
 * written without a full stop gets one where another sentence follows it.
 */
export function fill(text: string, words: { name: string; pet: string; promise: string }): string {
  return text.replace(/\{(name|pet|promise)\}/g, (match, key: keyof typeof words, at: number) => {
    const word = words[key].trim();
    const goesOn = key === "promise" && /^ [A-Z]/.test(text.slice(at + match.length));
    return goesOn && word && !/[.!?…]["'”’)]*$/.test(word) ? `${word}.` : word;
  });
}
