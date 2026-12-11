// What Resources ink is attached to, and how one page's ink starts. Pure: shared by the reader in the browser and the server.
//
// A document is named by what it is, not where it came from: `pdf:<SHA-256 of the PDF bytes>` for any PDF (a past paper, a topical,
// a note, or a file opened from the device), and `worksheet:<id>` for a generated worksheet, whose pages are rebuilt the same way
// on every device. The same PDF therefore keeps its ink wherever it is opened.
import * as Y from "yjs";

export const ANNOTATION_KEY = /^(pdf:[0-9a-f]{64}|worksheet:[0-9a-z-]{1,64})$/;
export const ANNOTATION_LIMITS = {
  /** Pages a document may have ink on (zero-based, inclusive). */
  maxPage: 999,
  /** One sync request: how many updates and how many bytes in all. */
  updatesPerRequest: 200,
  requestBytes: 1024 * 1024,
  /** What one page's ink may grow to on the server, merged. */
  pageBytes: 16 * 1024 * 1024,
  /** What one student's ink on every document may grow to, so no account can fill the database. */
  accountBytes: 256 * 1024 * 1024,
  /** Rows kept for a page before they are merged into one, as Native merges a stream after 48 updates. */
  mergeAfter: 48,
} as const;

export const isAnnotationKey = (key: unknown): key is string => typeof key === "string" && ANNOTATION_KEY.test(key);
export const pdfAnnotationKey = (sha256: string) => `pdf:${sha256.toLowerCase()}`;

// The seed is the same bytes everywhere: one Yjs client id and one paper id, so every device that starts a page writes the very
// same structs and Yjs keeps one copy of them. A page seeded separately on two devices with random ids would hold two "ink" maps, and
// one of them, with its strokes, would be lost when they meet.
const SEED_CLIENT = 1;
const SEED_PAPER = "00000000-0000-4000-8000-000000000001";
let seed: Uint8Array | null = null;

/** The first update of every Resources page, in the sylf-pdf/1 page format (lib/notes/pdf.ts `initialPdfUpdate`, made deterministic). */
export function annotationPageSeed(): Uint8Array {
  if (seed) return seed;
  const doc = new Y.Doc();
  doc.clientID = SEED_CLIENT;
  try {
    const root = doc.getMap("pdf"), ink = new Y.Map<unknown>(), markup = new Y.Map<unknown>();
    root.set("ink", ink);
    root.set("markup", markup);
    ink.set(SEED_PAPER, { kind: "paper", id: SEED_PAPER, clock: 1, paper: { template: "blank", color: "#ffffff", rule: "#d9dfea", spacing: 28 } });
    seed = Y.encodeStateAsUpdate(doc);
    return seed;
  } finally {
    doc.destroy();
  }
}

/** A fresh page document with its seed applied. */
export function seededPageDoc(): Y.Doc {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, annotationPageSeed(), "seed");
  return doc;
}

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
export function encodeUpdate(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
export function decodeUpdate(text: unknown): Uint8Array | null {
  if (typeof text !== "string" || !text || text.length % 4 !== 0 || !BASE64.test(text)) return null;
  try {
    const binary = atob(text), bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}
