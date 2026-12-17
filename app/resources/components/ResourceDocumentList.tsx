"use client";
// A subject's published topicals or notes: a grid of cards, each opening the Resources reader. Past papers are browsed paper
// by paper instead (ResourcePaperGrid).
import Link from "next/link";
import { FileText } from "lucide-react";
import type { ResourceSection, ResourceSubject } from "@/lib/resources/catalog";
import s from "../Resources.module.css";
import { LoadError, readerHref, useLibraryDocuments } from "./use-library-documents";
import { CardGridSkeleton, InlineLoading } from "./ResourceSkeletons";

export default function ResourceDocumentList({ section, subject }: { section: ResourceSection; subject: ResourceSubject }) {
  const { load, retry } = useLibraryDocuments(section.id, subject.code);
  if (load.state === "loading")
    return (
      <InlineLoading label={`Loading ${section.plural}`}>
        <CardGridSkeleton kind="doc" count={6} />
      </InlineLoading>
    );
  if (load.state === "error") return <LoadError retry={retry} className={s.empty} retryClassName={s.retry} />;
  if (load.documents.length === 0) {
    return (
      <section className={s.empty} aria-label={`${section.title} for ${subject.name}`}>
        <p data-simple-hide>No {section.plural} for {subject.name} yet. They appear here as they are published.</p>
        <p data-simple-only>No {section.plural} yet</p>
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
              {doc.pageCount ? <span className={s.detail} data-simple-text="secondary">{doc.pageCount} pages</span> : null}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
