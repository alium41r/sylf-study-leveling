import { describe, expect, it } from "vitest";
import { SYLLABI, chapterById, chapterConcepts, chapterIdOf, conceptPlace, syllabusPaper } from "@/lib/resources/syllabus";
import { resourceSubject } from "@/lib/resources/catalog";

describe("Resources syllabus trees", () => {
  it("gives Further Mathematics the catalog's four papers, with their lengths and marks", () => {
    const papers = SYLLABI["9231"].papers;
    expect(papers.map((p) => `${p.component} ${p.name}`)).toEqual(resourceSubject("9231")!.papers.map((p) => `${p.component} ${p.name}`));
    expect(papers.map((p) => [p.minutes, p.marks])).toEqual([[120, 75], [120, 75], [90, 50], [90, 50]]);
  });

  it("gives Computer Science the catalog's four papers, each out of 75", () => {
    const papers = SYLLABI["9618"].papers;
    expect(papers.map((p) => `${p.component} ${p.name}`)).toEqual(resourceSubject("9618")!.papers.map((p) => `${p.component} ${p.name}`));
    expect(papers.map((p) => [p.minutes, p.marks])).toEqual([[90, 75], [120, 75], [90, 75], [150, 75]]);
    expect(chapterById("9618.1.8")?.name).toBe("Databases");
    expect(chapterById("9618.3.7")?.name).toBe("Computational thinking and programming paradigms");
  });

  it("numbers every chapter, subtopic and concept uniquely, and every id resolves", () => {
    const ids: string[] = [];
    for (const syllabus of Object.values(SYLLABI)) {
      for (const paper of syllabus.papers) {
        for (const chapter of paper.chapters) {
          ids.push(chapter.id);
          expect(chapter.id.startsWith(`${syllabus.code}.${paper.component}.`)).toBe(true);
          expect(chapterById(chapter.id)).toBe(chapter);
          expect(chapterConcepts(chapter).length).toBeGreaterThan(0);
          for (const subtopic of chapter.subtopics) {
            ids.push(subtopic.id);
            for (const concept of subtopic.concepts) {
              ids.push(concept.id);
              expect(conceptPlace(concept.id)?.chapter).toBe(chapter);
              expect(chapterIdOf(concept.id)).toBe(chapter.id);
            }
          }
        }
      }
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  // Ids are stored against questions and student history: these must never move.
  it("keeps known ids where they are", () => {
    expect(conceptPlace("9231.1.1.2.1")?.concept.name).toMatch(/substitution/);
    expect(chapterById("9231.1.4")?.name).toBe("Matrices");
    expect(chapterById("9231.2.5")?.name).toBe("Complex numbers");
    expect(chapterById("9231.3.3")?.name).toBe("Circular motion");
    expect(chapterById("9231.4.5")?.name).toBe("Probability generating functions");
    expect(syllabusPaper("9231", "9")).toBeNull();
  });
});
