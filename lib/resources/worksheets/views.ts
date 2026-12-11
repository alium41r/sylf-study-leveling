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
    chapters: { id: string; name: string; questions: number; mastery: number | null; concepts: { id: string; name: string; subtopic: string; questions: number }[] }[];
  }[];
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

export interface WorksheetDetail {
  id: string;
  title: string;
  subject: string;
  template: string;
  request: WorksheetRequest;
  summary: string;
  items: PreviewItem[];
  pages: LayoutPage[];
  /** The documents the pages crop from (question papers and mark schemes) by id, with their fingerprints. */
  documents: { id: string; sha256: string }[];
  generatorVersion: number;
}
