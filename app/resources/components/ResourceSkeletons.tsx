"use client";
// Loading shapes for Resources. Each one is drawn from the same classes as the screen it stands in for, so the real content
// lands exactly where its outline was and nothing jumps. They wait a beat (LOADING_DELAY_MS) before showing, so a fast or
// cached load never flashes grey; the reserved height keeps the page still meanwhile.
import { useParams } from "next/navigation";
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { markReaderOpen } from "@/app/components/reader-presence";
import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import s from "../Resources.module.css";

type Bone = { w?: number | string; h?: number; r?: number; style?: CSSProperties };

function B({ w = "100%", h = 14, r, style }: Bone) {
  return <span className={s.bone} style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden="true" />;
}

/** Holds the space until the delay passes, then shows the outline; announces once, politely. */
function Deferred({ label, children, minHeight = 320 }: { label: string; children: ReactNode; minHeight?: number }) {
  const { showSkeleton } = useDeferredLoading(true);
  return (
    <div className={s.skeleton} role="status" aria-live="polite" aria-busy="true" aria-label={label} style={{ minHeight }} data-shown={showSkeleton ? "true" : undefined}>
      <span className="sr-only">{label}</span>
      {showSkeleton ? children : null}
    </div>
  );
}

function Header({ trail = true, icon = true }: { trail?: boolean; icon?: boolean }) {
  return (
    <>
      {trail ? (
        <div className={s.trail}>
          <B w={128} h={16} />
        </div>
      ) : null}
      <div className={s.pageHeader}>
        {icon ? <B w={48} h={48} r={14} /> : null}
        <div className={s.heading} style={{ gap: 10 }}>
          <B w="min(340px, 70%)" h={30} r={8} />
          <B w="min(240px, 50%)" h={14} />
        </div>
      </div>
    </>
  );
}

type GridKind = "section" | "subject" | "paper" | "doc";
const GRID: Record<GridKind, string> = { section: s.grid, subject: s.subjectGrid, paper: s.paperGrid, doc: s.docGrid };
const CARD: Record<GridKind, string> = { section: "", subject: s.subjectCard, paper: s.paperCard, doc: s.docCard };

export function CardGridSkeleton({ kind, count }: { kind: GridKind; count: number }) {
  return (
    <ul className={GRID[kind]} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className={s.cell}>
          <div className={`aloft-surface ${s.card} ${CARD[kind]}`} data-level="raised" data-skeleton="true">
            {kind === "doc" ? null : <B w={kind === "paper" ? 40 : 44} h={kind === "paper" ? 40 : 44} r={12} />}
            <span className={s.text} style={{ gap: 8 }}>
              <B w="62%" h={16} />
              <B w="84%" h={12} />
              {kind === "doc" ? null : <B w="40%" h={12} />}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function SittingsSkeleton() {
  return (
    <>
      <div className={`aloft-surface ${s.filterBar}`} data-level="raised" data-skeleton="true" aria-hidden="true">
        {[180, 150, 110].map((w, i) => (
          <div key={i} className={s.filter}>
            <B w={52} h={10} />
            <B w={w} h={34} r={10} />
          </div>
        ))}
        <div className={`${s.filter} ${s.filterWide}`}>
          <B w={40} h={10} />
          <B w="min(560px, 100%)" h={34} r={10} />
        </div>
      </div>
      <B w={70} h={12} />
      <div className={s.yearGroup} aria-hidden="true">
        <B w={64} h={22} r={6} />
        <ul className={s.sittingGrid}>
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i} className={`aloft-surface ${s.sittingCard}`} data-level="raised" data-skeleton="true">
              <div className={s.sittingHead} style={{ gap: 8 }}>
                <B w="58%" h={16} />
                <B w="40%" h={12} />
              </div>
              <div className={s.sittingFiles}>
                <B w={118} h={34} r={999} />
                <B w={104} h={34} r={999} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export function BuilderSkeleton() {
  return (
    <div className={`aloft-surface ${s.builderSkeleton}`} data-level="raised" aria-hidden="true">
      <div className={s.builderSkeletonBar}>
        <B w={210} h={34} r={10} />
        <B w={170} h={34} r={10} />
      </div>
      {[5, 6, 3].map((n, g) => (
        <div key={g} className={s.builderSkeletonGroup}>
          <B w={190} h={12} />
          <div className={s.builderSkeletonGrid}>
            {Array.from({ length: n }, (_, i) => (
              <B key={i} h={56} r={14} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** A worksheet before it opens: its title, actions and the list of questions. */
export function WorksheetSkeleton() {
  return (
    <>
      <div className={s.pageHeader} style={{ justifyContent: "space-between" }}>
        <div className={s.heading} style={{ gap: 10 }}>
          <B w="min(380px, 70%)" h={30} r={8} />
          <B w="min(260px, 50%)" h={14} />
        </div>
        <B w={132} h={40} r={999} />
      </div>
      <ul className={s.listSkeleton} aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <li key={i} className={`aloft-surface ${s.listSkeletonRow}`} data-level="raised">
            <B w={28} h={28} r={999} />
            <span className={s.text} style={{ gap: 8, flex: 1 }}>
              <B w="38%" h={14} />
              <B w="22%" h={11} />
            </span>
            <B w={64} h={28} r={10} />
          </li>
        ))}
      </ul>
    </>
  );
}

/** Any Resources screen that is still reading: holds the space, then shows the given outline. */
export function InlineLoading({ label, children, minHeight }: { label: string; children: ReactNode; minHeight?: number }) {
  return (
    <Deferred label={label} minHeight={minHeight}>
      {children}
    </Deferred>
  );
}

/** The reader's slim bar over one page-shaped sheet. */
export function ReaderSkeleton() {
  return (
    <div className={s.readerSkeleton} aria-hidden="true">
      <div className={s.readerSkeletonBar}>
        <B w={28} h={28} r={8} />
        <span className={s.readerSkeletonTools}>
          {Array.from({ length: 6 }, (_, i) => (
            <B key={i} w={28} h={28} r={8} />
          ))}
        </span>
        <B w={28} h={28} r={8} />
      </div>
      <div className={s.readerSkeletonStage}>
        <div className={s.readerSkeletonPage}>
          <B w="46%" h={18} />
          <B w="72%" h={12} />
          <B w="64%" h={12} />
          <B w="80%" h={12} />
          <B w="58%" h={12} />
        </div>
      </div>
    </div>
  );
}

export function ReaderLoading({ label = "Opening document" }: { label?: string }) {
  const { showSkeleton } = useDeferredLoading(true);
  // Like the reader itself, its outline owns the top of the screen: the floating fullscreen button steps aside.
  useEffect(() => markReaderOpen(), []);
  return (
    <div className={s.reader} role="status" aria-live="polite" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}</span>
      {showSkeleton ? <ReaderSkeleton /> : <div />}
    </div>
  );
}

/** Route loading for every Resources address, shaped by where it is going. */
export default function ResourcesLoading({ shape }: { shape: "home" | "section" | "subject" | "paper" | "worksheet" }) {
  const params = useParams<{ section?: string }>();
  if (shape === "worksheet")
    return (
      <div className={s.root}>
        <Deferred label="Loading worksheet">
          <div className={s.trail}>
            <B w={150} h={16} />
          </div>
          <WorksheetSkeleton />
        </Deferred>
      </div>
    );
  if (shape === "home")
    return (
      <div className={s.root}>
        <Deferred label="Loading Resources">
          <Header trail={false} icon={false} />
          <CardGridSkeleton kind="section" count={4} />
        </Deferred>
      </div>
    );
  if (shape === "section")
    return (
      <div className={s.root}>
        <Deferred label="Loading subjects">
          <Header icon={false} />
          <CardGridSkeleton kind="subject" count={6} />
        </Deferred>
      </div>
    );
  if (shape === "paper")
    return (
      <div className={s.root}>
        <Deferred label="Loading past papers">
          <Header />
          <SittingsSkeleton />
        </Deferred>
      </div>
    );
  const section = params?.section;
  return (
    <div className={s.root}>
      <Deferred label={section === "worksheet-generator" ? "Loading worksheet generator" : "Loading papers"}>
        <Header />
        {section === "worksheet-generator" ? <BuilderSkeleton /> : section === "past-papers" ? <CardGridSkeleton kind="paper" count={4} /> : <CardGridSkeleton kind="doc" count={6} />}
      </Deferred>
    </div>
  );
}
