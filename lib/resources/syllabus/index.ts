// Every subject's chapter and concept tree, and lookups over them. Pure: shared by the worksheet engine, the builder, the
// tagging scripts and Sylf Native.
import { SYLLABUS_9231 } from "./9231";
import { SYLLABUS_9618 } from "./9618";
import type { SubjectSyllabus, SyllabusChapter, SyllabusConcept, SyllabusPaper, SyllabusSubtopic } from "./types";

export type { SubjectSyllabus, SyllabusChapter, SyllabusConcept, SyllabusPaper, SyllabusSubtopic } from "./types";

/** Subjects whose trees are written so far. A subject without one offers no worksheets yet. */
export const SYLLABI: Readonly<Record<string, SubjectSyllabus>> = { "9231": SYLLABUS_9231, "9618": SYLLABUS_9618 };

export const subjectSyllabus = (code: string): SubjectSyllabus | null => SYLLABI[code] ?? null;

export const syllabusPaper = (code: string, component: string): SyllabusPaper | null =>
  subjectSyllabus(code)?.papers.find((p) => p.component === component) ?? null;

export interface ConceptPlace {
  concept: SyllabusConcept;
  subtopic: SyllabusSubtopic;
  chapter: SyllabusChapter;
}

const index = new Map<string, ConceptPlace>();
const chapters = new Map<string, SyllabusChapter>();
for (const syllabus of Object.values(SYLLABI)) {
  for (const paper of syllabus.papers) {
    for (const chapter of paper.chapters) {
      chapters.set(chapter.id, chapter);
      for (const subtopic of chapter.subtopics) for (const concept of subtopic.concepts) index.set(concept.id, { concept, subtopic, chapter });
    }
  }
}

/** Where a concept sits: its subtopic and chapter. */
export const conceptPlace = (id: string): ConceptPlace | null => index.get(id) ?? null;
export const chapterById = (id: string): SyllabusChapter | null => chapters.get(id) ?? null;

/** Every live concept of a chapter, in syllabus order. */
export const chapterConcepts = (chapter: SyllabusChapter): SyllabusConcept[] =>
  chapter.subtopics.flatMap((s) => s.concepts.filter((c) => !c.retired));

/** The chapter id of any subtopic or concept id: "9231.1.4.2.1" → "9231.1.4". */
export const chapterIdOf = (id: string): string => id.split(".").slice(0, 3).join(".");
