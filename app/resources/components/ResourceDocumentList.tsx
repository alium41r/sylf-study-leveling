"use client";
// A subject's published documents in one Resources section. Past papers are grouped by year and sitting, each row carrying a
// paper's question paper and mark scheme; topicals and notes are a plain list. Every link opens the Resources reader.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChipGroup, Disclosure } from "@/app/components/aloft/ui";
import { apiFetch } from "@/lib/api-transport";
import { FILE_TYPE_LABELS } from "@/lib/resources/filenames";
import { groupPastPapers, paperComponents, type LibraryDocument } from "@/lib/resources/papers";
import type { ResourceSection, ResourceSubject } from "@/lib/resources/catalog";
import s from "../Resources.module.css";

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; documents: LibraryDocument[] };

export const readerHref = (id: string) => `/resources/read/${id}`;

export default function ResourceDocumentList({ section, subject }: { section: ResourceSection; subject: ResourceSubject }) {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const query = new URLSearchParams({ section: section.id, subject: subject.code });
    apiFetch(`/api/resources/documents?${query}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const body = (await response.json()) as { documents: LibraryDocument[] };
        if (live) setLoad({ state: "ready", documents: body.documents });
      })
      .catch(() => live && setLoad({ state: "error" }));
    return () => {
      live = false;
    };
  }, [section.id, subject.code, attempt]);

  if (load.state === "loading") return <p className={s.status} aria-live="polite">Loading {section.plural}…</p>;
  if (load.state === "error") {
    return (
      <div className={s.empty}>
        <p>
          The list could not be loaded.{" "}
          <button type="button" className={s.retry} onClick={() => { setLoad({ state: "loading" }); setAttempt((n) => n + 1); }}>
            Try again
          </button>
        </p>
      </div>
    );
  }
  if (load.documents.length === 0) {
    return (
      <section className={s.empty} aria-label={`${section.title} for ${subject.name}`}>
        <p>No {section.plural} for {subject.name} yet. They appear here as they are published.</p>
      </section>
    );
  }
  if (section.id === "past-papers") return <PastPaperList documents={load.documents} subject={subject} />;
  return (
    <ul className={s.docList} aria-label={`${section.title} for ${subject.name}`}>
      {load.documents.map((doc) => (
        <li key={doc.id}>
          <Link href={readerHref(doc.id)} className={s.docRow}>
            <span className={s.docTitle}>{doc.title}</span>
            {doc.pageCount ? <span className={s.docMeta}>{doc.pageCount} pages</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function PastPaperList({ documents, subject }: { documents: LibraryDocument[]; subject: ResourceSubject }) {
  const components = useMemo(() => paperComponents(documents), [documents]);
  const [paper, setPaper] = useState("all");
  const years = useMemo(() => groupPastPapers(documents, paper === "all" ? null : paper), [documents, paper]);
  const options = [{ value: "all", label: "All papers" }, ...components.map((c) => ({ value: c, label: `Paper ${c}` }))];
  return (
    <div className={s.papers}>
      {components.length > 1 ? <ChipGroup label="Paper" value={paper} options={options} onChange={setPaper} /> : null}
      {years.map(({ year, sittings }, index) => (
        <Disclosure key={`${paper}-${year}`} title={String(year)} detail={`${sittings.reduce((n, x) => n + x.papers.length, 0)} papers`} defaultOpen={index === 0}>
          {sittings.map((sitting) => (
            <section key={sitting.session} className={s.sitting} aria-label={sitting.label}>
              <h3 className={s.sittingTitle}>{sitting.label}</h3>
              <ul className={s.paperRows}>
                {sitting.papers.map((row) => (
                  <li key={`${row.component}${row.variant ?? ""}`} className={s.paperRow}>
                    <span className={s.paperName}>
                      Paper {row.component}
                      {row.variant ? <span className={s.docMeta}> · Variant {row.variant}</span> : null}
                      <span className={s.paperCode}>
                        {subject.code}/{row.component}
                        {row.variant ?? ""}
                      </span>
                    </span>
                    <span className={s.paperFiles}>
                      {(["qp", "ms", "in"] as const)
                        .filter((type) => row.files[type])
                        .map((type) => (
                          <Link key={type} href={readerHref(row.files[type].id)} className={s.fileLink} data-primary={type === "qp" ? "true" : undefined}>
                            {FILE_TYPE_LABELS[type]}
                          </Link>
                        ))}
                    </span>
                  </li>
                ))}
              </ul>
              {sitting.extras.length ? (
                <p className={s.extras}>
                  {sitting.extras.map((doc) => (
                    <Link key={doc.id} href={readerHref(doc.id)} className={s.fileLink}>
                      {FILE_TYPE_LABELS[doc.fileType ?? ""] ?? doc.title}
                    </Link>
                  ))}
                </p>
              ) : null}
            </section>
          ))}
        </Disclosure>
      ))}
    </div>
  );
}
