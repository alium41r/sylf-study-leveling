/** The shapes Sylf World's story is written in. Pure data: the server checks progress with it, the interface tells it. */
import type { Bag, IslandId } from "../contracts";

/** `{name}`, `{pet}` and `{promise}` in any text stand for the person's own. */
export interface StoryLine {
  by: "sylvie" | "book" | "note";
  text: string;
  /** Things to say back. Each has its own answer, and all of them carry on. */
  replies?: readonly { say: string; answer: string }[];
}

/**
 * What a chapter asks for.
 * - "deed": something done in World, by id. The saved island says so.
 * - "study": minutes of finished study. "days": different days with at least ten minutes. "quests": Sylf quests completed with
 *   at least ten minutes of their own. "jobs": jobs finished. These count from the moment the chapter began.
 * - "echoes": echoes found, ever.
 */
export type TaskKind = "deed" | "study" | "days" | "quests" | "jobs" | "echoes";
export interface StoryTask {
  id: string;
  kind: TaskKind;
  need: number;
  label: string;
  hint: string;
  /** Where the map points. */
  at?: { island: IslandId; x?: number; z?: number };
}

export interface StoryReward { xp: number; sylph: number; bag?: Partial<Bag>; items?: readonly string[] }

export interface Chapter {
  /** 1 to 7. */
  number: number;
  title: string;
  level: number;
  /** One line for the Book's contents. */
  about: string;
  /** Told when it begins, then when everything it asks for is done. */
  open: readonly StoryLine[];
  close: readonly StoryLine[];
  tasks: readonly StoryTask[];
  /** The page as it stands while the chapter is under way, when the book has got ahead of itself. */
  draft?: string;
  /** The finished page, one paragraph each. */
  page: readonly string[];
  keepsake: { id: string; name: string; text: string };
  reward: StoryReward;
}

export interface SideQuest {
  id: string;
  title: string;
  /** On its card in the Market. */
  about: string;
  price: number;
  level: number;
  begin: string;
  tasks: readonly StoryTask[];
  end: string;
  reward: StoryReward;
}

export interface Job {
  id: string;
  title: string;
  about: string;
  level: number;
  deposit: number;
  /** Days to finish it in, counted from the moment it is taken. */
  within: number;
  tasks: readonly StoryTask[];
  /** Paid on finishing, on top of the deposit coming back. */
  reward: StoryReward;
  done: string;
}
