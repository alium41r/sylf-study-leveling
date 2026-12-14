"use client";

import { BookOpen, Calendar, Copy, Flame, Pencil, Play, Share, Sparkles, Star, Target, Timer, Trash2 } from "lucide-react";
import { useState } from "react";
import { ThemeScope, useAloft } from "@/app/components/aloft/AloftProvider";
import { SylfMark } from "@/app/components/aloft/SylfMark";
import { Button, ChipGroup, Marker, Meter, ProgressBar, Readout, Segmented, Slider, Toggle } from "@/app/components/aloft/ui";
import { themeName, type ThemeAxes } from "@/lib/aloft";
import styles from "./ThemeStudio.module.css";

/** Real components, in the theme being edited, so what you see is exactly what you get. */
export function LiveStage({ axes }: { axes: ThemeAxes }) {
  const { snapshot } = useAloft();
  return (
    <ThemeScope axes={axes} className={styles.stage} aria-label="Live preview">
      <StageBody name={themeName(snapshot.preference)} />
    </ThemeScope>
  );
}

function StageBody({ name }: { name: string }) {
  const [segment, setSegment] = useState("deep");
  const [chip, setChip] = useState("paper");
  const [level, setLevel] = useState(0.62);
  const [on, setOn] = useState(true);
  return (
    <>
      <div className={styles.stageBar}>
        <span className={styles.stageBrand}><SylfMark size={20} /><small>{name}</small></span>
        <Marker />
      </div>
      <div className={styles.stageTitle}>
        <h2>Complex numbers</h2>
        <blockquote>“Every proof starts with one line.”</blockquote>
      </div>
      <Segmented label="Session length" value={segment} onChange={setSegment} options={[{ value: "sprint", label: "Sprint" }, { value: "deep", label: "Deep work" }, { value: "review", label: "Review" }]} />
      <div className="aloft-surface" data-level="raised" style={{ padding: "calc(var(--aloft-space, 0.25rem) * 4)" }}>
        <div className={styles.stageReadout}>
          <Readout value="24:08" label="Remaining" large />
          <div className={styles.stageMeters}>
            <Meter value={3} max={5} label="Sessions" />
            <ProgressBar value={level} label="Chapter" showValue />
          </div>
        </div>
      </div>
      <div className={styles.stageIcons} aria-hidden="true">
        {[Timer, BookOpen, Target, Calendar, Flame, Sparkles].map((Icon, i) => <span key={i}><Icon size={20} /></span>)}
      </div>
      <Slider label="Ambient level" value={level} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onPreview={setLevel} onCommit={setLevel} />
      <div className={styles.scene} aria-label="Floating layer over a scene">
        <div className={`aloft-surface ${styles.menu}`} data-level="float" data-aloft-lens role="menu" aria-label="Example menu">
          {[[Pencil, "Edit"], [Copy, "Duplicate"], [Star, "Favourite"], [Share, "Share"]].map(([Icon, label]) => {
            const I = Icon as typeof Pencil;
            return <button key={label as string} type="button" role="menuitem"><I size={16} aria-hidden="true" />{label as string}</button>;
          })}
          <hr />
          <button type="button" role="menuitem"><Trash2 size={16} aria-hidden="true" />Delete</button>
        </div>
      </div>
      <div className={styles.stageActions}>
        <Button variant="emphasis" icon={<Play size={16} aria-hidden="true" />}>Begin</Button>
        <Button>Later</Button>
        <ChipGroup label="Material" value={chip} onChange={setChip} options={[{ value: "paper", label: "Past paper" }, { value: "notes", label: "Notes" }]} />
        <span className={styles.stageSpacer} />
        <Toggle label="Ambient audio" value={on} onChange={setOn} />
      </div>
    </>
  );
}
