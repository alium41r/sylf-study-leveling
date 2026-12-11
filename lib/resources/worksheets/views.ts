// What the worksheet routes answer, shared by the server module that builds them and the screens that read them.
// Types only, so client code can use them without reaching into server modules.
import type { StoredItem } from "./assemble";
import type { WorksheetRequest } from "./contracts";
import type { LayoutPage } from "./layout";

export interface WorksheetOptions {
  subject: string;
  papers: {
    component: string;
    name: string;
    chapters: {
      id: string;
      name: string;
      questions: number;
      /** Questions by the year of their sitting, so the builder can count what a year range leaves. */
      perYear: Record<number, number>;
      mastery: number | null;
      concepts: { id: string; name: string; subtopic: string; questions: number; perYear: Record<number, number> }[];
    }[];
  }[];
  /** The first and last years in the bank for the current syllabus, or null when it is empty. */
  years: [number, number] | null;
}

export interface WorksheetSummary {
  id: string;
  title: string;
  subject: string;
  template: string;
  questions: number;
  origin: string;
  createdAt: string;
}

export interface PreviewItem {
  index: number;
  partIds: string[];
  source: string;
  marks: number;
  chapter: string;
  reason: StoredItem["reason"];
}

/** One question in a worksheet's index: its printed number, its source line, and the 1-based pages its question and its mark
 *  scheme start on (no mark scheme in the questions-only template). */
export interface WorksheetIndexQuestion {
  number: string;
  source: string;
  page: number;
  scheme: number | null;
}

/** A chapter in a worksheet's index: the page its title (or first question) is on, and its questions in order. */
export interface WorksheetIndexChapter {
  name: string;
  page: number;
  questions: WorksheetIndexQuestion[];
}

export interface WorksheetDetail {
  id: string;
  title: string;
  subject: string;
  template: string;
  request: WorksheetRequest;
  summary: string;
  items: PreviewItem[];
  pages: LayoutPage[];
  /** Where each chapter, question and mark scheme starts in `pages`, for the reader's index. */
  index: WorksheetIndexChapter[];
  /** The documents the pages crop from (question papers and mark schemes) by id, with their fingerprints. */
  documents: { id: string; sha256: string }[];
  generatorVersion: number;
}
