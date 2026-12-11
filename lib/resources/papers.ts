// How a subject's published past papers are laid out for students: newest year first, then each sitting (Oct/Nov before
// May/June before Feb/March), then one row per paper and variant carrying its question paper and mark scheme together.
// Pure: shared by the web and mobile screens.
import { SESSION_LABELS, type PaperSession } from "./filenames";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Library document ids are UUIDs; anything else is not worth asking the server about. */
export const isDocumentId = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** One published library document as the list API returns it. */
export interface LibraryDocument {
  id: string;
  title: string;
  pageCount: number | null;
  year: number | null;
  session: PaperSession | null;
  component: string | null;
  variant: string | null;
  fileType: string | null;
}

export interface PaperRow {
  component: string;
  variant: string | null;
  /** Each file of this paper by type: qp, ms, in, ... */
  files: Record<string, LibraryDocument>;
}

export interface Sitting {
  session: PaperSession;
  label: string;
  papers: PaperRow[];
  /** Files for the whole sitting: examiner report, grade thresholds. */
  extras: LibraryDocument[];
}

export interface PaperYear {
  year: number;
  sittings: Sitting[];
}

/** Later sittings in a year first. */
const SESSION_ORDER: Record<PaperSession, number> = { w: 0, s: 1, m: 2 };

export function groupPastPapers(documents: readonly LibraryDocument[], component: string | null = null): PaperYear[] {
  const years = new Map<number, Map<PaperSession, Sitting>>();
  for (const doc of documents) {
    if (doc.year === null || doc.session === null || doc.fileType === null) continue;
    if (component !== null && doc.component !== null && doc.component !== component) continue;
    const sittings = years.get(doc.year) ?? new Map<PaperSession, Sitting>();
    years.set(doc.year, sittings);
    const sitting = sittings.get(doc.session) ?? { session: doc.session, label: `${SESSION_LABELS[doc.session]} ${doc.year}`, papers: [], extras: [] };
    sittings.set(doc.session, sitting);
    if (doc.component === null) {
      // A sitting-wide file still belongs under a paper filter: the examiner report covers every paper.
      sitting.extras.push(doc);
      continue;
    }
    let row = sitting.papers.find((p) => p.component === doc.component && p.variant === doc.variant);
    if (!row) {
      row = { component: doc.component, variant: doc.variant, files: {} };
      sitting.papers.push(row);
    }
    row.files[doc.fileType] = doc;
  }
  return [...years]
    .sort(([a], [b]) => b - a)
    .map(([year, sittings]) => ({
      year,
      sittings: [...sittings.values()]
        .sort((a, b) => SESSION_ORDER[a.session] - SESSION_ORDER[b.session])
        .map((s) => ({
          ...s,
          papers: s.papers.sort((a, b) => a.component.localeCompare(b.component) || (a.variant ?? "").localeCompare(b.variant ?? "")),
          extras: s.extras.sort((a, b) => (a.fileType ?? "").localeCompare(b.fileType ?? "")),
        })),
    }))
    .filter((y) => y.sittings.some((s) => s.papers.length > 0) || component === null);
}

/** The papers a subject has, for the filter: ["1", "2", "3", "4"]. */
export function paperComponents(documents: readonly LibraryDocument[]): string[] {
  return [...new Set(documents.map((d) => d.component).filter((c): c is string => c !== null))].sort();
}
