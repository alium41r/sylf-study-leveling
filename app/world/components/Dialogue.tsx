"use client";

import { useEffect, useEffectEvent, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { Button, TextField } from "@/app/components/aloft/ui";
import type { StoryScene, WorldEngine } from "@/lib/world/contracts";
import { PROMISE_LIMIT } from "@/lib/world/story/chapters";
import { Pixel } from "./Art";
import { Key, Surface, useEscape } from "./kit";
import styles from "../story.module.css";

/**
 * The story as it is told: low across the bottom, one line at a time, with the world left in view. It is aria-modal only so
 * that the engine leaves the keyboard alone.
 */
export function Dialogue({ engine, scene }: { engine: WorldEngine; scene: StoryScene }) {
  const box = useRef<HTMLDivElement>(null);
  const { line, asksPromise } = scene;
  const replies = asksPromise ? undefined : line.replies;
  useEscape(true, () => engine.skipScene());

  useEffect(() => {
    if (!asksPromise) box.current?.focus({ preventScroll: true });
  }, [asksPromise, scene.index, scene.kind, scene.chapter]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || asksPromise) return;
    const onControl = (event.target as HTMLElement | null)?.closest?.("button, a, input, textarea");
    if (replies) {
      const n = Number(event.key) - 1;
      if (replies[n]) {
        event.preventDefault();
        engine.advanceScene(n);
      }
      return;
    }
    // A focused button answers Space and Enter itself.
    const next = event.key.toLowerCase() === "e" || (!onControl && (event.key === " " || event.key === "Enter"));
    if (!next) return;
    event.preventDefault();
    engine.advanceScene();
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const click = (event: MouseEvent) => {
    if (replies || asksPromise || (event.target as HTMLElement).closest("button, input, label")) return;
    engine.advanceScene();
  };

  const written = line.by === "book";
  return (
    <div className={styles.telling}>
      <div ref={box} className={styles.scene} role="dialog" aria-modal="true" aria-label={line.by === "sylvie" ? "Sylvie is speaking" : written ? "The book" : "The story"} tabIndex={-1} onClick={click}>
        <Surface className={styles.said} data-by={line.by} data-solid={written || undefined}>
          {line.by === "sylvie" ? (
            <p className={styles.speaker}>
              <span className={styles.portrait}><Pixel name="sylvie" /></span>Sylvie
            </p>
          ) : null}
          {written ? <p className={styles.writtenHead} aria-hidden="true">Written in the book</p> : null}
          <p className={styles.line} aria-live="polite" aria-atomic="true">{line.text}</p>
          {asksPromise ? <PromiseField engine={engine} /> : null}
          {replies ? (
            <ul className={styles.replies}>
              {replies.map((reply, i) => (
                <li key={reply.say}>
                  <Button onClick={() => engine.advanceScene(i)}><Key>{i + 1}</Key>{reply.say}</Button>
                </li>
              ))}
            </ul>
          ) : null}
        </Surface>
        <div className={styles.sceneFoot}>
          <Button size="small" variant="ghost" onClick={() => engine.skipScene()}>Skip<Key>Esc</Key></Button>
          <span className={styles.dots} aria-label={`Line ${scene.index + 1} of ${scene.count}`} role="img">
            {Array.from({ length: scene.count }, (_, i) => <i key={i} data-on={i <= scene.index || undefined} />)}
          </span>
          {replies || asksPromise ? <span className={styles.footHint}>{replies ? "Choose an answer" : ""}</span> : (
            <Button size="small" variant="ghost" onClick={() => engine.advanceScene()}>Continue<Key>Space</Key></Button>
          )}
        </div>
      </div>
    </div>
  );
}

function PromiseField({ engine }: { engine: WorldEngine }) {
  const [words, setWords] = useState("");
  const write = (event: FormEvent) => {
    event.preventDefault();
    if (!words.trim()) return;
    engine.setPromise(words.trim());
    engine.advanceScene();
  };
  return (
    <form className={styles.promise} onSubmit={write}>
      <TextField label="I came here to become…" value={words} maxLength={PROMISE_LIMIT} onChange={setWords} autoFocus autoComplete="off" />
      <div className={styles.promiseActions}>
        <span className={styles.count} data-instrument>{words.length}/{PROMISE_LIMIT}</span>
        <Button variant="ghost" onClick={() => engine.advanceScene()}>Decide later</Button>
        <Button type="submit" variant="emphasis" disabled={!words.trim()}>Write it down</Button>
      </div>
    </form>
  );
}
