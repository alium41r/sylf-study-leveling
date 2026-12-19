"use client";

import { useAloft } from "@/app/components/aloft/AloftProvider";
import { INTENSITIES, SHAPES, cssFamilyName, type ThemeAxes } from "@/lib/aloft";
import { GROUP_LABELS, GROUP_ORDER, type GroupId } from "./StudioGroups";
import styles from "./ThemeStudio.module.css";

const GAPS = { compact: 2, comfortable: 4, spacious: 7 } as const;

/** A tiny, live picture of the group's current value: what you would change, shown as it is now. */
function Glyph({ id, axes }: { id: GroupId; axes: ThemeAxes }) {
  const { mode } = useAloft();
  if (id === "colour") {
    return (
      <span className={styles.glyph} aria-hidden="true">
        <i className={styles.glyphGround} style={{ background: mode === "light" ? axes.groundDay : axes.groundNight }} />
        <i className={styles.glyphAccent} style={{ background: axes.accentHex }} />
      </span>
    );
  }
  if (id === "shape") {
    return (
      <span className={styles.glyph} aria-hidden="true">
        <i className={styles.glyphCorner} style={{ borderTopLeftRadius: Math.min(SHAPES[axes.shape].radius.lg, 16) }} />
      </span>
    );
  }
  if (id === "type") {
    return (
      <span className={styles.glyph} aria-hidden="true">
        <b className={styles.glyphType} style={{ fontFamily: `"${cssFamilyName(axes.fontVoice)}", system-ui, sans-serif` }}>Aa</b>
      </span>
    );
  }
  if (id === "motion") {
    const level = Object.keys(INTENSITIES).indexOf(axes.intensity) + 1;
    return (
      <span className={`${styles.glyph} ${styles.glyphBars}`} aria-hidden="true">
        {[1, 2, 3, 4].map((n) => <i key={n} data-on={n <= level ? "true" : undefined} style={{ height: 6 + n * 5 }} />)}
      </span>
    );
  }
  return (
    <span className={`${styles.glyph} ${styles.glyphLines}`} aria-hidden="true" style={{ gap: GAPS[axes.density] }}>
      <i /><i /><i />
    </span>
  );
}

export function GroupTiles({ axes, active, onPick }: { axes: ThemeAxes; active: GroupId | null; onPick: (id: GroupId) => void }) {
  return (
    <div className={styles.tiles} role="group" aria-label="Customise">
      {GROUP_ORDER.map((id) => (
        <button key={id} type="button" className={styles.tile} aria-pressed={active === id} onClick={() => onPick(id)}>
          <Glyph id={id} axes={axes} />
          <span>{GROUP_LABELS[id]}</span>
        </button>
      ))}
    </div>
  );
}
