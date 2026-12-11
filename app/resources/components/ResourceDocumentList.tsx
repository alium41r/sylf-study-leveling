"use client";
// A subject's published topicals or notes: a grid of cards, each opening the Resources reader. Past papers are browsed paper
// by paper instead (ResourcePaperGrid).
import Link from "next/link";
import { FileText } from "lucide-react";
import type { ResourceSection, ResourceSubject } from "@/lib/resources/catalog";
import s from "../Resources.module.css";
import { LoadError, readerHref, useLibraryDocuments } from "./use-library-documents";

export default function ResourceDocumentList({ section, subject }: { section: ResourceSection; subject: ResourceSubject }) {
  const { load, retry } = useLibraryDocuments(section.id, subject.code);
  if (load.state === "loading") return <p className={s.status} aria-live="polite">Loading {section.plural}…</p>;
  if (load.state === "error") return <LoadError retry={retry} className={s.empty} retryClassName={s.retry} />;
  if (load.documents.length === 0) {
    return (
      <section className={s.empty} aria-label={`${section.title} for ${subject.name}`}>
        <p>No {section.plural} for {subject.name} yet. They appear here as they are published.</p>
      </section>
    );
  }
  return (
    <ul className={s.docGrid} aria-label={`${section.title} for ${subject.name}`}>
      {load.documents.map((doc) => (
        <li key={doc.id} className={s.cell}>
          <Link href={readerHref(doc.id)} className={`aloft-surface ${s.card} ${s.docCard}`} data-level="raised">
            <FileText size={18} aria-hidden="true" className={s.docIcon} />
            <span className={s.text}>
              <span className={s.docTitle}>{doc.title}</span>
              {doc.pageCount ? <span className={s.detail}>{doc.pageCount} pages</span> : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
