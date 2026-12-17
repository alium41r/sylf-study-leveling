"use client";

import { Bookmark, Monitor, Moon, Pencil, Redo2, RotateCcw, Sun, Trash2, Undo2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useAloftSync } from "@/app/components/aloft/AloftAccountSync";
import { ThemeScope, useAloft, useLiveAxes } from "@/app/components/aloft/AloftProvider";
import { useSuperSimple } from "@/app/components/super-simple";
import { SylfMark } from "@/app/components/aloft/SylfMark";
import { compileCached, compileContext } from "@/app/components/aloft/runtime";
import { Button, Callout, CardGroup, ChipGroup, Field, IconButton, Marker, Readout, Segmented, Slider, TextField, Toggle, type Option } from "@/app/components/aloft/ui";
import {
  ACCENT_SWATCHES,
  DAY_GROUND_SWATCHES,
  DENSITIES,
  FONT_FAMILIES,
  ICON_STYLES,
  INTENSITIES,
  MARKERS,
  MATERIALS,
  MOTION_CHARACTERS,
  NIGHT_GROUND_SWATCHES,
  PRESET_ORDER,
  RAMPS,
  SHAPES,
  TEXT_SCALE_RANGE,
  THEME_PRESETS,
  cssFamilyName,
  fontsForRole,
  themeName,
  type FontRole,
  type PresetId,
  type ThemeAxes,
} from "@/lib/aloft";
import { ColorPicker } from "./ColorPicker";
import { LiveStage } from "./LiveStage";
import styles from "./ThemeStudio.module.css";

type Section = "color" | "type" | "surface" | "feel" | "access";

const SECTIONS: Option<Section>[] = [
  { value: "color", label: "Color" },
  { value: "type", label: "Type" },
  { value: "surface", label: "Surface" },
  { value: "feel", label: "Feel" },
  { value: "access", label: "Access" },
];

const optionsOf = <K extends string>(table: Record<K, { label: string }>): Option<K>[] => (Object.keys(table) as K[]).map((value) => ({ value, label: table[value].label }));

/* ── Gallery: every tile is the theme, rendered by the real engine in its own scope ── */

function ThemeTile({ axes, name, tagline, selected, onSelect, actions }: { axes: ThemeAxes; name: string; tagline: string; selected: boolean; onSelect: () => void; actions?: ReactNode }) {
  return (
    <ThemeScope axes={axes} className={styles.tileScope}>
      <button type="button" role="radio" aria-checked={selected} aria-label={`${name}. ${tagline}`} className={styles.tile} onClick={onSelect}>
        <span className={styles.tileTop}><SylfMark size={18} />{selected ? <Marker /> : null}</span>
        <span className={styles.tileName}>{name}</span>
        <span className={styles.tileTagline}>{tagline}</span>
        <span className={styles.tileSwatches} aria-hidden="true"><i data-role="accent" /><i data-role="plane" /><i data-role="ink" /></span>
      </button>
      {actions}
    </ThemeScope>
  );
}

function Gallery({ onNotice }: { onNotice: (message: string, undo?: () => void) => void }) {
  const { store, snapshot } = useAloft();
  const { preference } = snapshot;
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  return (
    <>
      <div role="radiogroup" aria-label="Themes" className={styles.gallery}>
        {PRESET_ORDER.map((id: PresetId) => (
          <ThemeTile key={id} axes={THEME_PRESETS[id].axes} name={THEME_PRESETS[id].name} tagline={THEME_PRESETS[id].tagline} selected={preference.themeId === id} onSelect={() => store.selectTheme(id)} />
        ))}
        {preference.saved.map((theme) => (
          <div key={theme.id} className={styles.savedTile}>
            <ThemeTile
              axes={theme.axes}
              name={theme.name}
              tagline={`Based on ${THEME_PRESETS[theme.baseId].name}`}
              selected={preference.themeId === theme.id}
              onSelect={() => store.selectTheme(theme.id)}
              actions={
                <span className={styles.tileActions}>
                  <IconButton label={`Rename ${theme.name}`} icon={<Pencil size={14} aria-hidden="true" />} className={styles.tileAction} onClick={() => { setRenaming(theme.id); setDraft(theme.name); }} />
                  <IconButton label={`Delete ${theme.name}`} icon={<Trash2 size={14} aria-hidden="true" />} className={styles.tileAction} onClick={() => { store.deleteSaved(theme.id); onNotice(`${theme.name} deleted`, () => store.undo()); }} />
                </span>
              }
            />
          </div>
        ))}
      </div>
      {renaming ? (
        <form className={styles.renameRow} onSubmit={(event) => { event.preventDefault(); store.renameSaved(renaming, draft); setRenaming(null); }}>
          <TextField label="Rename theme" value={draft} onChange={setDraft} maxLength={40} autoFocus />
          <Button variant="emphasis" type="submit" size="small">Rename</Button>
          <Button variant="ghost" size="small" onClick={() => setRenaming(null)}>Cancel</Button>
        </form>
      ) : null}
    </>
  );
}

/* ── Sections ── */

function ColorSection({ axes }: { axes: ThemeAxes }) {
  const { store, snapshot, access } = useAloft();
  const { preference } = snapshot;
  const report = useMemo(() => compileCached(axes, compileContext(preference, access)).palette.report, [axes, preference, access]);
  const base = THEME_PRESETS[(preference.saved.find((theme) => theme.id === preference.themeId)?.baseId ?? preference.themeId) as PresetId] ?? THEME_PRESETS.signature;
  const description = axes.presence === "quiet" ? "Accent marks what's active. Main actions stay in ink." : axes.presence === "balanced" ? "Accent carries main actions and selections." : "Accent also tints surfaces and ink.";
  return (
    <div className={styles.stack}>
      <ColorPicker label="Accent" note="Your signature color" value={axes.accentHex} swatches={ACCENT_SWATCHES} recents={preference.recents.accents} onPreview={(accentHex) => store.preview({ accentHex })} onCommit={(accentHex) => { store.cancelPreview(); store.tweak({ accentHex }); }} />
      <ColorPicker label="Day ground" note="Used in light mode" value={axes.groundDay} swatches={[{ name: "Theme default", hex: base.axes.groundDay }, ...DAY_GROUND_SWATCHES]} recents={preference.recents.grounds} onPreview={(groundDay) => store.preview({ groundDay })} onCommit={(groundDay) => { store.cancelPreview(); store.tweak({ groundDay }); }} />
      <ColorPicker label="Night ground" note="Used in dark mode" value={axes.groundNight} swatches={[{ name: "Theme default", hex: base.axes.groundNight }, ...NIGHT_GROUND_SWATCHES]} recents={preference.recents.grounds} onPreview={(groundNight) => store.preview({ groundNight })} onCommit={(groundNight) => { store.cancelPreview(); store.tweak({ groundNight }); }} />
      <Field label="Accent presence">
        <Segmented label="Accent presence" value={axes.presence} onChange={(presence) => store.tweak({ presence })} options={[{ value: "quiet", label: "Quiet" }, { value: "balanced", label: "Balanced" }, { value: "vivid", label: "Vivid" }]} />
        <p className={styles.note}>{description}</p>
      </Field>
      {report.accentAdjusted ? <Callout tone="caution" title="Accent adjusted for visibility">This accent would disappear into the ground, so Sylf shifted its lightness just enough to stay visible.</Callout> : null}
      {report.surfacesCompressed ? <Callout title="Surfaces flattened">This ground leaves little contrast to spare, so raised surfaces use outlines instead of tone.</Callout> : null}
      <div className={styles.readouts}>
        <Readout value={report.ratios.ink.toFixed(1)} label="Text contrast" unit=":1" />
        <Readout value={report.ratios.accentInk.toFixed(1)} label="Accent text" unit=":1" />
        <Readout value={report.ratios.onFill.toFixed(1)} label="Label on fill" unit=":1" />
      </div>
    </div>
  );
}

function FontChoice({ role, label, value, onChange }: { role: FontRole; label: string; value: string; onChange: (id: string) => void }) {
  const families = fontsForRole(role);
  return (
    <Field label={label}>
      <CardGroup
        label={label}
        value={value}
        onChange={onChange}
        options={families.map((family) => ({ value: family.id, label: family.label, detail: family.character }))}
        render={(option) => (
          <>
            <span className={styles.fontSample} style={{ fontFamily: `"${cssFamilyName(option.value as keyof typeof FONT_FAMILIES)}", system-ui, sans-serif` }} aria-hidden="true">Aa 0123</span>
            <span className={styles.fontName}>{option.label}</span>
            <small className={styles.fontCharacter}>{option.detail}</small>
          </>
        )}
      />
    </Field>
  );
}

function TypeSection({ axes }: { axes: ThemeAxes }) {
  const { store } = useAloft();
  return (
    <div className={styles.stack}>
      <FontChoice role="voice" label="Voice: titles and quotations" value={axes.fontVoice} onChange={(fontVoice) => store.tweak({ fontVoice: fontVoice as ThemeAxes["fontVoice"] })} />
      <FontChoice role="interface" label="Interface: labels and controls" value={axes.fontInterface} onChange={(fontInterface) => store.tweak({ fontInterface: fontInterface as ThemeAxes["fontInterface"] })} />
      <FontChoice role="instrument" label="Instrument: numbers and timers" value={axes.fontInstrument} onChange={(fontInstrument) => store.tweak({ fontInstrument: fontInstrument as ThemeAxes["fontInstrument"] })} />
      <p className={styles.note}>Instrument faces all have equal-width digits, so a running timer never shifts. Interface faces all stay legible at small sizes.</p>
      <Field label="Type scale"><ChipGroup label="Type scale" value={axes.ramp} options={optionsOf(RAMPS)} onChange={(ramp) => store.tweak({ ramp })} /></Field>
    </div>
  );
}

function SurfaceSection({ axes }: { axes: ThemeAxes }) {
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
      <Field label="Material"><ChipGroup label="Material" value={axes.material} options={optionsOf(MATERIALS)} onChange={(material) => store.tweak({ material })} /></Field>
      <Field label="Selection mark">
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
      <Field label="Icon drawing">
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

function FeelSection({ axes }: { axes: ThemeAxes }) {
  const { store, theme } = useAloft();
  return (
    <div className={styles.stack}>
      <Field label="Density"><Segmented label="Density" value={axes.density} options={optionsOf(DENSITIES)} onChange={(density) => store.tweak({ density })} /></Field>
      <Field label="Motion character"><ChipGroup label="Motion character" value={axes.motion} options={optionsOf(MOTION_CHARACTERS)} onChange={(motion) => store.tweak({ motion })} /></Field>
      <Field label="Animation intensity"><Segmented label="Animation intensity" value={axes.intensity} options={optionsOf(INTENSITIES)} onChange={(intensity) => store.tweak({ intensity })} /></Field>
      {theme.reducedMotion && axes.intensity !== "still" ? <Callout title="Reduced motion is on">Your system or accessibility setting takes priority. Sylf uses gentle fades, whatever the theme asks for.</Callout> : null}
    </div>
  );
}

function AccessSection() {
  const { store, snapshot, access } = useAloft();
  const { access: mine } = snapshot.preference;
  const rows: { title: string; detail: string; value: boolean; system: boolean; onChange: (on: boolean) => void }[] = [
    { title: "More contrast", detail: "Stronger text and outlines.", value: mine.contrast === "more", system: access.moreContrast, onChange: (on) => store.setAccess({ contrast: on ? "more" : "system" }) },
    { title: "Reduce motion", detail: "Replaces movement with short fades.", value: mine.motion === "reduced", system: access.reducedMotion, onChange: (on) => store.setAccess({ motion: on ? "reduced" : "system" }) },
    { title: "Reduce transparency", detail: "Glass turns solid and stops blurring.", value: mine.transparency === "reduced", system: access.reducedTransparency, onChange: (on) => store.setAccess({ transparency: on ? "reduced" : "system" }) },
  ];
  return (
    <div className={styles.stack}>
      <p className={styles.note}>These stay with you when you change themes.</p>
      <Slider label="Text size" min={TEXT_SCALE_RANGE.min} max={TEXT_SCALE_RANGE.max} step={0.05} ticks value={mine.textScale} format={(v) => `${Math.round(v * 100)}%`} onCommit={(textScale) => store.setAccess({ textScale })} />
      {rows.map((row) => (
        <div key={row.title} className={styles.accessRow}>
          <div>
            <strong>{row.title}</strong>
            <p className={styles.note}>{row.detail}{row.system && !row.value ? " Your device already asks for this." : ""}</p>
          </div>
          <Toggle label={row.title} value={row.value || row.system} onChange={row.onChange} />
        </div>
      ))}
    </div>
  );
}

/* ── The Studio ── */

export function ThemeStudio({ initialSection = "color" }: { initialSection?: Section }) {
  const { store, snapshot } = useAloft();
  const { preference, canUndo, canRedo } = snapshot;
  const axes = useLiveAxes();
  const sync = useAloftSync();
  const { simple } = useSuperSimple();
  const [section, setSection] = useState<Section>(initialSection);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState<{ message: string; undo?: () => void; tone?: "caution" } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const dirty = Object.keys(preference.overrides).length > 0;
  const onSaved = preference.saved.some((theme) => theme.id === preference.themeId);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), notice.undo ? 7000 : 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (naming && !element.open) element.showModal();
    if (!naming && element.open) element.close();
  }, [naming]);

  const save = () => {
    const saved = store.saveAs(name);
    setNaming(false);
    setName("");
    setNotice(saved ? { message: `Saved ${saved.name}` } : { message: "Couldn't save: remove a theme first", tone: "caution" });
  };

  return (
    <div className={simple ? `${styles.studio} ${styles.studioSimple}` : styles.studio}>
      <div className={styles.controls}>
        <div className={styles.toolbar}>
          <Segmented label="Mode" value={preference.mode} onChange={(mode) => store.setMode(mode)} options={[{ value: "system", label: "System", icon: <Monitor size={15} aria-hidden="true" /> }, { value: "light", label: "Day", icon: <Sun size={15} aria-hidden="true" /> }, { value: "dark", label: "Night", icon: <Moon size={15} aria-hidden="true" /> }]} />
          {simple ? null : (
          <div className={styles.history}>
            <IconButton label="Undo" icon={<Undo2 size={16} aria-hidden="true" />} disabled={!canUndo} onClick={() => store.undo()} />
            <IconButton label="Redo" icon={<Redo2 size={16} aria-hidden="true" />} disabled={!canRedo} onClick={() => store.redo()} />
            {dirty ? <Button variant="ghost" size="small" icon={<RotateCcw size={14} aria-hidden="true" />} onClick={() => store.revert()}>Revert</Button> : null}
            {dirty && onSaved ? <Button size="small" onClick={() => { store.updateSaved(); setNotice({ message: "Theme updated" }); }}>Update</Button> : null}
            <Button variant="solid" size="small" icon={<Bookmark size={14} aria-hidden="true" />} onClick={() => { setName(dirty || !onSaved ? `My ${themeName(preference)}` : ""); setNaming(true); }}>Save as</Button>
          </div>
          )}
        </div>

        {simple ? null : (
        <p className={styles.status} role="status" aria-live="polite">
          {notice ? (
            <span data-tone={notice.tone}>{notice.message}{notice.undo ? <button type="button" onClick={() => { notice.undo?.(); setNotice(null); }}>Undo</button> : null}</span>
          ) : sync.status === "failed" ? (
            <span data-tone="caution">Applied on this device. Account sync failed. <button type="button" onClick={sync.retry}>Try again</button></span>
          ) : sync.status === "saving" ? "Saving to your account…" : sync.status === "saved" ? "Accent and ground saved to your account." : "Changes apply immediately and stay on this device."}
        </p>
        )}

        <Gallery onNotice={(message, undo) => setNotice({ message, undo })} />

        {simple ? null : (
          <>
        <hr className={styles.rule} />
        <Segmented label="Customize" value={section} onChange={setSection} options={SECTIONS} />
        <div className={styles.section}>
          {section === "color" ? <ColorSection axes={axes} /> : null}
          {section === "type" ? <TypeSection axes={axes} /> : null}
          {section === "surface" ? <SurfaceSection axes={axes} /> : null}
          {section === "feel" ? <FeelSection axes={axes} /> : null}
          {section === "access" ? <AccessSection /> : null}
        </div>
          </>
        )}
      </div>

      {simple ? null : (
        <>
      <aside className={styles.preview} aria-label="Preview"><LiveStage axes={axes} /></aside>

      <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} onClose={() => setNaming(false)}>
        <form method="dialog" onSubmit={(event) => { event.preventDefault(); save(); }}>
          <h2 id={titleId}>Save theme</h2>
          <p className={styles.note}>Keep this combination under its own name.</p>
          <TextField label="Theme name" value={name} onChange={setName} maxLength={40} autoFocus />
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={() => setNaming(false)}>Cancel</Button>
            <Button variant="emphasis" type="submit" disabled={!name.trim()}>Save</Button>
          </div>
        </form>
      </dialog>
        </>
      )}
    </div>
  );
}
