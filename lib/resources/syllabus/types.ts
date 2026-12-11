// The shape of a Resources syllabus: papers → chapters → subtopics → concepts. A concept is one learning outcome a question
// can test; chapters are what the worksheet builder shows first, subtopics and concepts sit under Advanced. Pure data.
//
// Ids are positional (`9231.1.4.2.1` = paper 1, chapter 4, subtopic 2, concept 1) and are stored against questions and
// student history, so a tree is append-only: new chapters, subtopics and concepts go at the end of their list, and nothing is
// reordered or removed. A concept that leaves the syllabus is marked `retired` instead.

export interface SyllabusConcept {
  id: string;
  name: string;
  retired?: true;
}

export interface SyllabusSubtopic {
  id: string;
  name: string;
  concepts: SyllabusConcept[];
}

export interface SyllabusChapter {
  id: string;
  /** The paper (component) this chapter is examined in. */
  paper: string;
  name: string;
  /** How much of the paper it usually takes, 1 to 3. */
  weight: 1 | 2 | 3;
  /** How hard students usually find it, 1 to 3; measured difficulty replaces this once questions are tagged. */
  difficulty: 1 | 2 | 3;
  subtopics: SyllabusSubtopic[];
}

export interface SyllabusPaper {
  component: string;
  name: string;
  minutes: number;
  marks: number;
  chapters: SyllabusChapter[];
}

export interface SubjectSyllabus {
  code: string;
  /** Which syllabus this follows, e.g. "for examination from 2020". */
  edition: string;
  /** Sittings before this year used an older syllabus and are left out unless asked for. */
  firstYear: number;
  papers: SyllabusPaper[];
}

/** Compact authoring form: [name, weight, difficulty, [[subtopic, [concept, ...]], ...]]. */
export type ChapterSource = [name: string, weight: 1 | 2 | 3, difficulty: 1 | 2 | 3, subtopics: [name: string, concepts: string[]][]];

export function buildPaper(code: string, component: string, name: string, minutes: number, marks: number, chapters: ChapterSource[]): SyllabusPaper {
  return {
    component,
    name,
    minutes,
    marks,
    chapters: chapters.map(([chapterName, weight, difficulty, subtopics], c) => {
      const chapterId = `${code}.${component}.${c + 1}`;
      return {
        id: chapterId,
        paper: component,
        name: chapterName,
        weight,
        difficulty,
        subtopics: subtopics.map(([subName, concepts], s) => {
          const subId = `${chapterId}.${s + 1}`;
          return { id: subId, name: subName, concepts: concepts.map((conceptName, k) => ({ id: `${subId}.${k + 1}`, name: conceptName })) };
        }),
      };
    }),
  };
}
