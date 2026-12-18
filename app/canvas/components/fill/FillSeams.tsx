"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { GRID, type Rect } from "@/lib/workspace/canvas";
import type { WorkspaceModel } from "@/lib/workspace/model";
import { effectiveFill, fillSeams, type FillSeam, type WorkspaceState } from "@/lib/workspace/windows";
import styles from "./Fill.module.css";

const GRAB = 14;

export function FillSeams({ area, state, model }: { area: Rect; state: WorkspaceState; model: WorkspaceModel }) {
  const seams = fillSeams(effectiveFill(state, area), area);
  return <>{seams.map((seam) => <Seam key={`${seam.path.join(".")}:${seam.index}`} seam={seam} area={area} model={model} />)}</>;
}

function Seam({ seam, area, model }: { seam: FillSeam; area: Rect; model: WorkspaceModel }) {
  const latest = useRef({ seam, area, model });
  useLayoutEffect(() => { latest.current = { seam, area, model }; });
  const drag = useRef<{ start: number; sent: number; frame: number } | null>(null);
  const [active, setActive] = useState(false);
  const row = seam.dir === "row";

  const flush = () => {
    const d = drag.current;
    if (!d) return;
    d.frame = 0;
  };
  const apply = (px: number) => {
    const { seam: s, area: a, model: m } = latest.current;
    m.resizeFill({ width: a.width, height: a.height }, s.path, s.index, px * s.units);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { start: row ? event.clientX : event.clientY, sent: 0, frame: 0 };
    setActive(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.frame) return;
    const at = row ? event.clientX : event.clientY;
    // Throttled to one resize per animation frame; the latest pointer position wins.
    d.frame = requestAnimationFrame(() => {
      flush();
      const moved = at - d.start;
      const step = moved - d.sent;
      if (Math.abs(step) < 1) return;
      d.sent = moved;
      apply(step);
    });
  };
  const end = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (d?.frame) cancelAnimationFrame(d.frame);
    drag.current = null;
    setActive(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = row ? { ArrowLeft: -GRID, ArrowRight: GRID } : { ArrowUp: -GRID, ArrowDown: GRID };
    const step = keys[event.key];
    if (step === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    apply(step);
  };

  const box = row ? { left: seam.at.x - GRAB / 2, top: seam.at.y, width: GRAB, height: seam.at.height } : { left: seam.at.x, top: seam.at.y - GRAB / 2, width: seam.at.width, height: GRAB };
  return (
    <div role="separator" tabIndex={0} aria-label="Resize the tools on either side" aria-orientation={row ? "vertical" : "horizontal"}
      className={`${styles.seam} ${row ? styles.row : styles.col} ${active ? styles.active : ""}`} style={box}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={end} onPointerCancel={end} onKeyDown={onKeyDown}>
      <span className={styles.line} />
    </div>
  );
}
