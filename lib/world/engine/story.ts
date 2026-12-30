/**
 * The story as it is told: which scene comes next, which line it is on and what has been heard already. Pure, so the order of
 * things can be tested without a picture. The engine draws what this says.
 */
import type { StoryScene, WorldProgress } from "../contracts";
import { ARRIVAL, CHAPTERS, RANK_PAGES } from "../story/chapters";
import { fill } from "../story/progress";
import type { StoryLine } from "../story/types";

export interface Script {
  kind: StoryScene["kind"];
  chapter: number;
  lines: readonly StoryLine[];
}
export interface Words { name: string; pet: string; promise: string }

export const arrivalScript = (): Script => ({ kind: "arrival", chapter: 1, lines: ARRIVAL });

export function openScript(chapter: number, promised: boolean): Script | null {
  const lines = CHAPTERS[chapter - 1]?.open;
  if (!lines) return null;
  // The first answers a promise just written down, so it waits for one.
  return { kind: "open", chapter, lines: chapter === 1 && !promised ? lines.slice(1) : lines };
}

export function closeScript(chapter: number): Script | null {
  const lines = CHAPTERS[chapter - 1]?.close;
  return lines ? { kind: "close", chapter, lines } : null;
}

/** What Sylvie says when the next chapter is still out of reach. */
export function waitScript(chapter: number): Script | null {
  const next = CHAPTERS[chapter - 1];
  return next ? { kind: "open", chapter, lines: [{ by: "sylvie", text: `That is all the book has for now. The next page opens at level ${next.level}. Study, and come back to me.` }] } : null;
}

/** The page written for a new rank, once the story itself is told. */
export function rankScript(rank: string): Script | null {
  const page = RANK_PAGES.find((entry) => entry.rank === rank);
  return page ? { kind: "rank", chapter: 8, lines: [{ by: "book", text: page.page }] } : null;
}

/** A chapter that has begun, is within reach and has not been introduced yet. */
export function owed(progress: Pick<WorldProgress, "chapter" | "startedAt" | "levelMet">, heard: ReadonlySet<string>): number | null {
  if (progress.startedAt === null || !progress.levelMet || progress.chapter > CHAPTERS.length) return null;
  return heard.has(`open:${progress.chapter}`) ? null : progress.chapter;
}

export interface Teller {
  /** Starts a scene. A scene already being told makes this one wait its turn. */
  play(script: Script, done?: () => void): void;
  /** On to the next line. `reply` answers a line that asks for one, and nothing else moves it on. */
  advance(reply?: number): void;
  /** Ends this scene and any waiting, running what each was to do afterwards. */
  skip(): void;
  /** Forgets everything without running anything. */
  drop(): void;
  scene(): StoryScene | null;
}

export function createTeller(words: () => Words): Teller {
  interface Told { script: Script; lines: StoryLine[]; index: number; done?: () => void }
  let queue: Told[] = [];
  const finish = (): void => {
    queue.shift()?.done?.();
  };
  return {
    play(script, done) {
      if (script.lines.length) queue.push({ script, lines: [...script.lines], index: 0, done });
      else done?.();
    },
    advance(reply) {
      const now = queue[0];
      if (!now) return;
      const line = now.lines[now.index];
      if (line.replies) {
        const answer = reply === undefined ? undefined : line.replies[reply];
        if (!answer) return;
        now.lines.splice(now.index + 1, 0, { by: "sylvie", text: answer.answer });
      }
      if (++now.index >= now.lines.length) finish();
    },
    skip() {
      // Only what was waiting when Skip was pressed; a scene started by an ending one still plays.
      for (let left = queue.length; left > 0; left--) finish();
    },
    drop() {
      queue = [];
    },
    scene() {
      const now = queue[0];
      if (!now) return null;
      const line = now.lines[now.index];
      const said = words();
      return {
        kind: now.script.kind,
        chapter: now.script.chapter,
        line: { ...line, text: fill(line.text, said), replies: line.replies?.map((reply) => ({ say: fill(reply.say, said), answer: fill(reply.answer, said) })) },
        index: now.index,
        count: now.lines.length,
        asksPromise: now.script.kind === "arrival" && now.index === now.lines.length - 1,
      };
    },
  };
}

/** What has been heard, kept on this device. Where there is no record at all, earlier chapters count as heard. */
export function createMemory(userKey: string, chapter: number, started: boolean) {
  const key = `sylf:world:told:${userKey}`;
  let heard: Set<string>;
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? "null") as unknown;
    heard = new Set(Array.isArray(stored) ? (stored as string[]) : []);
    if (!Array.isArray(stored) && started) for (let n = 1; n <= chapter; n++) heard.add(`open:${n}`);
  } catch {
    heard = new Set();
  }
  return {
    heard: heard as ReadonlySet<string>,
    tell(id: string): void {
      heard.add(id);
      try {
        localStorage.setItem(key, JSON.stringify([...heard]));
      } catch {}
    },
  };
}
