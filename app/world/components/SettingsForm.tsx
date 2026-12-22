"use client";

import { ChipGroup, Field, Segmented, Slider, Toggle } from "@/app/components/aloft/ui";
import type { WorldSettings } from "@/lib/world/contracts";
import { QUALITIES, SKIES, WEATHERS } from "@/lib/world/ui/settings";
import styles from "../world.module.css";

export function SettingsForm({ settings, onChange }: { settings: WorldSettings; onChange: (patch: Partial<WorldSettings>) => void }) {
  const slider = (label: string, key: "volume" | "sensitivity", min: number, max: number, format: (value: number) => string) => {
    const set = (value: number) => onChange({ [key]: value });
    return <Slider label={label} value={settings[key]} min={min} max={max} step={0.05} format={format} onPreview={set} onCommit={set} />;
  };
  const toggle = (label: string, key: "muted" | "invertY" | "reducedMotion") => (
    <div className={styles.toggleRow}>
      <span>{label}</span>
      <Toggle label={label} value={settings[key]} onChange={(value) => onChange({ [key]: value })} />
    </div>
  );
  return (
    <div className={styles.form}>
      <Field label="Picture quality">
        <Segmented label="Picture quality" value={settings.quality} options={[...QUALITIES]} onChange={(quality) => onChange({ quality })} />
      </Field>
      <Field label="Sky">
        <ChipGroup label="Sky" value={settings.sky} options={[...SKIES]} onChange={(sky) => onChange({ sky })} />
      </Field>
      <Field label="Weather">
        <ChipGroup label="Weather" value={settings.weather} options={[...WEATHERS]} onChange={(weather) => onChange({ weather })} />
      </Field>
      {slider("Sound volume", "volume", 0, 1, (value) => `${Math.round(value * 100)}%`)}
      {slider("Look sensitivity", "sensitivity", 0.2, 3, (value) => `${value.toFixed(2)}×`)}
      {toggle("Mute sound", "muted")}
      {toggle("Invert up and down", "invertY")}
      {toggle("Reduced motion", "reducedMotion")}
    </div>
  );
}
