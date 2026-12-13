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

/** One examined paper (component) of a syllabus: "3", "Further Mechanics". */
export interface ResourcePaper {
  component: string;
  name: string;
}

export interface ResourceSubject {
  /** The Cambridge syllabus code. */
  code: string;
  /** The URL segment: /resources/<section>/<slug>. */
  slug: string;
  name: string;
  board: "CAIE";
  level: "AS & A Level" | "A Level";
  /** The papers of the current syllabus, in order. Past papers are browsed one paper at a time. */
  papers: readonly ResourcePaper[];
}

const SCIENCE_PAPERS: readonly ResourcePaper[] = [
  { component: "1", name: "Multiple Choice" },
  { component: "2", name: "AS Level Structured Questions" },
  { component: "3", name: "Advanced Practical Skills" },
  { component: "4", name: "A Level Structured Questions" },
  { component: "5", name: "Planning, Analysis and Evaluation" },
];

export const RESOURCE_SUBJECTS: readonly ResourceSubject[] = [
  {
    code: "9709", slug: "mathematics", name: "Mathematics", board: "CAIE", level: "AS & A Level",
    papers: [
      { component: "1", name: "Pure Mathematics 1" },
      { component: "2", name: "Pure Mathematics 2" },
      { component: "3", name: "Pure Mathematics 3" },
      { component: "4", name: "Mechanics" },
      { component: "5", name: "Probability & Statistics 1" },
      { component: "6", name: "Probability & Statistics 2" },
    ],
  },
  {
    code: "9231", slug: "further-mathematics", name: "Further Mathematics", board: "CAIE", level: "A Level",
    papers: [
      { component: "1", name: "Further Pure Mathematics 1" },
      { component: "2", name: "Further Pure Mathematics 2" },
      { component: "3", name: "Further Mechanics" },
      { component: "4", name: "Further Probability & Statistics" },
    ],
  },
  { code: "9702", slug: "physics", name: "Physics", board: "CAIE", level: "AS & A Level", papers: SCIENCE_PAPERS },
  { code: "9701", slug: "chemistry", name: "Chemistry", board: "CAIE", level: "AS & A Level", papers: SCIENCE_PAPERS },
  { code: "9700", slug: "biology", name: "Biology", board: "CAIE", level: "AS & A Level", papers: SCIENCE_PAPERS },
  {
    code: "9618", slug: "computer-science", name: "Computer Science", board: "CAIE", level: "AS & A Level",
    papers: [
      { component: "1", name: "Theory Fundamentals" },
      { component: "2", name: "Fundamental Problem-solving and Programming Skills" },
      { component: "3", name: "Advanced Theory" },
      { component: "4", name: "Practical" },
    ],
  },
];

export const resourceSection = (id: string | null | undefined): ResourceSection | null =>
  RESOURCE_SECTIONS.find((section) => section.id === id) ?? null;

/** A subject by its URL slug or its syllabus code. */
export const resourceSubject = (slugOrCode: string | null | undefined): ResourceSubject | null =>
  RESOURCE_SUBJECTS.find((subject) => subject.slug === slugOrCode || subject.code === slugOrCode) ?? null;

/** A paper's URL segment: /resources/past-papers/<subject>/paper-3. */
export const paperSlug = (component: string): string => `paper-${component}`;

/** A subject's paper by its URL segment. */
export const resourcePaper = (subject: ResourceSubject, slug: string | null | undefined): ResourcePaper | null =>
  subject.papers.find((paper) => paperSlug(paper.component) === slug) ?? null;

export const resourcesHref = (section?: ResourceSectionId, subject?: string, paper?: string): string =>
  !section ? "/resources" : !subject ? `/resources/${section}` : paper ? `/resources/${section}/${subject}/${paperSlug(paper)}` : `/resources/${section}/${subject}`;

/** My library: the student's own work across every section. Not a section, so it has no subjects and `parseResourcesPath` does not read it. */
export const myLibraryHref = (): string => "/resources/library";

export type ResourcesRoute =
  | { view: "home" }
  | { view: "section"; section: ResourceSection }
  | { view: "subject"; section: ResourceSection; subject: ResourceSubject }
  | { view: "paper"; section: ResourceSection; subject: ResourceSubject; paper: ResourcePaper };

/** Reads a Resources path; null for anything that is not a known section, subject and (for past papers) paper. */
export function parseResourcesPath(pathname: string): ResourcesRoute | null {
  const parts = pathname.replace(/\/+$/, "").split("/").slice(1);
  if (parts[0] !== "resources" || parts.length > 4) return null;
  if (parts.length === 1) return { view: "home" };
  const section = resourceSection(parts[1]);
  if (!section) return null;
  if (parts.length === 2) return { view: "section", section };
  const subject = RESOURCE_SUBJECTS.find((s) => s.slug === parts[2]) ?? null;
  if (!subject) return null;
  if (parts.length === 3) return { view: "subject", section, subject };
  // Only past papers are browsed paper by paper.
  const paper = section.id === "past-papers" ? resourcePaper(subject, parts[3]) : null;
  return paper ? { view: "paper", section, subject, paper } : null;
}
