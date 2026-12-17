"use client";
// Past papers › a subject › one paper: a bar of filters (year, sitting, variant, type of file) over a grid of cards, one per
// sitting and variant, each opening its question paper, mark scheme and the rest in the reader. The filters are kept for
// this tab, so coming back from the reader finds them as they were.
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { ChipGroup, Segmented, type Option } from "@/app/components/aloft/ui";
import { FILE_TYPE_LABELS, SESSION_LABELS } from "@/lib/resources/filenames";
import { NO_FILTERS, paperCards, paperDocuments, paperOptions, type PaperFilters } from "@/lib/resources/papers";
import { resourcePaper, resourceSubject, resourcesHref } from "@/lib/resources/catalog";
import s from "../Resources.module.css";
import { SUBJECT_ICONS } from "./resource-icons";
import { LoadError, readerHref, useLibraryDocuments } from "./use-library-documents";
import { InlineLoading, SittingsSkeleton } from "./ResourceSkeletons";
import { SimpleSwap, useSuperSimple } from "@/app/components/super-simple";

const SHORT_SESSIONS = { m: "Feb/Mar", s: "May/June", w: "Oct/Nov" } as const;
const SHORT_TYPES: Record<string, string> = { qp: "Question papers", ms: "Mark schemes", in: "Inserts", er: "Examiner reports", gt: "Grade thresholds" };

const storageKey = (code: string, component: string) => `sylf.resources.paper-filters.v1:${code}:${component}`;

function readFilters(key: string): PaperFilters {
  try {
    const kept = JSON.parse(sessionStorage.getItem(key) ?? "null") as Partial<PaperFilters> | null;
    if (!kept || typeof kept !== "object") return NO_FILTERS;
    const pick = (value: unknown) => (typeof value === "string" && /^[a-z0-9]{1,8}$/.test(value) ? value : "all");
    return { year: pick(kept.year), session: pick(kept.session), variant: pick(kept.variant), type: pick(kept.type) };
  } catch {
    return NO_FILTERS;
  }
}

export default function ResourcePaperScreen({ subjectSlug, paper: paperSegment }: { subjectSlug: string; paper: string }) {
  const { simple } = useSuperSimple();
  const subject = resourceSubject(subjectSlug);
  const paper = subject ? resourcePaper(subject, paperSegment) : null;
  const { load, retry } = useLibraryDocuments("past-papers", subject?.code ?? "");
  const key = storageKey(subject?.code ?? "", paper?.component ?? "");
  // Each paper is its own page, so the kept filters are read once when it mounts. The bar only renders once the list has
  // loaded in the browser, so the server's render never depends on them.
  const [filters, setFilters] = useState<PaperFilters>(() => (typeof window === "undefined" ? NO_FILTERS : readFilters(key)));
  const update = (change: Partial<PaperFilters>) =>
    setFilters((current) => {
      const next = { ...current, ...change };
      try {
        sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Private browsing may refuse storage; the filters still work for this visit.
      }
      return next;
    });

  const component = paper?.component ?? null;
  // The React Compiler memoizes these; the list is a few hundred files at most.
  const documents = load.state === "ready" && component ? paperDocuments(load.documents, component) : [];
  const options = paperOptions(documents);
  // A kept filter whose value this paper no longer has would hide everything; treat it as "all".
  // Super Simple hides the filter bar, so kept filters are ignored there: every paper stays reachable without a visible control.
  const active: PaperFilters = simple
    ? NO_FILTERS
    : {
        year: options.years.map(String).includes(filters.year) ? filters.year : "all",
        session: (options.sessions as string[]).includes(filters.session) ? filters.session : "all",
        variant: options.variants.includes(filters.variant) ? filters.variant : "all",
        type: options.types.includes(filters.type) ? filters.type : "all",
      };
  const years = paperCards(documents, active);
  const shown = years.reduce((n, y) => n + y.cards.length, 0);
  const filtered = active.year !== "all" || active.session !== "all" || active.variant !== "all" || active.type !== "all";

  if (!subject || !paper) return null;
  const Icon = SUBJECT_ICONS[subject.code];
  const all = <T extends string>(label: string, rest: Option<T>[]): Option<string>[] => [{ value: "all", label }, ...rest];

  return (
    <div className={s.root}>
      <nav className={s.trail} aria-label="Breadcrumb">
        <Link href={resourcesHref("past-papers", subject.slug)} className={s.back}>
          <ArrowLeft size={16} aria-hidden="true" />
          {subject.name}
        </Link>
      </nav>
      <header className={s.pageHeader}>
        <span className={s.icon} aria-hidden="true">
          {Icon ? <Icon size={22} /> : paper.component}
        </span>
        <div className={s.heading}>
          <h1>
            Paper {paper.component}: {paper.name}
          </h1>
          <p className={s.subtitle} data-simple-text="secondary">
            <span className={s.code}>
              {subject.code}/{paper.component}x
            </span>{" "}
            {subject.name} · Past papers
          </p>
        </div>
      </header>

      {load.state === "loading" ? (
        <InlineLoading label="Loading past papers">
          <SittingsSkeleton />
        </InlineLoading>
      ) : null}
      {load.state === "error" ? <LoadError retry={retry} className={s.empty} retryClassName={s.retry} /> : null}
      {load.state === "ready" && documents.length === 0 ? (
        <section className={s.empty} aria-label={`Paper ${paper.component} past papers`}>
          <p>
            <SimpleSwap simple={<>No papers yet</>}>No past papers for Paper {paper.component} yet. They appear here as they are published.</SimpleSwap>
          </p>
        </section>
      ) : null}

      {documents.length > 0 ? (
        <>
          <section className={`aloft-surface ${s.filterBar}`} data-level="raised" aria-label="Filters" data-simple-hide>
            {options.types.length > 1 ? (
              <div className={s.filter}>
                <span className={s.filterLabel}>Type</span>
                <Segmented label="Type" value={active.type} options={all("All", options.types.map((t) => ({ value: t, label: SHORT_TYPES[t] ?? FILE_TYPE_LABELS[t] ?? t })))} onChange={(type) => update({ type })} />
              </div>
            ) : null}
            {options.sessions.length > 1 ? (
              <div className={s.filter}>
                <span className={s.filterLabel}>Sitting</span>
                <Segmented label="Sitting" value={active.session} options={all("All", options.sessions.map((x) => ({ value: x, label: SHORT_SESSIONS[x], detail: SESSION_LABELS[x] })))} onChange={(session) => update({ session })} />
              </div>
            ) : null}
            {options.variants.length > 1 ? (
              <div className={s.filter}>
                <span className={s.filterLabel}>Variant</span>
                <Segmented label="Variant" value={active.variant} options={all("All", options.variants.map((v) => ({ value: v, label: v })))} onChange={(variant) => update({ variant })} />
              </div>
            ) : null}
            {options.years.length > 1 ? (
              <div className={`${s.filter} ${s.filterWide}`}>
                <span className={s.filterLabel}>Year</span>
                <ChipGroup label="Year" value={active.year} options={all("All years", options.years.map((y) => ({ value: String(y), label: String(y) })))} onChange={(year) => update({ year })} />
              </div>
            ) : null}
          </section>

          <div className={s.resultLine} data-simple-hide>
            <span aria-live="polite">
              {shown} {shown === 1 ? "result" : "results"}
            </span>
            {filtered ? (
              <button type="button" className={s.retry} onClick={() => update(NO_FILTERS)}>
                Clear filters
              </button>
            ) : null}
          </div>

          {shown === 0 ? (
            <section className={s.empty}>
              <p>Nothing matches these filters.</p>
            </section>
          ) : (
            years.map(({ year, cards }) => (
              <section key={year} className={s.yearGroup} aria-label={String(year)}>
                <h2 className={s.yearTitle}>{year}</h2>
                <ul className={s.sittingGrid}>
                  {cards.map((card) => (
                    <li key={card.key} className={`aloft-surface ${s.sittingCard}`} data-level="raised" aria-label={card.variant ? `${card.label}, variant ${card.variant}` : `${card.label}, whole sitting`}>
                      <div className={s.sittingHead}>
                        <span className={s.sittingName}>{card.label}</span>
                        <span className={s.sittingMeta}>
                          {card.variant ? (
                            <>
                              Variant {card.variant}
                              <span className={s.paperCode} data-simple-decor>
                                {subject.code}/{paper.component}
                                {card.variant}
                              </span>
                            </>
                          ) : (
                            "Whole sitting"
                          )}
                        </span>
                      </div>
                      <div className={s.sittingFiles}>
                        {card.files.map((doc) => (
                          <Link key={doc.id} href={readerHref(doc.id)} className={s.fileLink} data-primary={doc.fileType === "qp" ? "true" : undefined}>
                            {FILE_TYPE_LABELS[doc.fileType ?? ""] ?? doc.title}
                          </Link>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      ) : null}
    </div>
  );
}
