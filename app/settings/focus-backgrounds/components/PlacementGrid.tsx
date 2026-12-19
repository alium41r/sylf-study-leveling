"use client";

import { useRef, type KeyboardEvent } from "react";
import type { TimerAlign, TimerHeight } from "@/lib/focus-timer-customization";
import { ALIGN_COLUMNS, HEIGHT_ROWS, placementName } from "./backdropModel";
import styles from "./Backdrops.module.css";

const CELLS = HEIGHT_ROWS.flatMap((height) => ALIGN_COLUMNS.map((align) => ({ height, align })));

/** An invisible 3x3 grid over the preview. Tap a cell (or use the arrow keys) to dock the timer there. */
export function PlacementGrid({
  align,
  height,
  onPlace,
  auto = false,
}: {
  align: TimerAlign;
  height: TimerHeight;
  onPlace: (align: TimerAlign, height: TimerHeight) => void;
  /** The timer follows the backdrop: the selected cell is outlined dashed. */
  auto?: boolean;
}) {
  const group = useRef<HTMLDivElement>(null);
  const selected = Math.max(
    0,
    CELLS.findIndex((cell) => cell.align === align && cell.height === height)
  );
  const move = (event: KeyboardEvent<HTMLElement>, index: number) => {
    const row = Math.floor(index / 3);
    const column = index % 3;
    let next = index;
    if (event.key === "ArrowLeft") next = row * 3 + Math.max(0, column - 1);
    else if (event.key === "ArrowRight") next = row * 3 + Math.min(2, column + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, row - 1) * 3 + column;
    else if (event.key === "ArrowDown") next = Math.min(2, row + 1) * 3 + column;
    else return;
    event.preventDefault();
    if (next === index) return;
    onPlace(CELLS[next].align, CELLS[next].height);
    requestAnimationFrame(() => group.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus());
  };
  return (
    <div
      ref={group}
      className={styles.grid}
      data-auto={auto ? "true" : undefined}
      role="radiogroup"
      aria-label="Timer position"
      title="Timer position (desktop; phones keep the timer centred)"
    >
      {CELLS.map((cell, index) => (
        <button
          key={`${cell.height}-${cell.align}`}
          type="button"
          role="radio"
          aria-checked={index === selected}
          aria-label={placementName(cell.height, cell.align)}
          tabIndex={index === selected ? 0 : -1}
          className={styles.cell}
          onClick={() => onPlace(cell.align, cell.height)}
          onKeyDown={(event) => move(event, index)}
        />
      ))}
    </div>
  );
}
