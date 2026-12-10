// What the Resources library is organised by: its sections and the Cambridge International AS & A Level subjects each section
// offers. Pure data, shared by the web pages, the mobile client and (later) the catalog API, so a subject is added in one place.
//
// The library covers the Cambridge International (CAIE) STEM subjects: Mathematics 9709, Further Mathematics 9231,
// Physics 9702, Chemistry 9701, Biology 9700 and Computer Science 9618. Further Mathematics is offered at A Level only.

export type ResourceSectionId = "topicals" | "past-papers" | "notes" | "worksheet-generator";

export interface ResourceSection {
  id: ResourceSectionId;
  title: string;
  /** One line under the title on the home card. */
  detail: string;
  /** What one item of this section is called, for empty states ("No past papers for Physics yet."). */
  plural: string;
  /** A tool that makes something, rather than a collection to browse. */
  tool?: boolean;
}

export const RESOURCE_SECTIONS: readonly ResourceSection[] = [
  { id: "topicals", title: "Topicals", detail: "Questions sorted by topic.", plural: "topicals" },
  { id: "past-papers", title: "Past papers", detail: "Full papers from past exams.", plural: "past papers" },
  { id: "notes", title: "Notes", detail: "Revision notes for each subject.", plural: "notes" },
  { id: "worksheet-generator", title: "Worksheet generator", detail: "Build a worksheet from any topic.", plural: "worksheets", tool: true },
];

export interface ResourceSubject {
  /** The Cambridge syllabus code. */
  code: string;
  /** The URL segment: /resources/<section>/<slug>. */
  slug: string;
  name: string;
  board: "CAIE";
  level: "AS & A Level" | "A Level";
}

export const RESOURCE_SUBJECTS: readonly ResourceSubject[] = [
  { code: "9709", slug: "mathematics", name: "Mathematics", board: "CAIE", level: "AS & A Level" },
  { code: "9231", slug: "further-mathematics", name: "Further Mathematics", board: "CAIE", level: "A Level" },
  { code: "9702", slug: "physics", name: "Physics", board: "CAIE", level: "AS & A Level" },
  { code: "9701", slug: "chemistry", name: "Chemistry", board: "CAIE", level: "AS & A Level" },
  { code: "9700", slug: "biology", name: "Biology", board: "CAIE", level: "AS & A Level" },
  { code: "9618", slug: "computer-science", name: "Computer Science", board: "CAIE", level: "AS & A Level" },
];

export const resourceSection = (id: string | null | undefined): ResourceSection | null =>
  RESOURCE_SECTIONS.find((section) => section.id === id) ?? null;

/** A subject by its URL slug or its syllabus code. */
export const resourceSubject = (slugOrCode: string | null | undefined): ResourceSubject | null =>
  RESOURCE_SUBJECTS.find((subject) => subject.slug === slugOrCode || subject.code === slugOrCode) ?? null;

export const resourcesHref = (section?: ResourceSectionId, subject?: string): string =>
  section ? (subject ? `/resources/${section}/${subject}` : `/resources/${section}`) : "/resources";

export type ResourcesRoute =
  | { view: "home" }
  | { view: "section"; section: ResourceSection }
  | { view: "subject"; section: ResourceSection; subject: ResourceSubject };

/** Reads a Resources path; null for anything that is not a known section and subject. */
export function parseResourcesPath(pathname: string): ResourcesRoute | null {
  const parts = pathname.replace(/\/+$/, "").split("/").slice(1);
  if (parts[0] !== "resources" || parts.length > 3) return null;
  if (parts.length === 1) return { view: "home" };
  const section = resourceSection(parts[1]);
  if (!section) return null;
  if (parts.length === 2) return { view: "section", section };
  const subject = RESOURCE_SUBJECTS.find((s) => s.slug === parts[2]) ?? null;
  return subject ? { view: "subject", section, subject } : null;
}
