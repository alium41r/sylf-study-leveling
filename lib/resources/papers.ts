// How a subject's published past papers are laid out for students. A subject shows one card per paper; a paper shows its
// sittings as cards, newest year first and Oct/Nov before May/June before Feb/March, each card one variant carrying its
// question paper and mark scheme together, narrowed by year, sitting, variant and file type. Pure: shared by the web and
// mobile screens.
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

/** Later sittings in a year first. */
const SESSION_ORDER: Record<PaperSession, number> = { w: 0, s: 1, m: 2 };
/** The order files sit on a card: the paper itself first, then what goes with it, then the sitting-wide files. */
const TYPE_ORDER = ["qp", "ms", "in", "sf", "pm", "ci", "ir", "er", "gt"];
const typeRank = (type: string | null) => {
  const rank = TYPE_ORDER.indexOf(type ?? "");
  return rank < 0 ? TYPE_ORDER.length : rank;
};

const isPaperDoc = (doc: LibraryDocument): doc is LibraryDocument & { year: number; session: PaperSession; fileType: string } =>
  doc.year !== null && doc.session !== null && doc.fileType !== null;

/**
 * One paper's files: those of that component, plus the sitting-wide files (examiner report, grade thresholds) of every
 * sitting in which the paper was set, since those cover it too.
 */
export function paperDocuments(documents: readonly LibraryDocument[], component: string): LibraryDocument[] {
  const own = documents.filter((doc) => isPaperDoc(doc) && doc.component === component);
  const sittings = new Set(own.map((doc) => `${doc.year}${doc.session}`));
  const shared = documents.filter((doc) => isPaperDoc(doc) && doc.component === null && sittings.has(`${doc.year}${doc.session}`));
  return [...own, ...shared];
}

export interface PaperSummary {
  /** How many sittings and variants of the paper have files. */
  papers: number;
  first: number | null;
  last: number | null;
}

/** What a paper's card on the subject page says: "2020–2026 · 39 papers". */
export function paperSummary(documents: readonly LibraryDocument[], component: string): PaperSummary {
  const own = documents.filter((doc) => isPaperDoc(doc) && doc.component === component);
  const years = own.map((doc) => doc.year as number);
  return {
    papers: new Set(own.map((doc) => `${doc.year}${doc.session}${doc.variant ?? ""}`)).size,
    first: years.length ? Math.min(...years) : null,
    last: years.length ? Math.max(...years) : null,
  };
}

/** "all", or one value of that filter. */
export interface PaperFilters {
  year: string;
  session: string;
  variant: string;
  type: string;
}

export const NO_FILTERS: PaperFilters = { year: "all", session: "all", variant: "all", type: "all" };

export interface PaperOptions {
  years: number[];
  sessions: PaperSession[];
  variants: string[];
  types: string[];
}

/** The values each filter can take for a paper, from the files it actually has. Sittings run in calendar order. */
export function paperOptions(documents: readonly LibraryDocument[]): PaperOptions {
  const docs = documents.filter(isPaperDoc);
  return {
    years: [...new Set(docs.map((d) => d.year))].sort((a, b) => b - a),
    sessions: [...new Set(docs.map((d) => d.session))].sort((a, b) => SESSION_ORDER[b] - SESSION_ORDER[a]),
    variants: [...new Set(docs.map((d) => d.variant).filter((v): v is string => v !== null))].sort(),
    types: [...new Set(docs.map((d) => d.fileType))].sort((a, b) => typeRank(a) - typeRank(b)),
  };
}

export interface PaperCard {
  key: string;
  year: number;
  session: PaperSession;
  /** "May/June 2021". */
  label: string;
  /** null for the card of a sitting's shared files. */
  variant: string | null;
  files: LibraryDocument[];
}

export interface PaperCardYear {
  year: number;
  cards: PaperCard[];
}

/** One card per sitting and variant (and one for a sitting's shared files), narrowed by the filters, grouped by year. */
export function paperCards(documents: readonly LibraryDocument[], filters: PaperFilters = NO_FILTERS): PaperCardYear[] {
  const cards = new Map<string, PaperCard>();
  for (const doc of documents) {
    if (!isPaperDoc(doc)) continue;
    if (filters.year !== "all" && String(doc.year) !== filters.year) continue;
    if (filters.session !== "all" && doc.session !== filters.session) continue;
    if (filters.type !== "all" && doc.fileType !== filters.type) continue;
    const variant = doc.component === null ? null : doc.variant ?? "";
    if (filters.variant !== "all" && variant !== filters.variant) continue;
    const key = `${doc.year}-${doc.session}-${variant ?? "shared"}`;
    const card = cards.get(key) ?? { key, year: doc.year, session: doc.session, label: `${SESSION_LABELS[doc.session]} ${doc.year}`, variant, files: [] };
    cards.set(key, card);
    card.files.push(doc);
  }
  const years = new Map<number, PaperCard[]>();
  for (const card of cards.values()) {
    card.files.sort((a, b) => typeRank(a.fileType) - typeRank(b.fileType));
    years.set(card.year, [...(years.get(card.year) ?? []), card]);
  }
  // Shared files come after the variants of their sitting.
  const variantRank = (card: PaperCard) => (card.variant === null ? Number.MAX_SAFE_INTEGER : Number(card.variant) || 0);
  return [...years]
    .sort(([a], [b]) => b - a)
    .map(([year, list]) => ({
      year,
      cards: list.sort((a, b) => SESSION_ORDER[a.session] - SESSION_ORDER[b.session] || variantRank(a) - variantRank(b)),
    }));
}
