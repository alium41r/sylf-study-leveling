import { describe, expect, it } from "vitest";
import { RESOURCE_SECTIONS, RESOURCE_SUBJECTS, parseResourcesPath, resourceSubject, resourcesHref } from "@/lib/resources/catalog";
import { SUBJECT_ICONS } from "@/app/resources/components/resource-icons";

describe("Resources catalog", () => {
  it("offers exactly the Cambridge A Level STEM subjects", () => {
    expect(RESOURCE_SUBJECTS.map((s) => `${s.code} ${s.name}`)).toEqual(["9709 Mathematics", "9231 Further Mathematics", "9702 Physics", "9701 Chemistry", "9700 Biology", "9618 Computer Science"]);
    expect(RESOURCE_SUBJECTS.every((s) => s.board === "CAIE")).toBe(true);
    // Cambridge offers Further Mathematics at A Level only; every other subject at AS and A Level.
    expect(RESOURCE_SUBJECTS.filter((s) => s.level === "A Level").map((s) => s.code)).toEqual(["9231"]);
  });

  it("gives every subject a unique code, slug and its own icon", () => {
    expect(new Set(RESOURCE_SUBJECTS.map((s) => s.code)).size).toBe(RESOURCE_SUBJECTS.length);
    expect(new Set(RESOURCE_SUBJECTS.map((s) => s.slug)).size).toBe(RESOURCE_SUBJECTS.length);
    for (const subject of RESOURCE_SUBJECTS) {
      expect(subject.slug).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
      expect(SUBJECT_ICONS[subject.code]).toBeDefined();
    }
  });

  it("finds a subject by slug or code", () => {
    expect(resourceSubject("physics")?.code).toBe("9702");
    expect(resourceSubject("9700")?.slug).toBe("biology");
    expect(resourceSubject("further-mathematics")?.code).toBe("9231");
    expect(resourceSubject("9693")).toBeNull();
  });

  it("builds and reads every section and subject path", () => {
    expect(parseResourcesPath("/resources")).toEqual({ view: "home" });
    for (const section of RESOURCE_SECTIONS) {
      expect(parseResourcesPath(resourcesHref(section.id))).toEqual({ view: "section", section });
      for (const subject of RESOURCE_SUBJECTS) {
        expect(parseResourcesPath(resourcesHref(section.id, subject.slug))).toEqual({ view: "subject", section, subject });
      }
    }
    expect(parseResourcesPath("/resources/past-papers/")?.view).toBe("section");
  });

  it("refuses unknown sections, subjects, codes in place of slugs and deeper paths", () => {
    for (const path of ["/resources/exams", "/resources/past-papers/maths", "/resources/past-papers/9702", "/resources/notes/physics/1", "/notes", "/resourcesx"]) {
      expect(parseResourcesPath(path)).toBeNull();
    }
  });
});
