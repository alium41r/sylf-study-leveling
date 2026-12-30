"use client";

import { Check, Monitor, Moon, Palette, Pencil, Plus, RotateCcw, Sun, Trash2 } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useAloftSync } from "@/app/components/aloft/AloftAccountSync";
import { useAloft, useLiveAxes } from "@/app/components/aloft/AloftProvider";
import { useSuperSimple } from "@/app/components/super-simple";
import { Button, IconButton, Segmented, TextField } from "@/app/components/aloft/ui";
import { ACCENT_SWATCHES, PRESET_ORDER, contrast, THEME_PRESETS, themeName, type PresetId } from "@/lib/aloft";
import { useWorldGoods } from "@/app/components/world/useWorldGoods";
import { WorldLock } from "@/app/components/world/WorldLock";
import { MARKET_THEMES, SOLD_PRESETS } from "@/lib/aloft/market-themes";
import { HubSheet } from "../../components/hub";
import { GroupTiles } from "./GroupTiles";
import { GROUP_LABELS, GROUP_ORDER, GroupControls, type GroupId } from "./StudioGroups";
import { ThemeCarousel, type Slide } from "./ThemeCarousel";
import styles from "./ThemeStudio.module.css";

const WIDE = "(min-width: 1024px)";

function subscribeWide(notify: () => void) {
  const query = typeof window.matchMedia === "function" ? window.matchMedia(WIDE) : null;
  query?.addEventListener?.("change", notify);
  return () => query?.removeEventListener?.("change", notify);
}
const wideNow = () => (typeof window.matchMedia === "function" ? Boolean(window.matchMedia(WIDE)?.matches) : false);

/** True from 1024px: the stage sits at the left and the chosen group's controls open inline at the right. */
function useWide(): boolean {
  return useSyncExternalStore(subscribeWide, wideNow, () => false);
}

type Notice = { message: string; undo?: () => void; tone?: "caution" };
type NameSheet = { kind: "save" } | { kind: "rename"; id: string } | null;

export function ThemeStudio() {
  const { store, snapshot } = useAloft();
  const { preference } = snapshot;
  const axes = useLiveAxes();
  const sync = useAloftSync();
  const { simple, isMobileForced } = useSuperSimple();
  const wide = useWide();
  // Mobile runs in Simple Mode exclusively, so keep full customisation available with a streamlined mobile layout.
  const hideCustomise = simple && !isMobileForced;

  const slides: Slide[] = [
    ...PRESET_ORDER.map((id: PresetId) => ({ id, name: THEME_PRESETS[id].name, axes: THEME_PRESETS[id].axes })),
    ...MARKET_THEMES.filter((theme) => !preference.saved.some((saved) => saved.id === theme.id)).map(({ id, name, axes }) => ({ id, name, axes })),
    ...preference.saved.map((theme) => ({ id: theme.id, name: theme.name, axes: theme.axes })),
  ];
  const activeIndex = Math.max(0, slides.findIndex((slide) => slide.id === preference.themeId));
  const [index, setIndex] = useState(activeIndex);
  const [seenTheme, setSeenTheme] = useState(preference.themeId);
  if (seenTheme !== preference.themeId) {
    setSeenTheme(preference.themeId);
    setIndex(activeIndex);
  }
  const at = Math.min(index, slides.length - 1);
  const current = slides[at];
  const isActive = current.id === preference.themeId;
  const savedCurrent = preference.saved.find((theme) => theme.id === current.id);
  const { owns } = useWorldGoods();
  const forSale = savedCurrent ? undefined : MARKET_THEMES.find((theme) => theme.id === current.id);
  // Anyone may look. Choosing needs it to be theirs, unless they are already wearing it.
  const sku = forSale?.sku ?? SOLD_PRESETS[current.id as PresetId];
  const locked = !isActive && sku !== undefined && !owns(sku) ? sku : null;
  const use = () => {
    if (!forSale) store.selectTheme(current.id);
    else if (!store.adopt(forSale)) setNotice({ message: "No room: remove a saved theme first", tone: "caution" });
  };

  const [group, setGroup] = useState<GroupId | null>(null);
  const [naming, setNaming] = useState<NameSheet>(null);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const dirty = Object.keys(preference.overrides).length > 0;
  const onSaved = preference.saved.some((theme) => theme.id === preference.themeId);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), notice.undo ? 7000 : 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const openSave = () => {
    setName(dirty || !onSaved ? `My ${themeName(preference)}` : "");
    setNaming({ kind: "save" });
  };
  const submitName = () => {
    if (!naming) return;
    if (naming.kind === "save") {
      const saved = store.saveAs(name);
      setNotice(saved ? { message: `Saved ${saved.name}` } : { message: "Couldn't save: remove a theme first", tone: "caution" });
    } else {
      store.renameSaved(naming.id, name);
    }
    setNaming(null);
    setName("");
  };

  const commitAccent = (accentHex: string) => {
    store.cancelPreview();
    store.tweak({ accentHex });
  };
  const accents = [...ACCENT_SWATCHES, ...preference.recents.accents.filter((hex) => !ACCENT_SWATCHES.some((swatch) => swatch.hex.toLowerCase() === hex.toLowerCase())).map((hex) => ({ name: `Recent ${hex.toUpperCase()}`, hex }))];

  const shown: GroupId | null = wide ? (group ?? "colour") : null;
  const sheet = wide ? null : group;

  return (
    <div className={styles.studio} data-simple={hideCustomise ? "true" : undefined}>
      <section className={styles.stage} aria-label="Preview">
        <ThemeCarousel slides={slides} index={at} onIndex={setIndex} activeId={preference.themeId} liveAxes={axes} trailing={hideCustomise ? undefined : (
          <button type="button" className={styles.disc} aria-label="Save theme" title="Save theme" onClick={openSave}>
            <i className={styles.addDisc}><Plus size={16} aria-hidden="true" /></i>
          </button>
        )} />
        <div className={styles.useRow}>
          {isActive ? (
            <button type="button" className={styles.activeChip} aria-pressed="true">
              <Check size={16} aria-hidden="true" />
              Active
            </button>
          ) : locked ? (
            <WorldLock sku={locked} />
          ) : (
            <Button variant="emphasis" className={styles.use} onClick={use}>Use</Button>
          )}
          {!hideCustomise && isActive && dirty ? <IconButton label="Revert" icon={<RotateCcw size={16} aria-hidden="true" />} className={styles.big} onClick={() => store.revert()} /> : null}
          {!hideCustomise && isActive && dirty && onSaved ? <Button size="small" onClick={() => { store.updateSaved(); setNotice({ message: "Theme updated" }); }}>Update</Button> : null}
          {!hideCustomise && savedCurrent ? (
            <>
              <IconButton label={`Rename ${savedCurrent.name}`} icon={<Pencil size={16} aria-hidden="true" />} className={styles.big} onClick={() => { setName(savedCurrent.name); setNaming({ kind: "rename", id: savedCurrent.id }); }} />
              <IconButton label={`Delete ${savedCurrent.name}`} icon={<Trash2 size={16} aria-hidden="true" />} className={styles.big} onClick={() => { store.deleteSaved(savedCurrent.id); setNotice({ message: `${savedCurrent.name} deleted`, undo: () => store.undo() }); }} />
            </>
          ) : null}
        </div>
      </section>

      <div className={styles.controls}>
        {hideCustomise ? null : (
          <p className={styles.status} role="status" aria-live="polite">
            {notice ? (
              <span data-tone={notice.tone}>{notice.message}{notice.undo ? <button type="button" onClick={() => { notice.undo?.(); setNotice(null); }}>Undo</button> : null}</span>
            ) : sync.status === "failed" ? (
              <span data-tone="caution">Not saved to your account. <button type="button" onClick={sync.retry}>Try again</button></span>
            ) : null}
          </p>
        )}

        <Segmented
          className={styles.mode}
          label="Mode"
          value={preference.mode}
          onChange={(next) => store.setMode(next)}
          options={[
            { value: "system", label: "System", icon: <Monitor size={18} aria-hidden="true" /> },
            { value: "light", label: "Day", icon: <Sun size={18} aria-hidden="true" /> },
            { value: "dark", label: "Night", icon: <Moon size={18} aria-hidden="true" /> },
          ]}
        />

        {hideCustomise ? null : (
          <>
            {shown === "colour" ? null : (
            <div className={styles.swatchRail} role="group" aria-label="Accent">
              {accents.map((swatch) => {
                const selected = swatch.hex.toLowerCase() === axes.accentHex.toLowerCase();
                return (
                  <button key={swatch.hex} type="button" className={styles.disc} aria-label={swatch.name} aria-pressed={selected} title={swatch.name} onClick={() => commitAccent(swatch.hex.toLowerCase())}>
                    <i style={{ background: swatch.hex, color: contrast(swatch.hex, "#ffffff") >= contrast(swatch.hex, "#000000") ? "#ffffff" : "#000000" }}>{selected ? <Check size={14} aria-hidden="true" /> : null}</i>
                  </button>
                );
              })}
              <button type="button" className={styles.disc} aria-label="Custom colour" title="Custom colour" onClick={() => setGroup("colour")}>
                <i className={styles.discCustom}><Palette size={14} aria-hidden="true" /></i>
              </button>
            </div>
            )}

            <GroupTiles axes={axes} active={shown ?? group} onPick={setGroup} mobileSimple={isMobileForced} />

            {shown ? (
              <section className={styles.panel} aria-label={GROUP_LABELS[shown]}>
                <GroupControls id={shown} axes={axes} />
              </section>
            ) : null}
          </>
        )}
      </div>

      <HubSheet open={sheet !== null} onClose={() => setGroup(null)} title={sheet ? GROUP_LABELS[sheet] : ""}>
        {sheet ? (
          <div className={styles.sheetBody}>
            <div className={styles.sheetTabs} role="tablist" aria-label="Customise sections">
              {GROUP_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={sheet === id}
                  className={styles.sheetTab}
                  onClick={() => setGroup(id)}
                >
                  {GROUP_LABELS[id]}
                </button>
              ))}
            </div>
            <GroupControls id={sheet} axes={axes} />
          </div>
        ) : null}
      </HubSheet>
      <HubSheet open={naming !== null} onClose={() => setNaming(null)} title={naming?.kind === "rename" ? "Rename" : "Save theme"}>
        <form className={styles.nameForm} onSubmit={(event) => { event.preventDefault(); submitName(); }}>
          <TextField label={naming?.kind === "rename" ? "Rename theme" : "Theme name"} value={name} onChange={setName} maxLength={40} autoFocus />
          <div className={styles.nameActions}>
            <Button variant="ghost" onClick={() => setNaming(null)}>Cancel</Button>
            <Button variant="emphasis" type="submit" disabled={!name.trim()}>{naming?.kind === "rename" ? "Rename" : "Save"}</Button>
          </div>
        </form>
      </HubSheet>
    </div>
  );
}
