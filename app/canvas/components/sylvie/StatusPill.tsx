"use client";
// Sylvie's controls while she is on the canvas: Follow and back-to-window at the top right; while she works, her status words and Stop.
import { IconButton } from "@/app/canvas/components/ui";
import { useSylvieCanvas } from "./SylvieCanvasProvider";
import styles from "./Sylvie.module.css";

export const PILL_HEIGHT = 40;

export function StatusPill({ top, right }: { top: number; right: number }) {
  const session = useSylvieCanvas();
  if (!session) return null;
  return (
    <div className={styles.pillBox} style={{ top, right }}>
      <div className={styles.pill} role="toolbar" aria-label="Sylvie on the canvas" style={{ height: PILL_HEIGHT }} data-testid="sylvie-pill">
        {session.working ? <>
          <span className={styles.marker} aria-hidden="true" />
          <span className={styles.pillLabel} aria-live="polite" data-testid="sylvie-pill-label">{session.status}</span>
          <IconButton icon="stop" label="Stop Sylvie" size="small" bare onClick={session.stop} />
        </> : null}
        <IconButton icon="follow" label={session.follow ? "Stop following Sylvie" : "Follow Sylvie"} size="small" bare active={session.follow} onClick={() => session.setFollow(!session.follow)} />
        <IconButton icon="float" label="Back to a window" size="small" bare onClick={session.backToWindow} />
      </div>
    </div>
  );
}
