"use client";
// The Focus page's Resources tool: past papers, topicals, notes and the student's own worksheets, picked from one short list and
// opened in the Resources reader inside the floating window. The reader is the same one as /resources (same ink, same saved
// annotations), in its compact form, so the page gets almost all of the window. Access follows Resources: approved accounts only.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, FileStack, LoaderCircle, NotebookText, ScrollText, Search, Sparkles } from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import Reader from "@/app/components/pdf-reader/Reader";
import { openPdfSource, type PdfInput } from "@/app/components/pdf-reader/pdf-engine";
import { useOptionalFocusTools } from "../FocusToolsContext";
import WorksheetIndex from "@/app/resources/components/WorksheetIndex";
import { readThrough, useLibraryDocuments } from "@/app/resources/components/use-library-documents";
import { apiFetch } from "@/lib/api-transport";
import { RESOURCE_SUBJECTS, type ResourceSectionId, type ResourceSubject } from "@/lib/resources/catalog";
import { FILE_TYPE_LABELS } from "@/lib/resources/filenames";
import { paperCards, paperDocuments, type LibraryDocument } from "@/lib/resources/papers";
import type { WorksheetDetail, WorksheetIndexChapter, WorksheetSummary } from "@/lib/resources/worksheets/views";
import { buildWorksheetPdf } from "@/lib/resources/worksheets/compose-client";
import s from "./ResourcesTool.module.css";

type Kind = "past-papers" | "topicals" | "notes" | "worksheets";
const KINDS: { id: Kind; label: string; icon: React.ComponentType<{ size?: number; "aria-hidden"?: boolean }> }[] = [
  { id: "past-papers", label: "Papers", icon: FileStack },
  { id: "topicals", label: "Topicals", icon: ScrollText },
  { id: "notes", label: "Notes", icon: NotebookText },
  { id: "worksheets", label: "Worksheets", icon: Sparkles },
];
/** Short names for a paper's files, so a sitting's whole row fits a narrow window. */
const SHORT_TYPES: Record<string, string> = { qp: "QP", ms: "MS", in: "Insert", sf: "Files", er: "Report", gt: "Grades", pm: "Pre-release", ci: "Conf.", ir: "Instr." };

const CHOICE_KEY = "focus_resources_choice";
interface Choice { subject: string; kind: Kind; paper: string }
const DEFAULT_CHOICE: Choice = { subject: RESOURCE_SUBJECTS[0].code, kind: "past-papers", paper: RESOURCE_SUBJECTS[0].papers[0].component };

function readChoice(): Choice {
  try {
    const kept = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? "null") as Partial<Choice> | null;
    const subject = RESOURCE_SUBJECTS.find((x) => x.code === kept?.subject) ?? RESOURCE_SUBJECTS[0];
    const kind = KINDS.some((k) => k.id === kept?.kind) ? (kept!.kind as Kind) : DEFAULT_CHOICE.kind;
    const paper = subject.papers.some((p) => p.component === kept?.paper) ? kept!.paper! : subject.papers[0].component;
    return { subject: subject.code, kind, paper };
  } catch {
    return DEFAULT_CHOICE;
  }
}

type Opened =
  | { type: "document"; id: string; title: string; pair?: { id: string; title: string; type: "qp" | "ms" } }
  | { type: "worksheet"; id: string; title: string };

export default function ResourcesTool() {
  const { user } = useAuth();
  const [choice, setChoice] = useState<Choice>(DEFAULT_CHOICE);
  const [opened, setOpened] = useState<Opened | null>(null);
  // The last choice is read after mounting, so the server's markup never depends on this browser's storage.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring a stored preference once on mount
  useEffect(() => setChoice(readChoice()), []);
  const choose = (next: Partial<Choice>) =>
    setChoice((previous) => {
      const merged = { ...previous, ...next };
      if (next.subject && next.subject !== previous.subject) merged.paper = RESOURCE_SUBJECTS.find((x) => x.code === next.subject)!.papers[0].component;
      try { localStorage.setItem(CHOICE_KEY, JSON.stringify(merged)); } catch { /* private mode */ }
      return merged;
    });

  if (!user) return null;
  if (user.resources !== "approved")
    return (
      <div className={s.gate}>
        <p>Resources is open to approved accounts.</p>
        <Link href="/resources" className={s.gateLink}>Ask for access</Link>
      </div>
    );

  if (opened?.type === "document") return <DocumentReader key={opened.id} opened={opened} owner={String(user.id)} onOpen={setOpened} onClose={() => setOpened(null)} />;
  if (opened?.type === "worksheet") return <WorksheetReader key={opened.id} opened={opened} owner={String(user.id)} onClose={() => setOpened(null)} />;

  const subject = RESOURCE_SUBJECTS.find((x) => x.code === choice.subject) ?? RESOURCE_SUBJECTS[0];
  return (
    <div className={s.root}>
      <div className={s.bar}>
        <select className={s.subject} value={subject.code} onChange={(e) => choose({ subject: e.target.value })} aria-label="Subject">
          {RESOURCE_SUBJECTS.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
        </select>
        <div className={s.kinds} role="tablist" aria-label="Kind">
          {KINDS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={choice.kind === id} className={s.kind} title={label} onClick={() => choose({ kind: id })}>
              <Icon size={14} aria-hidden /> <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
      {choice.kind === "worksheets" ? (
        <WorksheetList subject={subject} onOpen={setOpened} />
      ) : (
        <DocumentList key={`${choice.kind}-${subject.code}`} kind={choice.kind} subject={subject} paper={choice.paper} onPaper={(paper) => choose({ paper })} onOpen={setOpened} />
      )}
    </div>
  );
}

// ─── Lists ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

function DocumentList({ kind, subject, paper, onPaper, onOpen }: {
  kind: Exclude<Kind, "worksheets">;
  subject: ResourceSubject;
  paper: string;
  onPaper(component: string): void;
  onOpen(opened: Opened): void;
}) {
  const { load, retry } = useLibraryDocuments(kind as ResourceSectionId, subject.code);
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const documents = useMemo(() => (load.state === "ready" ? load.documents : []), [load]);

  const years = useMemo(() => {
    if (kind !== "past-papers") return [];
    return paperCards(paperDocuments(documents, paper))
      .map((year) => ({ ...year, cards: year.cards.filter((card) => !q || `${card.label} ${card.variant ?? ""} ${year.year}`.toLowerCase().includes(q)) }))
      .filter((year) => year.cards.length);
  }, [kind, documents, paper, q]);
  const titled = useMemo(() => (kind === "past-papers" ? [] : documents.filter((d) => !q || d.title.toLowerCase().includes(q))), [kind, documents, q]);

  const openFile = (file: LibraryDocument, siblings: LibraryDocument[]) => {
    const pairType = file.fileType === "qp" ? "ms" : file.fileType === "ms" ? "qp" : null;
    const pair = pairType ? siblings.find((x) => x.fileType === pairType) : undefined;
    onOpen({ type: "document", id: file.id, title: file.title, pair: pair && pairType ? { id: pair.id, title: pair.title, type: pairType } : undefined });
  };

  return (
    <>
      <div className={s.filters}>
        {kind === "past-papers" ? (
          <div className={s.papers} role="tablist" aria-label="Paper">
            {subject.papers.map((p) => (
              <button key={p.component} type="button" role="tab" aria-selected={paper === p.component} className={s.paper} title={p.name} onClick={() => onPaper(p.component)}>
                P{p.component}
              </button>
            ))}
          </div>
        ) : null}
        <label className={s.search}>
          <Search size={13} aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={kind === "past-papers" ? "Year or session" : "Search"} aria-label="Search" />
        </label>
      </div>
      <div className={s.list}>
        {load.state === "loading" ? <p className={s.note}><LoaderCircle size={14} className={s.spin} aria-hidden /> Loading</p>
          : load.state === "error" ? <p className={s.note}>Could not load. <button type="button" className={s.retry} onClick={retry}>Retry</button></p>
          : kind === "past-papers" ? (
            years.length ? years.map((year) => (
              <section key={year.year} aria-label={String(year.year)}>
                <h3 className={s.year}>{year.year}</h3>
                {year.cards.map((card) => (
                  <div key={card.key} className={s.row}>
                    <span className={s.rowLabel}>{card.label.replace(` ${card.year}`, "")}{card.variant ? <span className={s.variant}> · V{card.variant}</span> : null}</span>
                    <span className={s.files}>
                      {card.files.map((file) => (
                        <button key={file.id} type="button" className={s.file} data-primary={file.fileType === "qp" || undefined} title={file.title} onClick={() => openFile(file, card.files)}>
                          {SHORT_TYPES[file.fileType ?? ""] ?? file.fileType}
                        </button>
                      ))}
                    </span>
                  </div>
                ))}
              </section>
            )) : <p className={s.note}>{q ? "Nothing matches." : "No papers yet."}</p>
          ) : titled.length ? titled.map((doc) => (
            <button key={doc.id} type="button" className={s.item} onClick={() => onOpen({ type: "document", id: doc.id, title: doc.title })}>
              {doc.title}{doc.pageCount ? <span className={s.pages}>{doc.pageCount}p</span> : null}
            </button>
          )) : <p className={s.note}>{q ? "Nothing matches." : `No ${kind === "notes" ? "notes" : "topicals"} yet.`}</p>}
      </div>
    </>
  );
}

function WorksheetList({ subject, onOpen }: { subject: ResourceSubject; onOpen(opened: Opened): void }) {
  const [worksheets, setWorksheets] = useState<WorksheetSummary[] | null | "error">(null);
  useEffect(() => {
    let live = true;
    void readThrough<{ worksheets: WorksheetSummary[] }>("/api/resources/worksheets", { ttlMs: 30_000, staleMs: 10 * 60_000, onUpdate: (b) => live && setWorksheets(b.worksheets) })
      .then((body) => live && setWorksheets(body ? body.worksheets : "error"));
    return () => { live = false; };
  }, []);
  const mine = Array.isArray(worksheets) ? worksheets.filter((w) => w.subject === subject.code) : [];
  return (
    <div className={s.list}>
      {worksheets === null ? <p className={s.note}><LoaderCircle size={14} className={s.spin} aria-hidden /> Loading</p>
        : worksheets === "error" ? <p className={s.note}>Could not load your worksheets.</p>
        : mine.length ? mine.map((w) => (
          <button key={w.id} type="button" className={s.item} onClick={() => onOpen({ type: "worksheet", id: w.id, title: w.title })}>
            {w.title}<span className={s.pages}>{w.questions} Q</span>
          </button>
        )) : (
          <p className={s.note}>No {subject.name} worksheets yet. <Link href="/resources/worksheet-generator" className={s.retry}>Make one</Link></p>
        )}
    </div>
  );
}

// ─── Readers ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const SHA_KEY = /^pdf:([0-9a-f]{64})$/;

function DocumentReader({ opened, owner, onOpen, onClose }: {
  opened: Extract<Opened, { type: "document" }>;
  owner: string;
  onOpen(opened: Opened): void;
  onClose(): void;
}) {
  const [file, setFile] = useState<{ url: string; key: string } | { error: string } | null>(null);
  useEffect(() => {
    let live = true;
    apiFetch(`/api/resources/documents/${encodeURIComponent(opened.id)}/file`, { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as { url?: string; key?: string; error?: string };
        if (!live) return;
        if (response.ok && body.url && body.key && SHA_KEY.test(body.key)) setFile({ url: body.url, key: body.key });
        else setFile({ error: response.status === 404 ? "This document is not available." : body.error ?? "The document could not be opened." });
      })
      .catch(() => live && setFile({ error: "The document could not be opened. Check your connection." }));
    return () => { live = false; };
  }, [opened.id]);

  if (!file) return <p className={s.center}><LoaderCircle size={16} className={s.spin} aria-hidden /> Opening</p>;
  if ("error" in file) return <Failed message={file.error} onClose={onClose} />;
  const sha = SHA_KEY.exec(file.key)![1];
  // The switch keeps the way back: the mark scheme's own switch returns to this paper.
  const pair = opened.pair;
  const extra = pair ? (
    <button type="button" className={s.swap} aria-label={`Open the ${FILE_TYPE_LABELS[pair.type].toLowerCase()}`} title={`Open the ${FILE_TYPE_LABELS[pair.type].toLowerCase()}`}
      onClick={() => onOpen({ type: "document", id: pair.id, title: pair.title, pair: { id: opened.id, title: opened.title, type: pair.type === "ms" ? "qp" : "ms" } })}>
      <ArrowLeftRight size={13} aria-hidden /> {pair.type === "ms" ? "MS" : "QP"}
    </button>
  ) : null;
  return (
    <div className={s.reader}>
      <Publish pdf={{ key: `sha256:${sha}`, url: file.url }} kind="paper" id={opened.id} title={opened.title} />
      <Reader compact pdf={{ key: `sha256:${sha}`, url: file.url }} annotationKey={file.key} owner={owner} title={opened.title} onClose={onClose} extra={extra}
        aside={(nav) => <PageTracker page={nav.page} />} />
    </div>
  );
}

type Built = { state: "building"; progress: number } | { state: "open"; bytes: Uint8Array; title: string; index: WorksheetIndexChapter[] } | { state: "failed"; message: string };

function WorksheetReader({ opened, owner, onClose }: { opened: Extract<Opened, { type: "worksheet" }>; owner: string; onClose(): void }) {
  const [built, setBuilt] = useState<Built>({ state: "building", progress: 0 });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    abort.current = controller;
    (async () => {
      const response = await apiFetch(`/api/resources/worksheets/${encodeURIComponent(opened.id)}?files=1`, { cache: "no-store", signal: controller.signal });
      const files = (await response.json().catch(() => ({}))) as Omit<WorksheetDetail, "documents"> & { sources?: Record<string, string>; error?: string };
      if (!response.ok || !files.sources) throw new Error(files.error ?? "The worksheet could not be opened.");
      const bytes = await buildWorksheetPdf({ title: files.title, pages: files.pages, sources: files.sources }, controller.signal, (done, total) =>
        setBuilt({ state: "building", progress: done / total }),
      );
      setBuilt({ state: "open", bytes, title: files.title, index: files.index ?? [] });
    })().catch((error: Error) => {
      if (error.name !== "AbortError") setBuilt({ state: "failed", message: error.message || "The worksheet could not be built." });
    });
    return () => controller.abort();
  }, [opened.id]);

  if (built.state === "failed") return <Failed message={built.message} onClose={onClose} />;
  if (built.state === "building") return <p className={s.center}><LoaderCircle size={16} className={s.spin} aria-hidden /> Building {Math.round(built.progress * 100)}%</p>;
  const { bytes, index } = built;
  const pdf: PdfInput = { key: `worksheet:${opened.id}:focus:${bytes.byteLength}`, bytes: async () => bytes.slice() };
  return (
    <div className={s.reader}>
      <Publish pdf={pdf} kind="worksheet" id={opened.id} title={built.title} index={index} />
      <Reader
        compact
        pdf={pdf}
        annotationKey={`worksheet:${opened.id}`}
        owner={owner}
        title={built.title}
        onClose={onClose}
        aside={(nav) => <>
          <PageTracker page={nav.page} />
          {index.length ? <WorksheetIndex index={index} page={nav.page} goTo={nav.goTo} /> : null}
        </>}
      />
    </div>
  );
}

/**
 * Tells Sylvie's window which document is open while this reader is. It opens the same pdf.js document the reader has (they share
 * it by key), so nothing is loaded twice; it is cleared when the reader closes.
 */
function Publish({ pdf, kind, id, title, index }: { pdf: PdfInput; kind: "paper" | "worksheet"; id: string; title: string; index?: WorksheetIndexChapter[] }) {
  const tools = useOptionalFocusTools();
  const setOpenDocument = tools?.setOpenDocument;
  const setOpenDocumentPage = tools?.setOpenDocumentPage;
  useEffect(() => {
    // Outside the Focus page (e.g. the Workspace canvas) there is no Sylvie window to tell.
    if (!setOpenDocument || !setOpenDocumentPage) return;
    const source = openPdfSource(pdf);
    let live = true;
    setOpenDocumentPage(1);
    source.pages().then((sizes) => { if (live) setOpenDocument({ kind, id, title, source, pageCount: sizes.length, index }); }, () => undefined);
    return () => { live = false; setOpenDocument(null); source.release(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a document is its key
  }, [pdf.key, kind, id, title, index, setOpenDocument, setOpenDocumentPage]);
  return null;
}

/** The page in view, from the reader's own page (counted from 0). */
function PageTracker({ page }: { page: number }) {
  const setOpenDocumentPage = useOptionalFocusTools()?.setOpenDocumentPage;
  useEffect(() => setOpenDocumentPage?.(page + 1), [page, setOpenDocumentPage]);
  return null;
}

function Failed({ message, onClose }: { message: string; onClose(): void }) {
  return (
    <div className={s.center} role="alert">
      <p>{message}</p>
      <button type="button" className={s.retry} onClick={onClose}>Back</button>
    </div>
  );
}
