"use client";

// The dock's Layout menu: the five arrangements (with their keys), the layouts someone kept by name, and where the dock rests.
import { useCallback, useRef, useState, type FormEvent } from "react";
import { DOCK_LABELS, DOCK_PLACES, LAYOUT_LABELS, MAX_NAMED_LAYOUTS, WORKSPACE_LAYOUTS, type WorkspaceLayout, type WorkspaceState } from "@/lib/workspace/windows";
import type { WorkspaceModel } from "@/lib/workspace/model";
import { Icon, IconButton, Kbd, Text, type GlyphName } from "../ui";
import { Popover, type PopoverSide } from "./Popover";
import styles from "./dock.module.css";

export const LAYOUT_ICONS: Record<WorkspaceLayout, GlyphName> = { free: "float", focus: "expand", split: "split", assistant: "sylvie", fill: "fit" };
export const LAYOUT_DETAILS: Record<WorkspaceLayout, string> = {
  free: "Move and resize windows",
  focus: "Give one tool the view",
  split: "Keep two tools in view",
  assistant: "Work beside Sylvie",
  fill: "Give each tool its own tile",
};
/** Alt + key, matched by physical key in useWorkspaceKeys. Tile windows has no key. */
export const LAYOUT_KEYS: Partial<Record<WorkspaceLayout, string>> = { free: "D", focus: "F", split: "S", assistant: "A" };

export function LayoutMenu({ state, model, side, roomy, compact, notify, onOpenChange }: {
  state: WorkspaceState;
  model: WorkspaceModel;
  side: PopoverSide;
  roomy: boolean;
  compact: boolean;
  notify(message: string): void;
  onOpenChange?(open: boolean): void;
}) {
  const [open, setOpenState] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const setOpen = useCallback((next: boolean) => { setOpenState(next); if (!next) setNaming(null); onOpenChange?.(next); }, [onOpenChange]);
  const close = useCallback((restore: boolean) => { setOpen(false); if (restore) trigger.current?.focus(); }, [setOpen]);

  const tucks = state.layout === "focus" || state.layout === "fill";
  const full = state.layouts.length >= MAX_NAMED_LAYOUTS;
  const hasOpen = state.windows.some((window) => !window.minimized);
  const label = `Layout: ${LAYOUT_LABELS[state.layout]}`;

  const choose = (layout: WorkspaceLayout) => { model.setLayout(layout); close(true); };
  const save = (event: FormEvent) => {
    event.preventDefault();
    const name = naming?.trim();
    if (!name) return;
    model.saveLayout(name);
    notify(`Saved as ${name}`);
    close(true);
  };

  return (
    <div className={styles.anchor} ref={wrap}>
      {roomy ? (
        <button ref={trigger} type="button" className={styles.layoutButton} aria-haspopup="menu" aria-expanded={open} data-testid="dock-layout" onClick={() => setOpen(!open)}>
          <Icon name={LAYOUT_ICONS[state.layout]} size={17} />
          <Text variant="label" tone="ink">{LAYOUT_LABELS[state.layout]}</Text>
          <Icon name="chevronDown" size={13} />
        </button>
      ) : (
        <IconButton ref={trigger} icon={LAYOUT_ICONS[state.layout]} size="small" bare label={label} active={state.layout !== "free"} aria-haspopup="menu" aria-expanded={open} data-testid="dock-layout" onClick={() => setOpen(!open)} />
      )}
      <Popover open={open} onClose={close} side={side} label="Layout" anchor={wrap}>
        <div role="group" aria-label="Arrangement">
          {WORKSPACE_LAYOUTS.map((layout) => {
            const disabled = (compact && layout !== "free") || (layout === "fill" && !hasOpen);
            const detail = compact && layout !== "free" ? "Available in a wider window" : layout === "free" && state.saved ? "Restore your previous arrangement" : LAYOUT_DETAILS[layout];
            return (
              <button key={layout} type="button" role="menuitemradio" aria-checked={state.layout === layout} disabled={disabled} className={styles.menuItem} data-testid={`layout-${layout}`} onClick={() => choose(layout)}>
                <Icon name={LAYOUT_ICONS[layout]} size={18} />
                <span className={styles.menuText}>
                  <Text variant="small" tone="ink">{LAYOUT_LABELS[layout]}</Text>
                  <Text variant="caption" tone="faint">{detail}</Text>
                </span>
                {LAYOUT_KEYS[layout] ? <span className={styles.menuKeys}><Kbd>Alt</Kbd><Kbd>{LAYOUT_KEYS[layout]}</Kbd></span> : null}
                {state.layout === layout ? <Icon name="check" size={15} active /> : null}
              </button>
            );
          })}
        </div>

        {state.layouts.length || state.windows.length ? <div className={styles.menuRule} role="separator" /> : null}
        {state.layouts.length ? <Text variant="label" tone="faint" className={styles.menuHeading}>Saved layouts</Text> : null}
        {state.layouts.map((saved) => (
          <div key={saved.id} className={styles.savedRow}>
            <button type="button" role="menuitem" className={styles.menuItem} data-testid={`saved-${saved.id}`} onClick={() => { model.applySavedLayout(saved.id); close(true); }}>
              <Icon name="layers" size={18} />
              <span className={styles.menuText}>
                <Text variant="small" tone="ink">{saved.name}</Text>
                <Text variant="caption" tone="faint">{saved.windows.length} {saved.windows.length === 1 ? "window" : "windows"}</Text>
              </span>
            </button>
            <IconButton icon="trash" size="small" bare label={`Remove ${saved.name}`} role="menuitem" data-testid={`delete-${saved.id}`} onClick={() => { model.deleteSavedLayout(saved.id); notify(`Removed ${saved.name}`); }} />
          </div>
        ))}
        {naming !== null ? (
          <form className={styles.nameForm} onSubmit={save}>
            <input autoFocus className={styles.nameInput} aria-label="Layout name" placeholder="Revision desk" maxLength={40} value={naming}
              onChange={(event) => setNaming(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); setNaming(null); } }} />
            <button type="submit" className={styles.pillButton} disabled={!naming.trim()}>Save</button>
          </form>
        ) : state.windows.length ? (
          <button type="button" role="menuitem" className={styles.menuItem} disabled={full} data-testid="layout-save" onClick={() => setNaming("")}>
            <Icon name="bookmark" size={18} />
            <span className={styles.menuText}>
              <Text variant="small" tone="ink">Save this layout</Text>
              {full ? <Text variant="caption" tone="faint">{`Up to ${MAX_NAMED_LAYOUTS} layouts; remove one first`}</Text> : null}
            </span>
          </button>
        ) : null}

        {compact ? null : (
          <>
            <div className={styles.menuRule} role="separator" />
            <Text variant="label" tone="faint" className={styles.menuHeading}>Move the toolbar</Text>
            {tucks ? <Text variant="caption" tone="faint" className={styles.menuNote}>This layout keeps it along the bottom.</Text> : null}
            <div role="group" aria-label="Toolbar position">
              {DOCK_PLACES.map((place) => (
                <button key={place} type="button" role="menuitemradio" aria-checked={state.dock === place} className={styles.menuItem} data-testid={`dock-place-${place}`} onClick={() => { model.setDock(place); close(true); }}>
                  <span className={styles.menuText}><Text variant="small" tone="ink">{DOCK_LABELS[place]}</Text></span>
                  {state.dock === place ? <Icon name="check" size={15} active /> : null}
                </button>
              ))}
            </div>
          </>
        )}
      </Popover>
    </div>
  );
}
