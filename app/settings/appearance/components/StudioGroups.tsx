"use client";

import { Contrast, Eye, Waves } from "lucide-react";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { useAloft } from "@/app/components/aloft/AloftProvider";
import { compileCached, compileContext } from "@/app/components/aloft/runtime";
import { Callout, CardGroup, ChipGroup, Field, Readout, Segmented, Slider, Toggle, type Option } from "@/app/components/aloft/ui";
import {
  ACCENT_SWATCHES,
  DAY_GROUND_SWATCHES,
  DENSITIES,
  FONT_FAMILIES,
  ICON_STYLES,
  MARKERS,
  MATERIALS,
  MOTION_CHARACTERS,
  NIGHT_GROUND_SWATCHES,
  RAMPS,
  SHAPES,
  TEXT_SCALE_RANGE,
  DEFAULT_PRESET_ID,
  THEME_PRESETS,
  INTENSITIES,
  cssFamilyName,
  fontsForRole,
  type FontRole,
  type MaterialId,
  type PresetId,
  type ThemeAxes,
} from "@/lib/aloft";
import { ColorPicker } from "./ColorPicker";
import styles from "./controls.module.css";

export type GroupId = "colour" | "shape" | "type" | "motion" | "comfort";

export const GROUP_LABELS: Record<GroupId, string> = { colour: "Colour", shape: "Shape", type: "Type", motion: "Motion", comfort: "Comfort" };
export const GROUP_ORDER: GroupId[] = ["colour", "shape", "type", "motion", "comfort"];

const optionsOf = <K extends string>(table: Record<K, { label: string }>): Option<K>[] => (Object.keys(table) as K[]).map((value) => ({ value, label: table[value].label }));

/** A control with its meaning kept as a tooltip, not as a paragraph. */
function Hint({ text, children }: { text: string; children: ReactNode }) {
  return <div title={text}>{children}</div>;
}

function ColourGroup({ axes }: { axes: ThemeAxes }) {
  const { store, snapshot, access } = useAloft();
  const { preference } = snapshot;
  const report = useMemo(() => compileCached(axes, compileContext(preference, access)).palette.report, [axes, preference, access]);
  const base = THEME_PRESETS[(preference.saved.find((theme) => theme.id === preference.themeId)?.baseId ?? preference.themeId) as PresetId] ?? THEME_PRESETS[DEFAULT_PRESET_ID];
  return (
    <div className={styles.stack}>
      <ColorPicker label="Accent" note="Your signature colour" value={axes.accentHex} swatches={ACCENT_SWATCHES} recents={preference.recents.accents} onPreview={(accentHex) => store.preview({ accentHex })} onCommit={(accentHex) => { store.cancelPreview(); store.tweak({ accentHex }); }} />
      <ColorPicker label="Day ground" note="Used in light mode" value={axes.groundDay} swatches={[{ name: "Theme default", hex: base.axes.groundDay }, ...DAY_GROUND_SWATCHES]} recents={preference.recents.grounds} onPreview={(groundDay) => store.preview({ groundDay })} onCommit={(groundDay) => { store.cancelPreview(); store.tweak({ groundDay }); }} />
      <ColorPicker label="Night ground" note="Used in dark mode" value={axes.groundNight} swatches={[{ name: "Theme default", hex: base.axes.groundNight }, ...NIGHT_GROUND_SWATCHES]} recents={preference.recents.grounds} onPreview={(groundNight) => store.preview({ groundNight })} onCommit={(groundNight) => { store.cancelPreview(); store.tweak({ groundNight }); }} />
      <Field label="Presence">
        <Hint text="Quiet: accent marks what's active. Balanced: accent carries main actions. Vivid: accent also tints surfaces and ink.">
          <Segmented label="Accent presence" value={axes.presence} onChange={(presence) => store.tweak({ presence })} options={[{ value: "quiet", label: "Quiet" }, { value: "balanced", label: "Balanced" }, { value: "vivid", label: "Vivid" }]} />
        </Hint>
      </Field>
      {report.accentAdjusted ? <Callout tone="caution" title="Accent adjusted">Shifted just enough to stay visible.</Callout> : null}
      {report.surfacesCompressed ? <Callout title="Surfaces flattened">Low contrast ground: outlines replace tone.</Callout> : null}
      <div className={styles.readouts}>
        <Readout value={report.ratios.ink.toFixed(1)} label="Text contrast" unit=":1" />
        <Readout value={report.ratios.accentInk.toFixed(1)} label="Accent text" unit=":1" />
        <Readout value={report.ratios.onFill.toFixed(1)} label="Label on fill" unit=":1" />
      </div>
    </div>
  );
}

const MATERIAL_SHADOW: Record<string, string> = {
  none: "none",
  low: "0 1px 3px color-mix(in srgb, var(--aloft-ink) 28%, transparent)",
  mid: "0 3px 8px color-mix(in srgb, var(--aloft-ink) 28%, transparent)",
  high: "0 6px 14px color-mix(in srgb, var(--aloft-ink) 30%, transparent)",
  hard: "3px 3px 0 var(--aloft-ink-soft)",
  aura: "0 0 0 3px color-mix(in srgb, var(--aloft-accent) 22%, transparent)",
};

function materialSample(id: MaterialId): CSSProperties {
  const material = MATERIALS[id];
  return {
    borderWidth: Math.max(0, material.border.raised),
    boxShadow: MATERIAL_SHADOW[material.shadow.raised],
    outline: material.inlay ? "1px solid var(--aloft-line)" : undefined,
    outlineOffset: material.inlay ? -4 : undefined,
    background: material.glass ? "color-mix(in srgb, var(--aloft-accent) 18%, transparent)" : undefined,
  };
}

function ShapeGroup({ axes }: { axes: ThemeAxes }) {
  const { store } = useAloft();
  return (
    <div className={styles.stack}>
      <Field label="Corners">
        <CardGroup label="Corners" value={axes.shape} options={optionsOf(SHAPES)} onChange={(shape) => store.tweak({ shape })} render={(option) => (
          <>
            <span className={styles.cornerSample} style={{ borderRadius: SHAPES[option.value].radius.lg }} aria-hidden="true" />
            <span>{option.label}</span>
          </>
        )} />
      </Field>
      <Field label="Material">
        <CardGroup label="Material" value={axes.material} options={optionsOf(MATERIALS)} onChange={(material) => store.tweak({ material })} render={(option) => (
          <>
            <span className={styles.materialSample} style={materialSample(option.value)} aria-hidden="true" />
            <span>{option.label}</span>
          </>
        )} />
      </Field>
      <Field label="Mark">
        <CardGroup label="Selection mark" value={axes.marker} options={optionsOf(MARKERS)} onChange={(marker) => store.tweak({ marker })} render={(option) => {
          const mark = MARKERS[option.value];
          return (
            <>
              <span className={styles.markerSample} aria-hidden="true"><i style={{ width: mark.width, height: mark.height, borderRadius: mark.radius, rotate: `${mark.rotate}deg`, boxShadow: mark.glow ? "0 0 10px var(--aloft-accent-mote)" : undefined }} /></span>
              <span>{option.label}</span>
            </>
          );
        }} />
      </Field>
      <Field label="Icons">
        <CardGroup label="Icon drawing" value={axes.icons} options={optionsOf(ICON_STYLES)} onChange={(icons) => store.tweak({ icons })} render={(option) => {
          const icon = ICON_STYLES[option.value];
          return (
            <>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={icon.stroke} strokeLinecap={icon.cap} strokeLinejoin={icon.join} aria-hidden="true" style={{ strokeWidth: icon.stroke, strokeLinecap: icon.cap, strokeLinejoin: icon.join }}>
                <path d="M5 19V9l7-5 7 5v10Z" /><path d="M9.5 19v-6h5v6" />
              </svg>
              <span>{option.label}</span>
            </>
          );
        }} />
      </Field>
    </div>
  );
}

function FontChoice({ role, label, hint, value, onChange }: { role: FontRole; label: string; hint: string; value: string; onChange: (id: string) => void }) {
  const families = fontsForRole(role);
  return (
    <Field label={label}>
      <Hint text={hint}>
        <CardGroup
          label={label}
          value={value}
          onChange={onChange}
          options={families.map((family) => ({ value: family.id, label: family.label, detail: family.character }))}
          render={(option) => (
            <>
              <span className={styles.fontSample} style={{ fontFamily: `"${cssFamilyName(option.value as keyof typeof FONT_FAMILIES)}", system-ui, sans-serif` }} aria-hidden="true">Aa 0123</span>
              <span className={styles.fontName}>{option.label}</span>
            </>
          )}
        />
      </Hint>
    </Field>
  );
}

function TypeGroup({ axes }: { axes: ThemeAxes }) {
  const { store } = useAloft();
  return (
    <div className={styles.stack}>
      <FontChoice role="voice" label="Voice" hint="Titles and quotations" value={axes.fontVoice} onChange={(fontVoice) => store.tweak({ fontVoice: fontVoice as ThemeAxes["fontVoice"] })} />
      <FontChoice role="interface" label="Interface" hint="Labels and controls" value={axes.fontInterface} onChange={(fontInterface) => store.tweak({ fontInterface: fontInterface as ThemeAxes["fontInterface"] })} />
      <FontChoice role="instrument" label="Numbers" hint="Numbers and timers. Every face has equal-width digits." value={axes.fontInstrument} onChange={(fontInstrument) => store.tweak({ fontInstrument: fontInstrument as ThemeAxes["fontInstrument"] })} />
      <Field label="Scale"><ChipGroup label="Type scale" value={axes.ramp} options={optionsOf(RAMPS)} onChange={(ramp) => store.tweak({ ramp })} /></Field>
    </div>
  );
}

function MotionGroup({ axes }: { axes: ThemeAxes }) {
  const { store, theme } = useAloft();
  return (
    <div className={styles.stack}>
      <Field label="Character"><ChipGroup label="Motion character" value={axes.motion} options={optionsOf(MOTION_CHARACTERS)} onChange={(motion) => store.tweak({ motion })} /></Field>
      <Field label="Intensity"><Segmented label="Animation intensity" value={axes.intensity} options={optionsOf(INTENSITIES)} onChange={(intensity) => store.tweak({ intensity })} /></Field>
      {theme.reducedMotion && axes.intensity !== "still" ? <Callout title="Reduced motion is on">Your setting wins: gentle fades only.</Callout> : null}
    </div>
  );
}

function ComfortGroup({ axes }: { axes: ThemeAxes }) {
  const { store, snapshot, access } = useAloft();
  const { access: mine } = snapshot.preference;
  const rows: { title: string; icon: ReactNode; value: boolean; system: boolean; onChange: (on: boolean) => void }[] = [
    { title: "More contrast", icon: <Contrast size={18} aria-hidden="true" />, value: mine.contrast === "more", system: access.moreContrast, onChange: (on) => store.setAccess({ contrast: on ? "more" : "system" }) },
    { title: "Reduce motion", icon: <Waves size={18} aria-hidden="true" />, value: mine.motion === "reduced", system: access.reducedMotion, onChange: (on) => store.setAccess({ motion: on ? "reduced" : "system" }) },
    { title: "Reduce transparency", icon: <Eye size={18} aria-hidden="true" />, value: mine.transparency === "reduced", system: access.reducedTransparency, onChange: (on) => store.setAccess({ transparency: on ? "reduced" : "system" }) },
  ];
  return (
    <div className={styles.stack}>
      <Field label="Density"><Segmented label="Density" value={axes.density} options={optionsOf(DENSITIES)} onChange={(density) => store.tweak({ density })} /></Field>
      <div title="Stays with you when you change themes">
        <Slider label="Text size" min={TEXT_SCALE_RANGE.min} max={TEXT_SCALE_RANGE.max} step={0.05} ticks value={mine.textScale} format={(v) => `${Math.round(v * 100)}%`} onCommit={(textScale) => store.setAccess({ textScale })} />
      </div>
      {rows.map((row) => (
        <div key={row.title} className={styles.row} title={row.system && !row.value ? "Your device already asks for this" : undefined}>
          <span className={styles.rowName}>{row.icon}{row.title}{row.system && !row.value ? <small>Device</small> : null}</span>
          <Toggle label={row.title} value={row.value || row.system} onChange={row.onChange} />
        </div>
      ))}
    </div>
  );
}

/** The axes of one group, as visual choices. The same component fills the sheet on phones and the panel on desktop. */
export function GroupControls({ id, axes }: { id: GroupId; axes: ThemeAxes }) {
  if (id === "colour") return <ColourGroup axes={axes} />;
  if (id === "shape") return <ShapeGroup axes={axes} />;
  if (id === "type") return <TypeGroup axes={axes} />;
  if (id === "motion") return <MotionGroup axes={axes} />;
  return <ComfortGroup axes={axes} />;
}
