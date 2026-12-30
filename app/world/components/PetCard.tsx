"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { Button } from "@/app/components/aloft/ui";
import type { WorldEngine } from "@/lib/world/contracts";
import { useWorld } from "../useWorld";
import { Key, Surface, useEscape } from "./kit";
import styles from "../story.module.css";

/** A small card that stands beside the pet. It follows the pet on screen and closes once something is chosen. */
export function PetCard({ engine }: { engine: WorldEngine }) {
  const pet = useWorld(engine, (s) => s.pet);
  const box = useRef<HTMLDivElement>(null);
  useEscape(true, () => engine.closePetCard());

  const acts: { label: string; what: "greet" | "follow" | "sit" | "home" }[] = [
    { label: "Greet", what: "greet" },
    pet.mode === "follow" ? { label: "Stay here", what: "sit" } : { label: "Come with me", what: "follow" },
    ...(pet.mode === "home" ? [{ label: "Sit here", what: "sit" as const }] : []),
    ...(pet.mode !== "home" ? [{ label: "Go home", what: "home" as const }] : []),
  ];
  const tell = (what: (typeof acts)[number]["what"]) => {
    engine.tellPet(what);
    engine.closePetCard();
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const act = acts[Number(event.key) - 1];
    if (!act || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    tell(act.what);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // Beside the pet, on whichever side has room; in the middle of the view when it cannot be seen.
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const node = box.current;
      if (!node) return;
      const wide = node.offsetWidth, tall = node.offsetHeight;
      const at = engine.anchor("pet");
      const half = at ? Math.max(40, (at.bottom - at.top) * 0.55) : 0;
      let x = at ? at.x + half : window.innerWidth / 2 - wide / 2;
      if (at && x + wide > window.innerWidth - 16) x = at.x - half - wide;
      const y = at ? (at.top + at.bottom) / 2 - tall / 2 : window.innerHeight * 0.6;
      node.style.transform = `translate(${Math.round(Math.max(16, x))}px, ${Math.round(Math.max(16, Math.min(window.innerHeight - tall - 16, y)))}px)`;
      node.style.visibility = "visible";
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [engine]);

  return (
    <div ref={box} className={styles.petAnchor}>
      <Surface className={styles.petCard} role="group" aria-label={pet.name} data-solid>
        <h2>{pet.name}</h2>
        {acts.map((act, i) => (
          <Button key={act.what} variant="ghost" size="small" onClick={() => tell(act.what)}><Key>{i + 1}</Key>{act.label}</Button>
        ))}
      </Surface>
    </div>
  );
}
