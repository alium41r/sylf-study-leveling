"use client";
// One branch between two cards or a window and a card, drawn in world coordinates. The runs from `routeConnector` are joined into one SVG
// path in a box fitted to the branch (never a world-sized SVG). While she writes in its row the line's dashes travel towards the new card.
import { memo, useMemo } from "react";
import type { Branch, Run } from "./connectors";
import { routeConnector } from "./connectors";
import styles from "./Sylvie.module.css";

const PAD = 4;

export function pathOf(runs: readonly Run[], origin: { x: number; y: number }): string {
  return runs.map((run) => `M${run.x - origin.x} ${run.y - origin.y}${run.vertical ? "v" : "h"}${run.length}`).join("");
}

export const Connector = memo(function Connector({ branch }: { branch: Branch }) {
  const geometry = useMemo(() => {
    const runs = routeConnector(branch.from, branch.to, branch.seed);
    if (!runs.length) return null;
    const left = Math.min(...runs.map((run) => run.x)) - PAD;
    const top = Math.min(...runs.map((run) => run.y)) - PAD;
    const right = Math.max(...runs.map((run) => run.x + (run.vertical ? 0 : run.length))) + PAD;
    const bottom = Math.max(...runs.map((run) => run.y + (run.vertical ? run.length : 0))) + PAD;
    const backwards = runs[0]!.backwards;
    return { d: pathOf(runs, { x: left, y: top }), left, top, width: right - left, height: bottom - top, backwards };
  }, [branch.from, branch.to, branch.seed]);
  if (!geometry) return null;
  return (
    <svg className={styles.connector} data-weight={branch.weight} data-active={branch.active || undefined} data-backwards={geometry.backwards || undefined} aria-hidden="true"
      style={{ left: geometry.left, top: geometry.top, width: geometry.width, height: geometry.height }} viewBox={`0 0 ${geometry.width} ${geometry.height}`}>
      <path d={geometry.d} />
    </svg>
  );
});
