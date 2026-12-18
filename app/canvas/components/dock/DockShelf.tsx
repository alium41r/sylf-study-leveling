"use client";

// Holds the Command Center, Sylvie's ask bar and the row of minimized windows. The Command Center lies along the bottom, centred or
// at either end with the ask bar beside it, or stands upright against a side while the ask bar keeps the bottom (`place`). In Focus
// and Tile it steps out of the way: it slides below the edge, a small "Tools" handle stays, and a hover, a press or keyboard focus
// brings it back and lingers 1800 ms. Pen strokes near the edge never reveal it, because only a press on the handle does.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FocusEvent, type PointerEvent as ReactPointerEvent } from "react";
import { isUprightDock, minimizedWindows, windowTitle } from "@/lib/workspace/windows";
import type { WorkspaceModel } from "@/lib/workspace/model";
import type { WorkspaceState } from "@/lib/workspace/windows";
import { Icon, Plane, Text, TOOL_ICONS } from "../ui";
import type { DockShelfProps } from "../shell-contracts";
import { setChromeRevealed } from "./chrome-reveal";
import { holdDock, releaseDock } from "./dock-hover";
import styles from "./dock.module.css";

export const LINGER_MS = 1800;
export const TOOLS_HANDLE_HEIGHT = 44;

function MinimizedRow({ state, model }: { state: WorkspaceState; model: WorkspaceModel }) {
  const list = minimizedWindows(state);
  if (!list.length) return null;
  return (
    <ul className={styles.minimized} aria-label="Minimized windows" data-testid="workspace-minimized">
      {list.map((window) => {
        const title = windowTitle(state, window);
        return (
          <li key={window.id}>
            <Plane as="button" level="raised" radius="md" type="button" className={styles.chip} aria-label={`Restore ${title}`} data-testid={`minimized-${window.id}`} onClick={() => model.restore(window.id)}>
              <Icon name={TOOL_ICONS[window.tool]} size={15} />
              <Text variant="caption" tone="soft" className={styles.ellipsis}>{title}</Text>
            </Plane>
          </li>
        );
      })}
    </ul>
  );
}

export function DockShelf({ state, model, tuckable, place, top, bottom, safeBottom, edges, sides, tools, ask, askBeside }: DockShelfProps) {
  const [revealed, setRevealed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const band = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const tucked = tuckable && !revealed;
  const upright = isUprightDock(place);

  useEffect(() => () => clearTimeout(timer.current), []);
  const [wasTuckable, setWasTuckable] = useState(tuckable);
  if (wasTuckable !== tuckable) { setWasTuckable(tuckable); setRevealed(false); }
  useEffect(() => { setChromeRevealed(tuckable && revealed); return () => setChromeRevealed(false); }, [tuckable, revealed]);

  const reveal = useCallback(() => { clearTimeout(timer.current); setRevealed(true); }, []);
  const linger = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(() => setRevealed(false), LINGER_MS); }, []);

  // A press anywhere else tucks it away again at once (touch has no "leave").
  useEffect(() => {
    if (!tuckable || !revealed) return;
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (band.current?.contains(target) || handle.current?.contains(target) || (target as HTMLElement).closest?.('[role="dialog"], [role="menu"]')) return;
      clearTimeout(timer.current);
      setRevealed(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [tuckable, revealed]);

  // Focus only reveals for a keyboard: a closing menu hands focus back here, and that must not undo choosing Focus.
  const focusIn = (event: FocusEvent) => { if ((event.target as HTMLElement).matches?.(":focus-visible")) reveal(); };
  const bandHandlers = { onFocus: focusIn, onBlur: linger, onPointerEnter: (e: ReactPointerEvent) => { if (e.pointerType !== "touch") reveal(); }, onPointerLeave: (e: ReactPointerEvent) => { if (e.pointerType !== "touch") linger(); } };

  const shelf = {
    "--safe-bottom": `${safeBottom}px`,
    "--handle-h": `${TOOLS_HANDLE_HEIGHT}px`,
    "--handle-pad": `${Math.max(4, bottom - safeBottom - 8)}px`,
  } as CSSProperties;
  const bandStyle = { left: sides.left, right: sides.right, bottom } as CSSProperties;
  const sideStyle = { top, bottom, ...(place === "left" ? { left: edges.left } : { right: edges.right }) } as CSSProperties;
  const askNode = ask ? <div className={styles.ask} onPointerEnter={holdDock} onPointerLeave={releaseDock} data-testid="workspace-ask">{ask}</div> : null;

  return (
    <div className={styles.shelf} style={shelf} data-place={place} data-tucked={tucked || undefined} data-testid="workspace-dock-shelf">
      {tucked ? (
        <div className={styles.handleBand}>
          {/* A labelled pull-up, not a bare line: people looking for their tools could not find the old handle. */}
          <button ref={handle} type="button" className={styles.handle} aria-label="Show the Command Center" data-testid="dock-reveal" onClick={reveal} onPointerEnter={(e) => { if (e.pointerType === "mouse") reveal(); }}>
            <Plane level="float" radius="full" className={styles.handlePill}>
              <Icon name="chevronUp" size={14} />
              <Text variant="caption" tone="soft">Tools</Text>
            </Plane>
          </button>
        </div>
      ) : null}
      {upright ? (
        <div className={styles.side} data-side={place} style={sideStyle} data-testid="workspace-dock-side">
          {tools}
        </div>
      ) : null}
      {/* The band is as wide as the canvas and only its children are controls, so a window beside them stays pressable. */}
      <div
        ref={band}
        className={styles.band}
        data-tucked={tucked || undefined}
        data-align={place === "bottom-left" ? "start" : place === "bottom-right" ? "end" : "center"}
        aria-hidden={tucked || undefined}
        inert={tucked || undefined}
        style={bandStyle}
        {...bandHandlers}
      >
        <MinimizedRow state={state} model={model} />
        {upright ? askNode : askBeside && askNode ? (
          // The ask bar takes the side of the Command Center that faces the middle of the screen.
          <div className={styles.row} data-testid="workspace-dock-row">
            {place === "bottom-right" ? <>{askNode}{tools}</> : <>{tools}{askNode}</>}
          </div>
        ) : <>{askNode}{tools}</>}
      </div>
    </div>
  );
}
