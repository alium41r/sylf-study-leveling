"use client";
// Past papers › a subject: one squircle card per paper of the syllabus, saying which years it has. A paper with nothing
// published yet shows, but does not open.
import Link from "next/link";
import { paperSummary, type LibraryDocument } from "@/lib/resources/papers";
import { resourcesHref, type ResourceSubject } from "@/lib/resources/catalog";
import s from "../Resources.module.css";
import { LoadError, useLibraryDocuments } from "./use-library-documents";

export default function ResourcePaperGrid({ subject }: { subject: ResourceSubject }) {
  const { load, retry } = useLibraryDocuments("past-papers", subject.code);
  const documents: readonly LibraryDocument[] = load.state === "ready" ? load.documents : [];
  return (
    <>
      {load.state === "error" ? <LoadError retry={retry} className={s.empty} retryClassName={s.retry} /> : null}
      <ul className={s.paperGrid} aria-label={`${subject.name} papers`} aria-busy={load.state === "loading"} data-count={subject.papers.length}>
        {subject.papers.map((paper) => {
          const summary = paperSummary(documents, paper.component);
          const ready = load.state === "ready";
          const body = (
            <>
              <span className={s.paperNumber} aria-hidden="true">
                {paper.component}
              </span>
              <span className={s.text}>
                <span className={s.title}>Paper {paper.component}</span>
                <span className={s.detail}>{paper.name}</span>
                <span className={s.paperCount}>
                  {!ready
                    ? load.state === "loading" ? <span className={s.bone} style={{ width: 96, height: 12, marginTop: 2 }} aria-hidden="true" /> : " "
                    : summary.papers === 0
                      ? "Coming soon"
                      : `${summary.first === summary.last ? summary.first : `${summary.first}–${summary.last}`} · ${summary.papers} ${summary.papers === 1 ? "paper" : "papers"}`}
                </span>
              </span>
            </>
          );
          return (
            <li key={paper.component} className={s.cell}>
              {ready && summary.papers > 0 ? (
                <Link href={resourcesHref("past-papers", subject.slug, paper.component)} className={`aloft-surface ${s.card} ${s.paperCard}`} data-level="raised">
                  {body}
                </Link>
              ) : (
                <div className={`aloft-surface ${s.card} ${s.paperCard}`} data-level="raised" data-empty="true">
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
