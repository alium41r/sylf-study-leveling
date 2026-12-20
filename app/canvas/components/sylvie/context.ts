// What the pieces of Sylvie's canvas presence share: the session shape and the context that carries it. Types and one hook only, so the
// dock and the layer can read it without loading the provider (her chat, layout engine and cards) until she is on the canvas.
import { createContext, useContext } from "react";
import type { SylvieQuestion, SylvieStep } from "@/lib/ai/sylvie/rich/trailers";
import type { SylvieChoices } from "@/app/components/system/chat/useSylvieChoices";
import type { Rect } from "@/lib/workspace/canvas";
import type { WorkspaceWindow } from "@/lib/workspace/windows";
import type { SylvieConsent } from "./consent";
import type { Branch } from "./connectors";
import type { CanvasCard } from "./turns";
import type { buildSylvieWorkspace } from "./workspace-context";

export interface PlacedCard extends CanvasCard {
  rect: Rect;
  moved: boolean;
  /** Not given its place yet: laid out out of sight until every card it depends on has been measured. */
  provisional: boolean;
}
export type Connection = Branch;
export interface ShareItem { window: WorkspaceWindow; label: string; shared: boolean }
export interface WorkspaceShare {
  consent: SylvieConsent;
  items: ShareItem[];
  answer(consent: "yes" | "no"): void;
  setShared(windowId: string, shared: boolean): void;
  /** What a turn would share right now (null without consent or windows). */
  collect(): ReturnType<typeof buildSylvieWorkspace>;
}

export interface SylvieCanvasSession {
  window: WorkspaceWindow;
  thread: string;
  rows: PlacedCard[][];
  connections: Connection[];
  writing: PlacedCard | null;
  working: boolean;
  /** Her status words while she works ("Thinking", "Writing", the step she is on). */
  status: string;
  failure: string;
  follow: boolean;
  setFollow(follow: boolean): void;
  reportHeight(key: string, height: number): void;
  move(key: string, x: number, y: number): void;
  hide(key: string): void;
  draft: string;
  setDraft(text: string): void;
  /** How hard she thinks and what she includes, as in her window. */
  choices: SylvieChoices;
  askAbout(title: string): void;
  askFocus: number;
  send(text: string): Promise<boolean>;
  answer(question: SylvieQuestion, words: string): Promise<boolean>;
  retry(step: SylvieStep): Promise<boolean>;
  answering: SylvieQuestion | null;
  answerInOwnWords(question: SylvieQuestion | null): void;
  stop(): void;
  backToWindow(): void;
  share: WorkspaceShare;
}


export const SylvieContext = createContext<SylvieCanvasSession | null>(null);
/** The session while Sylvie is on the canvas, or null. */
export const useSylvieCanvas = () => useContext(SylvieContext);
