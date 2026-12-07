"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { GripVertical, Link2, Unlink2 } from "lucide-react";
import {
  ALL_PERIMETER_SLOTS,
  detectActivePreset,
  getHiddenWidgets,
  isSlotAllowedForWidget,
  slotLabel,
  slotOrientation,
  type PanelMode,
  type PresetId,
  type SlotId,
  type WidgetId,
} from "@/lib/social-rooms";
import { useSocialRooms } from "./SocialRoomsContext";
import { WIDGET_LABELS, WidgetInspectorPopover } from "./WidgetInspectorPopover";
import styles from "./RoomsShell.module.css";

// ─── Layout Preset Mini SVG Cards ───────────────────────────────────────────

function PresetMiniSvg({ presetId }: { presetId: PresetId }) {
  switch (presetId) {
    case "dock-below":
      return (
        <svg width="46" height="28" viewBox="0 0 46 28" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="12" height="17" rx="2.5" stroke="currentColor" strokeOpacity="0.45" />
          <rect x="16" y="2" width="28" height="17" rx="2.5" stroke="currentColor" strokeOpacity="0.45" />
          <rect x="15" y="22" width="16" height="4" rx="2" fill="var(--sr-accent)" />
        </svg>
      );
    case "dock-left":
      return (
        <svg width="46" height="28" viewBox="0 0 46 28" fill="none" aria-hidden="true">
          <rect x="2" y="5" width="4" height="18" rx="2" fill="var(--sr-accent)" />
          <rect x="8" y="2" width="11" height="24" rx="2.5" stroke="currentColor" strokeOpacity="0.45" />
          <rect x="21" y="2" width="23" height="24" rx="2.5" stroke="currentColor" strokeOpacity="0.45" />
        </svg>
      );
    case "top-bar":
      return (
        <svg width="46" height="28" viewBox="0 0 46 28" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="16" height="4" rx="2" fill="var(--sr-accent)" />
          <rect x="2" y="8" width="12" height="18" rx="2.5" stroke="currentColor" strokeOpacity="0.45" />
          <rect x="16" y="8" width="28" height="18" rx="2.5" stroke="currentColor" strokeOpacity="0.45" />
        </svg>
      );
    case "chat-only":
      return (
        <svg width="46" height="28" viewBox="0 0 46 28" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="42" height="17" rx="2.5" stroke="currentColor" strokeOpacity="0.45" />
          <rect x="15" y="22" width="16" height="4" rx="2" fill="var(--sr-accent)" />
        </svg>
      );
  }
}

function PanelModeSvg({ mode }: { mode: PanelMode }) {
  if (mode === "apart") {
    return (
      <svg width="42" height="28" viewBox="0 0 42 28" fill="none" aria-hidden="true">
        <rect x="2" y="3" width="12" height="22" rx="3" stroke="currentColor" strokeOpacity="0.55" />
        <rect x="17" y="3" width="23" height="22" rx="3" stroke="currentColor" strokeOpacity="0.55" />
      </svg>
    );
  }
  return (
    <svg width="42" height="28" viewBox="0 0 42 28" fill="none" aria-hidden="true">
      <rect x="2" y="3" width="38" height="22" rx="3" stroke="currentColor" strokeOpacity="0.55" />
      <line x1="14" y1="3.5" x2="14" y2="24.5" stroke="currentColor" strokeOpacity="0.45" />
    </svg>
  );
}

// ─── Drop Zone Geometry inside Zoomed Frame ─────────────────────────────────

const DROP_ZONE_POSITIONS: Record<
  Exclude<SlotId, "channel-bottom">,
  React.CSSProperties
> = {
  "top-left": { top: 8, left: "10%", width: "26%", height: 50 },
  "top-middle": { top: 8, left: "38%", width: "24%", height: 50 },
  "top-right": { top: 8, right: "6%", width: "26%", height: 50 },
  "left-top": { top: 68, left: 8, width: 108, height: "23%" },
  "left-middle": { top: "38.5%", left: 8, width: 108, height: "23%" },
  "left-bottom": { bottom: 68, left: 8, width: 108, height: "23%" },
  "right-top": { top: 68, right: 8, width: 108, height: "23%" },
  "right-middle": { top: "38.5%", right: 8, width: 108, height: "23%" },
  "right-bottom": { bottom: 68, right: 8, width: 108, height: "23%" },
  "bottom-left": { bottom: 8, left: "10%", width: "26%", height: 50 },
  "bottom-middle": { bottom: 8, left: "38%", width: "24%", height: 50 },
  "bottom-right": { bottom: 8, right: "6%", width: "26%", height: 50 },
};

// ─── Shared Drag Controller Hook ────────────────────────────────────────────

export interface ArrangeDragState {
  widgetId: WidgetId;
  fromTray: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  dragging: boolean;
  hoveredSlot: SlotId | null;
  anchorEl: HTMLElement | null;
}

export function useArrangeDragController(stageRef: React.RefObject<HTMLDivElement | null>) {
  const {
    arrangeActive,
    setArrangeActive,
    inspectedWidget,
    setInspectedWidget,
    moveWidget,
    toggleWidget,
  } = useSocialRooms();

  const [dragState, setDragState] = useState<ArrangeDragState | null>(null);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const dragRef = useRef<ArrangeDragState | null>(null);
  const isTrackingPointer = dragState !== null;

  const findHoveredSlot = useCallback(
    (clientX: number, clientY: number, widgetId: WidgetId): SlotId | null => {
      const stageEl = stageRef.current;
      if (!stageEl) return null;
      const zones = stageEl.querySelectorAll<HTMLElement>("[data-drop-slot]");
      for (const zone of zones) {
        const slot = zone.dataset.dropSlot as SlotId | undefined;
        if (!slot || !isSlotAllowedForWidget(widgetId, slot)) continue;
        const r = zone.getBoundingClientRect();
        if (
          clientX >= r.left &&
          clientX <= r.right &&
          clientY >= r.top &&
          clientY <= r.bottom
        ) {
          return slot;
        }
      }
      return null;
    },
    [stageRef]
  );

  const startPointerInteraction = useCallback(
    (widgetId: WidgetId, e: React.PointerEvent<HTMLElement>, fromTray = false) => {
      if (!arrangeActive) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.stopPropagation();
      e.preventDefault();

      const anchorEl = e.currentTarget;
      const initial: ArrangeDragState = {
        widgetId,
        fromTray,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        dragging: false,
        hoveredSlot: null,
        anchorEl,
      };
      dragRef.current = initial;
      setDragState(initial);
    },
    [arrangeActive]
  );

  useEffect(() => {
    if (!isTrackingPointer) return;

    const onPointerMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
      const dragging = cur.dragging || dist > 5;
      const hoveredSlot = dragging
        ? findHoveredSlot(e.clientX, e.clientY, cur.widgetId)
        : null;
      const next: ArrangeDragState = {
        ...cur,
        x: e.clientX,
        y: e.clientY,
        dragging,
        hoveredSlot,
      };
      dragRef.current = next;
      setDragState(next);
    };

    const onPointerUp = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;

      if (cur.dragging) {
        const dropSlot = findHoveredSlot(e.clientX, e.clientY, cur.widgetId);
        if (dropSlot) {
          moveWidget(cur.widgetId, dropSlot);
        }
      } else if (cur.fromTray) {
        toggleWidget(cur.widgetId, true);
      } else {
        const handleEl =
          cur.anchorEl?.querySelector<HTMLElement>("[data-arrange-handle]") ?? cur.anchorEl;
        setAnchorRect(handleEl?.getBoundingClientRect() ?? null);
        setInspectedWidget(cur.widgetId);
      }
      dragRef.current = null;
      setDragState(null);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [isTrackingPointer, findHoveredSlot, moveWidget, setInspectedWidget, toggleWidget]);

  // Escape closes inspector first, or exits Arrange mode
  useEffect(() => {
    if (!arrangeActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (dragRef.current) {
          dragRef.current = null;
          setDragState(null);
          return;
        }
        if (inspectedWidget) {
          setInspectedWidget(null);
          return;
        }
        setArrangeActive(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [arrangeActive, inspectedWidget, setInspectedWidget, setArrangeActive]);

  const inspectWidget = useCallback(
    (widgetId: WidgetId, rect: DOMRect | null) => {
      setAnchorRect(rect);
      setInspectedWidget(widgetId);
    },
    [setInspectedWidget]
  );

  return {
    dragState,
    anchorRect,
    startPointerInteraction,
    inspectWidget,
  };
}

// ─── Arrange Frame Wrapper for Widgets ──────────────────────────────────────

export function ArrangeWidgetFrame({
  widgetId,
  onPointerStart,
  onInspect,
  fillHeight = false,
  children,
}: {
  widgetId: WidgetId;
  onPointerStart: (widgetId: WidgetId, e: React.PointerEvent<HTMLElement>) => void;
  onInspect?: (widgetId: WidgetId, rect: DOMRect | null) => void;
  fillHeight?: boolean;
  children: React.ReactNode;
}) {
  const { arrangeActive, inspectedWidget, setInspectedWidget } = useSocialRooms();

  if (!arrangeActive) {
    return <>{children}</>;
  }

  const isSelected = inspectedWidget === widgetId;

  const activateInspector = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    if (onInspect) {
      onInspect(widgetId, rect);
    } else {
      setInspectedWidget(widgetId);
    }
  };

  return (
    <div
      data-arrange-widget={widgetId}
      className={`${styles.arrangeFrameOutline} ${styles.arrangeOutlineActive} ${
        isSelected ? styles.arrangeOutlineSelected : ""
      } ${fillHeight ? styles.arrangeFrameFill : ""}`}
      onPointerDown={(e) => onPointerStart(widgetId, e)}
    >
      <button
        type="button"
        tabIndex={0}
        data-arrange-handle="true"
        aria-label={`Inspect or drag ${WIDGET_LABELS[widgetId]}`}
        className={styles.arrangeHandlePill}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            activateInspector(e.currentTarget);
          }
        }}
        onClick={(e) => {
          if (e.detail === 0) {
            e.stopPropagation();
            activateInspector(e.currentTarget);
          }
        }}
      >
        <GripVertical size={11} aria-hidden="true" />
        <span>{WIDGET_LABELS[widgetId]}</span>
      </button>
      {children}
    </div>
  );
}

// ─── Seam Join / Split Pill ─────────────────────────────────────────────────

export function ArrangeSeamPill({ leftOffset }: { leftOffset: number }) {
  const { arrange, arrangeActive, togglePanels } = useSocialRooms();
  if (!arrangeActive) return null;

  const isJoined = arrange.panels === "joined";
  return (
    <button
      type="button"
      className={styles.arrangeSeamPill}
      style={{ left: `${leftOffset}px` }}
      onClick={(e) => {
        e.stopPropagation();
        togglePanels();
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {isJoined ? <Unlink2 size={13} /> : <Link2 size={13} />}
      <span>{isJoined ? "Split" : "Join"}</span>
    </button>
  );
}

// ─── Drop Zones Inside Zoomed Frame ─────────────────────────────────────────

export function ArrangeDropZones({
  dragState,
  channelsBox,
}: {
  dragState: ArrangeDragState | null;
  channelsBox?: { left: number; bottom: number; width: number } | null;
}) {
  const { arrange } = useSocialRooms();
  if (!dragState || !dragState.dragging) return null;

  const showChannelBottom =
    isSlotAllowedForWidget(dragState.widgetId, "channel-bottom") &&
    arrange.widgets.channels.visible;

  return (
    <div className={styles.dropZoneGrid} aria-hidden="true">
      {ALL_PERIMETER_SLOTS.map((slot) => {
        const hovered = dragState.hoveredSlot === slot;
        return (
          <div
            key={slot}
            data-drop-slot={slot}
            className={`${styles.dropZone} ${hovered ? styles.dropZoneHovered : ""}`}
            style={DROP_ZONE_POSITIONS[slot]}
          >
            <span
              className={`${styles.dropZoneLabel} ${
                hovered ? styles.dropZoneLabelHovered : ""
              }`}
            >
              {slotLabel(slot, "comma")}
            </span>
          </div>
        );
      })}

      {showChannelBottom && (
        <div
          data-drop-slot="channel-bottom"
          className={`${styles.dropZone} ${
            dragState.hoveredSlot === "channel-bottom" ? styles.dropZoneHovered : ""
          }`}
          style={{
            left: channelsBox ? `${channelsBox.left}px` : "12%",
            width: channelsBox ? `${channelsBox.width}px` : `${arrange.channelsWidth}px`,
            bottom: 66,
            height: 60,
          }}
        >
          <span
            className={`${styles.dropZoneLabel} ${
              dragState.hoveredSlot === "channel-bottom" ? styles.dropZoneLabelHovered : ""
            }`}
          >
            {slotLabel("channel-bottom", "comma")}
          </span>
        </div>
      )}
    </div>
  );
}

// ─── Main Arrange Overlay (Top Pill Bar, Not Showing Tray, Ghost, Inspector) ─

const PRESET_LIST: Array<{ id: PresetId; label: string }> = [
  { id: "dock-below", label: "Dock below" },
  { id: "dock-left", label: "Dock left" },
  { id: "top-bar", label: "Top bar" },
  { id: "chat-only", label: "Chat only" },
];

export function ArrangeOverlay({
  dragState,
  anchorRect,
  onStartPointer,
}: {
  dragState: ArrangeDragState | null;
  anchorRect: DOMRect | null;
  onStartPointer: (
    widgetId: WidgetId,
    e: React.PointerEvent<HTMLElement>,
    fromTray?: boolean
  ) => void;
}) {
  const {
    arrange,
    arrangeActive,
    setArrangeActive,
    inspectedWidget,
    setInspectedWidget,
    applyLayoutPreset,
    setPanelsMode,
    resetArrange,
    toggleWidget,
  } = useSocialRooms();

  if (!arrangeActive) return null;

  const activePreset = detectActivePreset(arrange);
  const hiddenWidgets = getHiddenWidgets(arrange);
  const isGhostVertical =
    dragState?.dragging &&
    dragState.hoveredSlot !== null &&
    slotOrientation(dragState.hoveredSlot) === "vertical";

  return (
    <>
      {/* Top-center Floating Arrange Pill Bar */}
      <div
        role="toolbar"
        aria-label="Arrange layout"
        className={styles.arrangeToolbar}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <span
          className={styles.voiceTitle}
          style={{ fontSize: 16, fontWeight: 700, paddingRight: 4, flexShrink: 0 }}
        >
          Arrange
        </span>

        <div className={styles.arrangeGroup}>
          <span className={styles.arrangeGroupLabel}>LAYOUT</span>
          <div className={styles.arrangeCardsRow}>
            {PRESET_LIST.map((preset) => {
              const active = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  className={`${styles.arrangeMiniCard} ${
                    active ? styles.arrangeMiniCardActive : ""
                  }`}
                  onClick={() => applyLayoutPreset(preset.id)}
                >
                  <PresetMiniSvg presetId={preset.id} />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <span aria-hidden="true" className={styles.arrangeDivider} />

        <div className={styles.arrangeGroup}>
          <span className={styles.arrangeGroupLabel}>PANELS</span>
          <div className={styles.arrangeCardsRow}>
            {(["apart", "joined"] as const).map((mode) => {
              const active = arrange.panels === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  className={`${styles.arrangeMiniCard} ${
                    active ? styles.arrangeMiniCardActive : ""
                  }`}
                  onClick={() => setPanelsMode(mode)}
                >
                  <PanelModeSvg mode={mode} />
                  <span>{mode === "apart" ? "Apart" : "Joined"}</span>
                </button>
              );
            })}
          </div>
        </div>

        <span aria-hidden="true" className={styles.arrangeDivider} />

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <button
            type="button"
            className={styles.arrangeBtnReset}
            onClick={resetArrange}
          >
            Reset
          </button>
          <button
            type="button"
            className={styles.arrangeBtnDone}
            onClick={() => setArrangeActive(false)}
          >
            Done
          </button>
        </div>
      </div>

      {/* Bottom-left Not showing tray */}
      {hiddenWidgets.length > 0 && (
        <div className={styles.arrangeNotShowing} aria-label="Hidden widgets">
          <span className={styles.arrangeNotShowingTitle}>Not showing</span>
          {hiddenWidgets.map((widgetId) => (
            <button
              key={widgetId}
              type="button"
              className={styles.arrangeTrayPill}
              title={`Click to show ${WIDGET_LABELS[widgetId]} or drag to a zone`}
              onPointerDown={(e) => onStartPointer(widgetId, e, true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  toggleWidget(widgetId, true);
                }
              }}
              onClick={(e) => {
                if (e.detail === 0) {
                  e.stopPropagation();
                  toggleWidget(widgetId, true);
                }
              }}
            >
              <GripVertical size={11} aria-hidden="true" />
              <span>{WIDGET_LABELS[widgetId]}</span>
            </button>
          ))}
        </div>
      )}

      {/* Drag Ghost & Floating Helper Pill */}
      {dragState?.dragging && (
        <>
          <div
            className={`${styles.dragGhost} ${
              isGhostVertical ? styles.dragGhostVertical : ""
            }`}
            style={{ left: `${dragState.x}px`, top: `${dragState.y}px` }}
          >
            <span>{WIDGET_LABELS[dragState.widgetId]}</span>
          </div>
          {dragState.hoveredSlot && (
            <div
              className={styles.dragHelperPill}
              style={{
                left: `${dragState.x}px`,
                top: `${dragState.y + (isGhostVertical ? 64 : 38)}px`,
              }}
            >
              Let go to put it here
            </div>
          )}
        </>
      )}

      {/* Widget Inspector Popover */}
      {inspectedWidget && !dragState?.dragging && (
        <WidgetInspectorPopover
          widgetId={inspectedWidget}
          anchorRect={anchorRect}
          onClose={() => setInspectedWidget(null)}
        />
      )}
    </>
  );
}
