"use client";

// Flashcards from a checked ```flashcards payload: one card at a time, click (or Enter/Space) to flip, arrows to move, shuffle, or see the
// whole deck as a list. Which card shows and what is flipped live only on screen; nothing is saved.
import { useMemo, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, Layers, List, RotateCcw, Shuffle } from "lucide-react";
import ChatText from "../ChatText";
import type { Flashcard } from "@/lib/ai/sylvie/rich/payloads";
import styles from "./Rich.module.css";

/** A new order for the deck: every card once, never the same order as `current` when there is more than one card. */
function shuffled(count: number, current: readonly number[]): number[] {
  if (count < 2) return [...current];
  for (;;) {
    const order = Array.from({ length: count }, (_, index) => index);
    for (let index = count - 1; index > 0; index--) {
      const pick = Math.floor(Math.random() * (index + 1));
      [order[index], order[pick]] = [order[pick]!, order[index]!];
    }
    if (order.some((value, index) => value !== current[index])) return order;
  }
}

export function Flashcards({ cards }: { cards: Flashcard[] }) {
  const [order, setOrder] = useState<number[]>(() => cards.map((_, index) => index));
  const [at, setAt] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [list, setList] = useState(false);
  const deck = useMemo(() => order.filter((index) => index < cards.length), [order, cards.length]);
  const position = Math.min(at, deck.length - 1);
  const card = cards[deck[position] ?? 0]!;
  const go = (next: number) => { setAt(Math.max(0, Math.min(deck.length - 1, next))); setFlipped(false); };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setFlipped(value => !value); }
    if (event.key === "ArrowRight") { event.preventDefault(); go(position + 1); }
    if (event.key === "ArrowLeft") { event.preventDefault(); go(position - 1); }
  };
  return <section className={styles.block} aria-label={`Flashcards, ${cards.length} ${cards.length === 1 ? "card" : "cards"}`}>
    <div className={styles.blockHeader}>
      <span className={styles.kind}><Layers size={13} aria-hidden="true" />Flashcards</span>
      <span className={styles.spacer} />
      {cards.length > 1 && !list && <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-label="Shuffle the cards" title="Shuffle" onClick={() => { setOrder(now => shuffled(cards.length, now)); setAt(0); setFlipped(false); }}><Shuffle size={15} /></button>}
      <button type="button" className={`${styles.iconBtn} ${styles.ghost}`} aria-pressed={list} aria-label={list ? "Study one card at a time" : "See every card"} title={list ? "One at a time" : "See all"} onClick={() => setList(value => !value)}>{list ? <Layers size={15} /> : <List size={15} />}</button>
    </div>
    {list ? <ol className={styles.cardList}>
      {cards.map((item, index) => <li key={index}><div><ChatText content={item.front} compact /></div><div><ChatText content={item.back} compact /></div></li>)}
    </ol> : <div className={styles.deck}>
      {/* A focusable card rather than a <button>: its faces are Markdown blocks, which a button may not contain. */}
      <div role="button" tabIndex={0} className={`${styles.flashcard} ${flipped ? styles.flipped : ""}`} onClick={() => setFlipped(value => !value)} onKeyDown={onKeyDown}
        aria-label={`${flipped ? "Answer" : "Question"}, card ${position + 1} of ${deck.length}. ${flipped ? "Shows the question" : "Shows the answer"}.`}>
        <div className={styles.flashInner}>
          <div className={styles.face} aria-hidden={flipped}><span className={styles.faceLabel}>Question</span><ChatText content={card.front} /></div>
          <div className={`${styles.face} ${styles.back}`} aria-hidden={!flipped}><span className={styles.faceLabel}>Answer</span><ChatText content={card.back} /></div>
        </div>
      </div>
      <div className={styles.row}>
        <button type="button" className={styles.iconBtn} aria-label="Previous card" disabled={position === 0} onClick={() => go(position - 1)}><ChevronLeft size={16} /></button>
        <div className={styles.progressTrack} aria-hidden="true"><div className={styles.progressFill} style={{ width: `${((position + 1) / deck.length) * 100}%` }} /></div>
        <span className={styles.muted} aria-live="polite">{position + 1} / {deck.length}</span>
        <button type="button" className={styles.iconBtn} aria-label="Next card" disabled={position === deck.length - 1} onClick={() => go(position + 1)}><ChevronRight size={16} /></button>
        {position === deck.length - 1 && deck.length > 1 && <button type="button" className={`${styles.button} ${styles.ghost}`} onClick={() => go(0)}><RotateCcw size={14} />Start over</button>}
      </div>
      <p className={styles.soft} style={{ margin: 0 }}>Click the card to flip it. Arrow keys move between cards.</p>
    </div>}
  </section>;
}
