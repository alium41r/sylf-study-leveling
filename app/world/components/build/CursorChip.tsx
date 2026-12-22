"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import type { WorldEngine } from "@/lib/world/contracts";
import { notable, placeChip } from "@/lib/world/ui/build";
import { useWorld } from "../../useWorld";
import { ResourceIcon } from "../Materials";
import { Surface } from "../kit";
import styles from "../../build.module.css";

/** A tiny note beside the pointer, only when there is something to say: why not, or a cost worth a thought. */
export function CursorChip({ engine }: { engine: WorldEngine }) {
  const hover = useWorld(engine, (s) => s.build.hover);
  const bag = useWorld(engine, (s) => s.bag);
  const box = useRef<HTMLDivElement>(null);
  const pointer = useRef({ x: -1, y: -1 });
  const reason = hover && !hover.ok ? (hover.reason ?? "That does not fit there.") : null;
  const lines = hover && !reason ? notable(hover.cost, bag) : [];
  const speaking = !!reason || lines.length > 0;

  const move = () => {
    const node = box.current;
    if (!node) return;
    const { x, y } = pointer.current;
    if (x < 0) {
      node.dataset.gone = "true";
      return;
    }
    const spot = placeChip({ x, y }, { width: node.offsetWidth, height: node.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
    node.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
    node.dataset.gone = "";
  };
  useEffect(() => {
    const follow = (event: PointerEvent) => {
      // Over the interface there is no cell to talk about.
      pointer.current = event.target instanceof HTMLCanvasElement ? { x: event.clientX, y: event.clientY } : { x: -1, y: -1 };
      move();
    };
    window.addEventListener("pointermove", follow);
    return () => window.removeEventListener("pointermove", follow);
  }, []);
  // New words can be a new size.
  useEffect(move);

  const said = useThrottled(reason ?? "");
  return (
    <>
      {speaking ? (
        <div ref={box} className={styles.chip} data-gone="true" aria-hidden="true">
          <Surface data-solid tone={reason ? "critical" : "plain"} className={styles.chipBody}>
            {reason ? <><AlertCircle size={14} aria-hidden="true" />{reason}</> : lines.map(({ resource, label, need, have }) => (
              <span key={resource}><ResourceIcon resource={resource} size={13} /><b data-instrument>{need}</b> {label.toLowerCase()}{need > have ? ", not enough" : ""}</span>
            ))}
          </Surface>
        </div>
      ) : null}
      <p className={styles.srOnly} aria-live="polite">{said}</p>
    </>
  );
}

/** At most one announcement a second, however fast the pointer crosses good and bad ground. */
function useThrottled(text: string, gap = 1000): string {
  const [said, setSaid] = useState(text);
  const at = useRef(0);
  useEffect(() => {
    const wait = Math.max(0, at.current + gap - performance.now());
    const timer = window.setTimeout(() => {
      at.current = performance.now();
      setSaid(text);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [text, gap]);
  return said;
}
