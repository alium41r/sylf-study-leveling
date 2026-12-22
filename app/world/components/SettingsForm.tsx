"use client";

import type { WorldSettings } from "@/lib/world/contracts";
import { QUALITIES, SKIES, WEATHERS } from "@/lib/world/ui/settings";
import styles from "../world.module.css";

export function SettingsForm({ settings, onChange }: { settings: WorldSettings; onChange: (patch: Partial<WorldSettings>) => void }) {
  const select = <K extends "quality" | "sky" | "weather">(label: string, key: K, options: readonly { value: WorldSettings[K]; label: string }[]) => (
    <label className={styles.field}>
      <span>{label}</span>
      <select value={settings[key]} onChange={(event) => onChange({ [key]: event.target.value } as Partial<WorldSettings>)}>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
  const range = (label: string, key: "volume" | "sensitivity", min: number, max: number) => (
    <label className={styles.field}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={0.05} value={settings[key]} onChange={(event) => onChange({ [key]: Number(event.target.value) })} />
    </label>
  );
  const check = (label: string, key: "muted" | "invertY" | "reducedMotion") => (
    <label className={styles.check}>
      <input type="checkbox" checked={settings[key]} onChange={(event) => onChange({ [key]: event.target.checked })} />
      <span>{label}</span>
    </label>
  );
  return (
    <div className={styles.form}>
      {select("Picture quality", "quality", QUALITIES)}
      {select("Sky", "sky", SKIES)}
      {select("Weather", "weather", WEATHERS)}
      {range("Sound volume", "volume", 0, 1)}
      {range("Look sensitivity", "sensitivity", 0.2, 3)}
      {check("Mute sound", "muted")}
      {check("Invert up and down", "invertY")}
      {check("Reduced motion", "reducedMotion")}
    </div>
  );
}
