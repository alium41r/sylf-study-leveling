"use client";
// Her connectors and cards, in the world layer (world coordinates). Rendered only while she is on the canvas.
import { memo } from "react";
import type { LiveCamera } from "@/app/canvas/components/shell-contracts";
import { Connector } from "./Connector";
import { SylvieCard } from "./SylvieCard";
import { useSylvieCanvas } from "./SylvieCanvasProvider";
import styles from "./Sylvie.module.css";

export const SylvieLayer = memo(function SylvieLayer({ overview, camera, active }: { overview: boolean; camera: LiveCamera; active: boolean }) {
  const session = useSylvieCanvas();
  if (!session || !active) return null;
  const cards = session.rows.flat();
  return (
    <div className={styles.layer} data-testid="sylvie-layer">
      {!overview ? session.connections.map((branch) => <Connector key={branch.key} branch={branch} />) : null}
      {cards.map((card) => <SylvieCard key={card.key} card={card} overview={overview} camera={camera} />)}
    </div>
  );
});
