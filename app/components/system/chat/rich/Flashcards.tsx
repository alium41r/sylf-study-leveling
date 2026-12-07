"use client";

// Flashcards from a checked ```flashcards payload, as a short study session:
//
// - one card at a time: click, Space or Enter flips it; ← and → (or a swipe) move between cards;
// - once flipped, "Again" (1) puts the card back at the end of the pile and "Got it" (2) takes it out, until every card is learned;
// - then a summary: how many were right first time, with a button to study just the missed ones again, or to start over;
// - shuffle, and a list of the whole deck.
//
// The card is as tall as its taller face, so it never jumps when it turns. Everything lives only on screen; nothing is saved.
import { useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Check, ChevronLeft, ChevronRight, Layers, List, RefreshCw, RotateCcw, Shuffle, Trophy } from "lucide-react";
import ChatText from "../ChatText";
import type { Flashcard } from "@/lib/ai/sylvie/rich/payloads";
import styles from "./Rich.module.css";

/** A new order for some cards: each once, never the same order as given when there is more than one. */
export function shuffled(cards: readonly number[]): number[] {
  if (cards.length < 2) return [...cards];
  for (;;) {
    const order = [...cards];
    for (let index = order.length - 1; index > 0; index--) {
      const pick = Math.floor(Math.random() * (index + 1));
      [order[index], order[pick]] = [order[pick]!, order[index]!];
    }
    if (order.some((value, index) => value !== cards[index])) return order;
  }
}

interface Session {
  /** The cards still to learn, in the order they come up; a card marked Again goes back to the end. */
  queue: number[];
  /** Where in the queue the student is (moving with the arrows does not change the queue). */
  at: number;
  /** Every card in this round, and the ones marked Again at least once. */
  round: number[];
  missed: number[];
}
const begin = (cards: readonly number[]): Session => ({ queue: [...cards], at: 0, round: [...cards], missed: [] });

export function Flashcards({ cards }: { cards: Flashcard[] }) {
  const all = useMemo(() => cards.map((_, index) => index), [cards]);
  const [session, setSession] = useState<Session>(() => begin(all));
  const [flipped, setFlipped] = useState(false);
  const [list, setList] = useState(false);
  const [announce, setAnnounce] = useState("");
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const swiped = useRef(false);
  const hintId = `${useId()}-hint`;

  const { queue, round, missed } = session;
  const done = queue.length === 0;
  const at = Math.min(session.at, Math.max(0, queue.length - 1));
  const index = queue[at] ?? 0;
  const card = cards[index]!;
  const learned = round.length - queue.length;

  const flip = () => { setAnnounce(flipped ? "Showing the question." : "Showing the answer."); setFlipped(!flipped); };
  const go = (next: number) => { if (!queue.length) return; setSession(now => ({ ...now, at: (next + now.queue.length) % now.queue.length })); setFlipped(false); };
  const rate = (knew: boolean) => {
    setSession(now => {
      const current = now.queue[at]!;
      const rest = now.queue.filter((_, position) => position !== at);
      const queue = knew ? rest : [...rest, current];
      const missedNow = knew || now.missed.includes(current) ? now.missed : [...now.missed, current];
      // The next card is the one that moved into this place; past the end, the first.
      return { ...now, queue, missed: missedNow, at: queue.length ? (at >= queue.length ? 0 : at) : 0 };
    });
    setFlipped(false);
    setAnnounce(knew ? "Marked as learned." : "It will come back at the end.");
  };
  const restart = (cardsToStudy: readonly number[], mix = false) => { setSession(begin(mix ? shuffled(cardsToStudy) : cardsToStudy)); setFlipped(false); setList(false); };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); flip(); }
    else if (event.key === "ArrowRight") { event.preventDefault(); go(at + 1); }
    else if (event.key === "ArrowLeft") { event.preventDefault(); go(at - 1); }
    else if (flipped && event.key === "1") { event.preventDefault(); rate(false); }
    else if (flipped && event.key === "2") { event.preventDefault(); rate(true); }
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => { swiped.current = false; if (event.pointerType !== "mouse") swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId }; };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x, dy = event.clientY - start.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped.current = true; go(dx < 0 ? at + 1 : at - 1); }
  };

  const firstTry = round.length - missed.length;
  return <section className={styles.block} aria-label={`Flashcards, ${cards.length} ${cards.length === 1 ? "card" : "cards"}`}>
    <div className={styles.blockHeader}>
      <span className={styles.kind}><Layers size={13} aria-hidden="true" />Flashcards · {cards.length}</span>
      <span className={styles.spacer} />
      {cards.length > 1 && !list && !done && <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-label="Shuffle the cards" title="Shuffle"
        onClick={() => { setSession(now => ({ ...now, queue: shuffled(now.queue), at: 0 })); setFlipped(false); setAnnounce("Shuffled."); }}><Shuffle size={15} /></button>}
      <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-pressed={list} aria-label={list ? "Study one card at a time" : "See every card"} title={list ? "Study" : "See all"}
        onClick={() => setList(value => !value)}>{list ? <Layers size={15} /> : <List size={15} />}</button>
    </div>
    <span className={styles.srOnly} aria-live="polite">{announce}</span>
    {list ? <ol className={styles.cardList}>
      {cards.map((item, position) => <li key={position}>
        <div><span className={styles.faceLabel}>Q{position + 1}</span><ChatText content={item.front} compact /></div>
        <div><span className={styles.faceLabel}>Answer</span><ChatText content={item.back} compact /></div>
      </li>)}
    </ol> : done ? <div className={styles.finished} role="status">
      <Trophy size={26} aria-hidden="true" />
      <p className={styles.finishedTitle}>All {round.length} learned</p>
      <p className={styles.soft} style={{ margin: 0 }}>{firstTry === round.length ? "Every card right first time." : `${firstTry} of ${round.length} right first time · ${missed.length} needed another go.`}</p>
      <div className={styles.row} style={{ justifyContent: "center" }}>
        {missed.length > 0 && <button type="button" className={styles.primary} onClick={() => restart(missed, true)}><RefreshCw size={14} />Study the {missed.length} missed</button>}
        <button type="button" className={missed.length ? styles.button : styles.primary} onClick={() => restart(all)}><RotateCcw size={14} />Start over</button>
      </div>
    </div> : <div className={styles.deck}>
      <div className={styles.deckStatus}>
        <span>Card {at + 1} of {queue.length}{queue.length !== round.length ? ` · ${queue.length} to learn` : ""}</span>
        <span>{learned} / {round.length} learned</span>
      </div>
      <div className={styles.progressTrack} aria-hidden="true"><div className={styles.progressFill} style={{ width: `${(learned / Math.max(1, round.length)) * 100}%` }} /></div>
      {/* A focusable card rather than a <button>: its faces are Markdown blocks (with maths), which a button may not contain. The face showing is its name. */}
      <div role="button" tabIndex={0} aria-describedby={hintId} className={`${styles.flashcard} ${flipped ? styles.flipped : ""}`}
        onClick={() => { if (swiped.current) { swiped.current = false; return; } flip(); }} onKeyDown={onKeyDown} onPointerDown={onPointerDown} onPointerUp={onPointerUp}
        onPointerCancel={() => { swipe.current = null; }}>
        <div className={styles.flashInner}>
          <div className={styles.face} aria-hidden={flipped}><span className={styles.faceLabel}>Question</span><div className={styles.faceText}><ChatText content={card.front} /></div><span className={styles.faceHint} aria-hidden="true">Tap to see the answer</span></div>
          <div className={`${styles.face} ${styles.back}`} aria-hidden={!flipped}><span className={styles.faceLabel}>Answer</span><div className={styles.faceText}><ChatText content={card.back} /></div></div>
        </div>
      </div>
      <div className={styles.deckControls}>
        <button type="button" className={styles.iconBtn} aria-label="Previous card" disabled={queue.length < 2} onClick={() => go(at - 1)}><ChevronLeft size={16} /></button>
        {flipped ? <div className={styles.rating}>
          <button type="button" className={`${styles.button} ${styles.again}`} onClick={() => rate(false)} title="Again (1)"><RotateCcw size={14} />Again</button>
          <button type="button" className={`${styles.button} ${styles.gotIt}`} onClick={() => rate(true)} title="Got it (2)"><Check size={14} />Got it</button>
        </div> : <button type="button" className={`${styles.button} ${styles.flipButton}`} onClick={flip}>Show answer</button>}
        <button type="button" className={styles.iconBtn} aria-label="Next card" disabled={queue.length < 2} onClick={() => go(at + 1)}><ChevronRight size={16} /></button>
      </div>
      <p id={hintId} className={styles.hint}>Space flips · ← → move{flipped ? " · 1 Again · 2 Got it" : ""}</p>
    </div>}
  </section>;
}
