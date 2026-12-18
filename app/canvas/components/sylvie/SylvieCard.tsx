"use client";
// One of Sylvie's cards on the canvas: a float surface in the world layer, under the camera's one transform, so a pan or zoom lays
// nothing out. The title row moves it; the drop is kept by the canvas owner, snapped to the grid. Below the overview zoom it shows only
// its title. Markdown is the app's own chat renderer, loaded on demand.
import { lazy, memo, Suspense, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { IconButton, Icon, type GlyphName } from "@/app/canvas/components/ui";
import type { LiveCamera } from "@/app/canvas/components/shell-contracts";
import { copyText } from "./copy";
import { useSylvieCanvas, type PlacedCard } from "./SylvieCanvasProvider";
import { branchLabel, sourceLine, stepWords } from "./turns";
import styles from "./Sylvie.module.css";

const ChatText = lazy(() => import("@/app/components/system/chat/ChatText"));

const KIND_ICON: Record<PlacedCard["kind"], GlyphName> = { question: "pointer", card: "sylvie", answer: "sylvie", status: "sylvie", proposal: "check", step: "circle", ask: "sylvie", source: "search" };
const STEP_ICON: Record<string, GlyphName> = { pending: "circle", searching: "search", reading: "paper", thinking: "sylvie", done: "check", failed: "warning" };

function Body({ card }: { card: PlacedCard }) {
  const session = useSylvieCanvas();
  if (card.kind === "question" || card.kind === "status") return <p className={styles.plain}>{card.body}</p>;
  if (card.kind === "step" && card.step) {
    return <div className={styles.step} data-status={card.step.status}><Icon name={STEP_ICON[card.step.status] ?? "circle"} size={14} /><span>{card.step.title}</span><span className={styles.stepWords}>{stepWords(card.step)}</span>
      {card.step.status === "failed" && session ? <button type="button" className={styles.link} onClick={() => void session.retry(card.step!)}>Try again</button> : null}</div>;
  }
  if (card.kind === "source" && card.sources) {
    return <ul className={styles.sources}>{card.sources.slice(0, 4).map((source) => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer noopener">{source.title || source.site}</a><span>{source.site}</span></li>)}
      {card.sources.length > 4 ? <li className={styles.more}>{sourceLine(card.sources)}</li> : null}</ul>;
  }
  if (card.kind === "ask" && card.ask) {
    const { question, answerable, answer } = card.ask;
    return <div className={styles.askCard}><p className={styles.plain}>{question.text}</p>
      {answer ? <p className={styles.answered}>{answer}</p> : answerable && session ? <div className={styles.choices}>
        {question.choices.map((choice) => <button key={choice} type="button" className={styles.choice} onClick={() => void session.answer(question, choice)}>{choice}</button>)}
        {question.allowFree ? <button type="button" className={styles.choice} onClick={() => session.answerInOwnWords(question)}>Or say it in your words</button> : null}
      </div> : null}</div>;
  }
  return <Suspense fallback={<div className={`${styles.skeleton} sylf-shimmer`} aria-busy="true" />}><div className={styles.markdown}><ChatText content={card.body} compact /></div></Suspense>;
}

export const SylvieCard = memo(function SylvieCard({ card, overview, camera }: { card: PlacedCard; overview: boolean; camera: LiveCamera }) {
  const session = useSylvieCanvas();
  const root = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ px: number; py: number; zoom: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const report = session?.reportHeight;

  useEffect(() => {
    const node = root.current;
    if (!node || !report || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => report(card.key, node.offsetHeight));
    observer.observe(node);
    report(card.key, node.offsetHeight);
    return () => observer.disconnect();
  }, [report, card.key]);

  const down = useCallback((event: ReactPointerEvent) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest("button")) return;
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    start.current = { px: event.clientX, py: event.clientY, zoom: camera.get().zoom || 1 };
    session?.setFollow(false);
  }, [camera, session]);
  const moveTo = useCallback((event: ReactPointerEvent) => {
    const begun = start.current;
    if (!begun) return;
    setDrag({ x: (event.clientX - begun.px) / begun.zoom, y: (event.clientY - begun.py) / begun.zoom });
  }, []);
  const up = useCallback((event: ReactPointerEvent) => {
    const begun = start.current;
    start.current = null;
    if (!begun) return;
    const dx = (event.clientX - begun.px) / begun.zoom;
    const dy = (event.clientY - begun.py) / begun.zoom;
    setDrag(null);
    if (Math.abs(dx) + Math.abs(dy) > 2) session?.move(card.key, card.rect.x + dx, card.rect.y + dy);
  }, [card.key, card.rect.x, card.rect.y, session]);

  if (!session) return null;
  const label = branchLabel(card.branch);
  const x = card.rect.x + (drag?.x ?? 0);
  const y = card.rect.y + (drag?.y ?? 0);
  const copyable = card.kind === "card" || card.kind === "answer";
  return (
    <div ref={root} className={styles.card} data-kind={card.kind} data-open={card.open || undefined} data-overview={overview || undefined} data-dragging={drag ? true : undefined}
      data-provisional={card.provisional || undefined} role="group" aria-label={card.title}
      style={{ width: card.rect.width, transform: `translate3d(${x}px, ${y}px, 0)` }} onPointerDown={(event) => event.stopPropagation()}>
      <div className={styles.cardBar} onPointerDown={down} onPointerMove={moveTo} onPointerUp={up} onPointerCancel={up}>
        <Icon name={KIND_ICON[card.kind]} size={14} />
        <span className={styles.cardTitle}>{card.title}</span>
        {label ? <span className={styles.cardLabel}>{label}</span> : null}
        {!overview ? <span className={styles.cardActions}>
          {copyable ? <IconButton icon={copied ? "check" : "copy"} label="Copy" size="small" bare onClick={() => { void copyText(card.body).then((ok) => { if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1400); } }); }} /> : null}
          {card.kind === "card" || card.kind === "answer" ? <IconButton icon="sylvie" label="Ask about this" size="small" bare onClick={() => session.askAbout(card.title)} /> : null}
          <IconButton icon="close" label="Remove from canvas" size="small" bare onClick={() => session.hide(card.key)} />
        </span> : null}
      </div>
      {!overview ? <div className={styles.cardBody}><Body card={card} />{card.open ? <span className={styles.writing} aria-hidden="true" /> : null}{card.truncated ? <p className={styles.plain}>This card was cut short.</p> : null}</div> : null}
    </div>
  );
});
