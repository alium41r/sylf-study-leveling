"use client";

import React, { useEffect, useMemo, useRef } from "react";
import {
  ALL_SLOTS,
  getWidgetsInSlot,
  isSlotAllowedForWidget,
  MAX_CHANNELS_WIDTH,
  MIN_CHANNELS_WIDTH,
  slotLabel,
  type SlotId,
  type WidgetId,
} from "@/lib/social-rooms";
import { useSocialRooms } from "./SocialRoomsContext";
import styles from "./RoomsShell.module.css";

export const WIDGET_LABELS: Record<WidgetId, string> = {
  dock: "Dock",
  you: "You",
  channels: "Channels",
  sidePanel: "Side panel",
  search: "Search",
  nowBox: "Now box",
};

const OPTIONAL_WIDGETS = new Set<WidgetId>(["channels", "sidePanel", "search", "nowBox"]);

export interface WidgetInspectorPopoverProps {
  widgetId: WidgetId;
  anchorRect: DOMRect | null;
  onClose: () => void;
}

export function WidgetInspectorPopover({
  widgetId,
  anchorRect,
  onClose,
}: WidgetInspectorPopoverProps) {
  const {
    arrange,
    patchWidget,
    stepWidget,
    toggleWidget,
    setChannelsWidth,
  } = useSocialRooms();

  const popoverRef = useRef<HTMLDivElement>(null);
  const cfg = arrange.widgets[widgetId];
  const isOptional = OPTIONAL_WIDGETS.has(widgetId);

  const allowedSlots = useMemo(
    () => ALL_SLOTS.filter((slot) => isSlotAllowedForWidget(widgetId, slot)),
    [widgetId]
  );

  const siblings = useMemo(
    () => getWidgetsInSlot(arrange, cfg.slot),
    [arrange, cfg.slot]
  );
  const siblingIndex = siblings.indexOf(widgetId);
  const canMoveEarlier = siblingIndex > 0;
  const canMoveLater = siblingIndex !== -1 && siblingIndex < siblings.length - 1;

  // Outside click and Escape close
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      // Ignore clicks on another arrange handle (which switches inspected widget)
      if (target.closest("[data-arrange-widget]")) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const position = useMemo(() => {
    const width = 288;
    const estHeight = widgetId === "channels" ? 464 : isOptional ? 404 : 352;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
    const vh = typeof window !== "undefined" ? window.innerHeight : 800;
    const effectiveHeight = Math.min(estHeight, Math.max(200, vh - 24));
    const maxTop = Math.max(12, vh - effectiveHeight - 12);
    const minLeft = vw >= 768 ? 92 : 12;
    const maxLeft = Math.max(minLeft, vw - width - 12);

    if (!anchorRect) {
      return {
        left: Math.max(minLeft, Math.min(maxLeft, Math.round((vw - width) / 2))),
        top: Math.max(12, Math.min(maxTop, Math.round((vh - effectiveHeight) / 2))),
        tuckClass: styles.tuckTopLeft,
      };
    }

    const spaceAbove = anchorRect.top - 12;
    const spaceBelow = vh - anchorRect.bottom - 12;
    const placeAbove = spaceAbove >= effectiveHeight + 12 || (spaceAbove > spaceBelow && spaceBelow < effectiveHeight + 12);
    const rawTop = placeAbove
      ? Math.round(anchorRect.top - effectiveHeight - 10)
      : Math.round(anchorRect.bottom + 10);
    const top = Math.max(12, Math.min(maxTop, rawTop));

    const centerX = anchorRect.left + anchorRect.width / 2;
    const left = Math.max(minLeft, Math.min(maxLeft, Math.round(centerX - width / 2)));

    const anchorOnRight = centerX > vw / 2;
    const tuckClass = placeAbove
      ? anchorOnRight
        ? styles.tuckBottomRight
        : styles.tuckBottomLeft
      : anchorOnRight
        ? styles.tuckTopRight
        : styles.tuckTopLeft;

    return { left, top, tuckClass };
  }, [anchorRect, widgetId, isOptional]);

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`${WIDGET_LABELS[widgetId]} settings`}
      className={`${styles.tuckedPopover} ${styles.inspectorPopover} ${position.tuckClass}`}
      style={{ left: `${position.left}px`, top: `${position.top}px` }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <h3 className={styles.inspectorTitle}>{WIDGET_LABELS[widgetId]}</h3>

      {/* SHOW */}
      <div className={styles.inspectorSection}>
        <span className={styles.inspectorLabel}>SHOW</span>
        <button
          type="button"
          className={`${styles.inspectorRadioCard} ${
            cfg.visible && cfg.show === "always" ? styles.inspectorRadioCardActive : ""
          }`}
          onClick={() => patchWidget(widgetId, { visible: true, show: "always" })}
        >
          <span
            className={`${styles.inspectorRadioCircle} ${
              cfg.visible && cfg.show === "always" ? styles.inspectorRadioCircleActive : ""
            }`}
          >
            {cfg.visible && cfg.show === "always" && <span className={styles.inspectorRadioDot} />}
          </span>
          <span>Always there</span>
        </button>

        <button
          type="button"
          className={`${styles.inspectorRadioCard} ${
            cfg.visible && cfg.show === "hover" ? styles.inspectorRadioCardActive : ""
          }`}
          onClick={() => patchWidget(widgetId, { visible: true, show: "hover" })}
        >
          <span
            className={`${styles.inspectorRadioCircle} ${
              cfg.visible && cfg.show === "hover" ? styles.inspectorRadioCircleActive : ""
            }`}
          >
            {cfg.visible && cfg.show === "hover" && <span className={styles.inspectorRadioDot} />}
          </span>
          <span>Pop out on hover</span>
        </button>

        {isOptional && (
          <button
            type="button"
            className={`${styles.inspectorRadioCard} ${
              !cfg.visible ? styles.inspectorRadioCardActive : ""
            }`}
            onClick={() => {
              toggleWidget(widgetId, false);
              onClose();
            }}
          >
            <span
              className={`${styles.inspectorRadioCircle} ${
                !cfg.visible ? styles.inspectorRadioCircleActive : ""
              }`}
            >
              {!cfg.visible && <span className={styles.inspectorRadioDot} />}
            </span>
            <span>Hide</span>
          </button>
        )}
      </div>

      {/* SIZE */}
      <div className={styles.inspectorSection}>
        <span className={styles.inspectorLabel}>SIZE</span>
        <div className={styles.inspectorSegmented} role="group" aria-label="Widget size">
          <button
            type="button"
            className={`${styles.inspectorSegBtn} ${
              cfg.size === "full" ? styles.inspectorSegBtnActive : ""
            }`}
            onClick={() => patchWidget(widgetId, { size: "full" })}
          >
            Full
          </button>
          <button
            type="button"
            className={`${styles.inspectorSegBtn} ${
              cfg.size === "compact" ? styles.inspectorSegBtnActive : ""
            }`}
            onClick={() => patchWidget(widgetId, { size: "compact" })}
          >
            Compact
          </button>
        </div>
      </div>

      {/* PLACE */}
      <div className={styles.inspectorSection}>
        <label htmlFor={`place-select-${widgetId}`} className={styles.inspectorLabel}>
          PLACE
        </label>
        <select
          id={`place-select-${widgetId}`}
          className={styles.inspectorSelect}
          value={cfg.slot}
          onChange={(e) => patchWidget(widgetId, { slot: e.target.value as SlotId })}
        >
          {allowedSlots.map((slot) => (
            <option key={slot} value={slot}>
              {slotLabel(slot, "dot")}
            </option>
          ))}
        </select>
      </div>

      {/* Order controls */}
      <div className={styles.inspectorOrderRow}>
        <button
          type="button"
          className={styles.inspectorOrderBtn}
          disabled={!canMoveEarlier}
          onClick={() => stepWidget(widgetId, -1)}
        >
          ← Move earlier
        </button>
        <button
          type="button"
          className={styles.inspectorOrderBtn}
          disabled={!canMoveLater}
          onClick={() => stepWidget(widgetId, 1)}
        >
          Move later →
        </button>
      </div>

      {/* Width slider for Channels */}
      {widgetId === "channels" && (
        <div className={styles.inspectorSection}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <label htmlFor="channels-width-slider" className={styles.inspectorLabel}>
              WIDTH
            </label>
            <span className={styles.tabular} style={{ fontSize: "12px", color: "var(--sr-ink-soft)" }}>
              {arrange.channelsWidth}px
            </span>
          </div>
          <input
            id="channels-width-slider"
            type="range"
            min={MIN_CHANNELS_WIDTH}
            max={MAX_CHANNELS_WIDTH}
            step={2}
            value={arrange.channelsWidth}
            onChange={(e) => setChannelsWidth(Number(e.target.value))}
            style={{ accentColor: "var(--sr-accent)", width: "100%", cursor: "pointer" }}
          />
        </div>
      )}
    </div>
  );
}
