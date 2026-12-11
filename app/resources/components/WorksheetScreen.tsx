"use client";
// One worksheet: the questions the engine chose, each with where it is from and why it is there, ready to swap or remove; then
// Open composes the PDF in the browser and shows it in the Resources reader, with ink kept under `worksheet:<id>` and the
// worksheet's index (chapters, questions, mark schemes) in a drawer at the reader's edge.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Repeat, RefreshCw, Shuffle, Sparkles, Target, Trash2, TrendingDown, X } from "lucide-react";
import { useAuth } from "@/app/components/AuthProvider";
import { Button, IconButton } from "@/app/components/aloft/ui";
import Reader from "@/app/components/pdf-reader/Reader";
import { apiFetch } from "@/lib/api-transport";
import { RESOURCE_SUBJECTS, resourcesHref } from "@/lib/resources/catalog";
import type { WorksheetDetail, WorksheetIndexChapter } from "@/lib/resources/worksheets/views";
import { buildWorksheetPdf } from "@/lib/resources/worksheets/compose-client";
import WorksheetIndex from "./WorksheetIndex";
import r from "../Resources.module.css";
import s from "./Worksheets.module.css";
import { InlineLoading, WorksheetSkeleton } from "./ResourceSkeletons";

type Detail = Omit<WorksheetDetail, "documents">;
type Load = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; detail: Detail };
type Opened = { state: "closed" } | { state: "building"; progress: number } | { state: "open"; bytes: Uint8Array; key: string; index: WorksheetIndexChapter[] } | { state: "failed"; message: string };

const REASONS = {
  cover: { icon: Target, label: "Covers a concept" },
  practice: { icon: Repeat, label: "Practice" },
  weak: { icon: TrendingDown, label: "A weak concept" },
  asked: { icon: Sparkles, label: "Asked for" },
} as const;

export default function WorksheetScreen({ worksheetId }: { worksheetId: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [opened, setOpened] = useState<Opened>({ state: "closed" });
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    let live = true;
    apiFetch(`/api/resources/worksheets/${encodeURIComponent(worksheetId)}`, { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as Detail & { error?: string };
        if (!live) return;
        if (response.ok) setLoad({ state: "ready", detail: body });
        else setLoad({ state: "error", message: response.status === 404 ? "This worksheet is not available." : body.error ?? "The worksheet could not be opened." });
      })
      .catch(() => live && setLoad({ state: "error", message: "The worksheet could not be opened. Check your connection." }));
    return () => {
      live = false;
    };
  }, [worksheetId, version]);

  useEffect(() => () => abort.current?.abort(), []);

  const edit = async (index: number, change: "swap" | "remove") => {
    setPending(index);
    setNotice(null);
    try {
      const response = await apiFetch(`/api/resources/worksheets/${worksheetId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [change]: index }) });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.ok) setVersion((v) => v + 1);
      else setNotice(body.error ?? "That could not be changed.");
    } catch {
      setNotice("That could not be changed. Check your connection.");
    } finally {
      setPending(null);
    }
  };

  const shuffle = async (detail: Detail) => {
    setNotice(null);
    const response = await apiFetch("/api/resources/worksheets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...detail.request, seed: ((detail.request.seed ?? 0) + 7919) % 2147483647, title: detail.title }),
    }).catch(() => null);
    const body = (await response?.json().catch(() => ({}))) as { id?: string; error?: string } | undefined;
    if (response?.ok && body?.id) router.replace(`/resources/worksheets/${body.id}`);
    else setNotice(body?.error ?? "A new set could not be made.");
  };

  const remove = async (detail: Detail) => {
    const response = await apiFetch(`/api/resources/worksheets/${worksheetId}`, { method: "DELETE" }).catch(() => null);
    const subject = RESOURCE_SUBJECTS.find((x) => x.code === detail.subject);
    if (response?.ok) router.replace(subject ? resourcesHref("worksheet-generator", subject.slug) : "/resources");
    else setNotice("The worksheet could not be removed.");
  };

  const open = async (detail: Detail) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setOpened({ state: "building", progress: 0 });
    try {
      const response = await apiFetch(`/api/resources/worksheets/${worksheetId}?files=1`, { cache: "no-store", signal: controller.signal });
      const files = (await response.json().catch(() => ({}))) as Detail & { sources?: Record<string, string>; error?: string };
      if (!response.ok || !files.sources) throw new Error(files.error ?? "The worksheet could not be opened.");
      const bytes = await buildWorksheetPdf({ title: detail.title, pages: files.pages, sources: files.sources }, controller.signal, (done, total) =>
        setOpened({ state: "building", progress: done / total }),
      );
      // The document key changes with the questions, so a swapped worksheet never reuses an older composition.
      // The index comes with the pages it was laid out with, so it always points at the composed pages.
      setOpened({ state: "open", bytes, key: `worksheet:${worksheetId}:v${version}`, index: files.index ?? [] });
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
      setOpened({ state: "failed", message: (error as Error).message || "The worksheet could not be built." });
    }
  };

  if (opened.state === "open" && user && load.state === "ready") {
    const { bytes, index } = opened;
    return (
      <div className={r.reader}>
        <Reader
          pdf={{ key: opened.key, bytes: async () => bytes.slice() }}
          annotationKey={`worksheet:${worksheetId}`}
          owner={String(user.id)}
          title={load.detail.title}
          onClose={() => setOpened({ state: "closed" })}
          aside={index.length ? (nav) => <WorksheetIndex index={index} page={nav.page} goTo={nav.goTo} /> : undefined}
        />
      </div>
    );
  }

  if (load.state !== "ready")
    return (
      <div className={r.root}>
        {load.state === "error" ? (
          <div className={r.empty} role="alert">
            <p>
              {load.message} <Link href="/resources" className={r.retry}>Back to Resources</Link>
            </p>
          </div>
        ) : (
          <InlineLoading label="Loading worksheet">
            <WorksheetSkeleton />
          </InlineLoading>
        )}
      </div>
    );

  const { detail } = load;
  const subject = RESOURCE_SUBJECTS.find((x) => x.code === detail.subject);
  const building = opened.state === "building";
  return (
    <div className={r.root}>
      <nav className={r.trail} aria-label="Breadcrumb">
        <Link href={subject ? resourcesHref("worksheet-generator", subject.slug) : "/resources"} className={r.back}>
          <ArrowLeft size={16} aria-hidden="true" />
          {subject ? subject.name : "Resources"}
        </Link>
      </nav>
      <header className={`${r.pageHeader} ${s.sheetHeader}`}>
        <div className={r.heading}>
          <h1>{detail.title}</h1>
          <p className={r.subtitle}>{detail.summary}</p>
        </div>
        <div className={s.sheetActions}>
          <IconButton label="New set" icon={<Shuffle size={16} />} onClick={() => shuffle(detail)} disabled={building} />
          <IconButton label="Delete" icon={<Trash2 size={16} />} onClick={() => remove(detail)} disabled={building} />
          <Button variant="solid" icon={<BookOpen size={16} aria-hidden="true" />} onClick={() => open(detail)} disabled={building}>
            {building ? `${Math.round(opened.progress * 100)}%` : "Open"}
          </Button>
        </div>
      </header>
      {opened.state === "failed" ? (
        <p className={s.error} role="alert">
          {opened.message}
        </p>
      ) : null}
      {notice ? (
        <p className={s.error} role="status">
          {notice}
        </p>
      ) : null}
      <ol className={s.items}>
        {detail.items.map((item, n) => {
          const reason = REASONS[item.reason] ?? REASONS.practice;
          const Icon = reason.icon;
          const showChapter = n === 0 || detail.items[n - 1].chapter !== item.chapter;
          return (
            <li key={`${item.index}:${item.partIds.join(".")}`} className={s.itemWrap}>
              {showChapter ? <h2 className={s.chapterTitle}>{item.chapter}</h2> : null}
              <div className={`aloft-surface ${s.item}`} data-level="raised" aria-busy={pending === item.index}>
                <span className={s.itemNumber}>{n + 1}</span>
                <span className={s.itemText}>
                  <span className={s.itemSource}>{item.source}</span>
                </span>
                <span className={s.reason} title={reason.label} aria-label={reason.label}>
                  <Icon size={15} aria-hidden="true" />
                </span>
                <IconButton label="Swap" icon={<RefreshCw size={15} />} disabled={pending !== null || building} onClick={() => edit(item.index, "swap")} />
                <IconButton label="Remove" icon={<X size={15} />} disabled={pending !== null || building || detail.items.length === 1} onClick={() => edit(item.index, "remove")} />
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
