"use client";

/* eslint-disable @next/next/no-img-element -- Official assets use the existing direct image delivery flow. */
import { useState, type FormEvent, type KeyboardEvent, type MouseEvent } from "react";
import { Check, Crosshair, RotateCcw } from "lucide-react";
import { AppearanceDialog } from "../../components/AppearanceDialog";
import { FocusTimerLayoutPreview } from "@/app/focus/components/FocusTimerLayoutPreview";
import {
  LAYOUT_KEY_REGISTRY,
  VALID_LAYOUT_KEYS,
  VALID_TIMER_POSITIONS,
  type FocusTimerLayoutKey,
  type FocusTimerPosition,
} from "@/lib/focus-background-types";
import type { BackdropComposition, PresetOverride } from "@/lib/focus-timer-customization";
import hub from "../../components/MainHub.module.css";
import styles from "./Backdrops.module.css";

export interface PresetEditorTarget {
  key: string;
  name: string;
  url: string | null;
  /** The backdrop as Sylf ships it. */
  original: BackdropComposition;
  /** The backdrop as the person sees it now (override applied). */
  current: BackdropComposition;
  customised: boolean;
}

const round = (value: number) => Number(Math.max(0, Math.min(1, value)).toFixed(2));

/** Customise a built-in backdrop's timer style, placement and focal point, on this device. */
export function PresetEditor({
  preset,
  onClose,
  onSave,
}: {
  preset: PresetEditorTarget;
  onClose: () => void;
  onSave: (override: PresetOverride | null) => void;
}) {
  const [layout, setLayout] = useState<FocusTimerLayoutKey>(preset.current.layoutKey);
  const [position, setPosition] = useState<FocusTimerPosition>(preset.current.position);
  const [focalX, setFocalX] = useState(preset.current.focalX);
  const [focalY, setFocalY] = useState(preset.current.focalY);
  const hasImage = Boolean(preset.url);

  const selectPoint = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0 || !hasImage) return;
    const rect = event.currentTarget.getBoundingClientRect();
    setFocalX(round((event.clientX - rect.left) / rect.width));
    setFocalY(round((event.clientY - rect.top) / rect.height));
  };
  const movePoint = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!hasImage || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 0.1 : 0.02;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight")
      setFocalX((value) => round(value + (event.key === "ArrowLeft" ? -step : step)));
    else setFocalY((value) => round(value + (event.key === "ArrowUp" ? -step : step)));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const { original } = preset;
    const override: PresetOverride = {};
    if (layout !== original.layoutKey) override.style = layout;
    if (position !== original.position) override.position = position;
    if (hasImage && (focalX !== original.focalX || focalY !== original.focalY)) {
      override.focalX = focalX;
      override.focalY = focalY;
    }
    onSave(Object.keys(override).length > 0 ? override : null);
    onClose();
  };

  return (
    <AppearanceDialog title={`Customise ${preset.name}`} onClose={onClose}>
      <form onSubmit={submit} className={styles.editorForm} data-testid="preset-editor">
        <div className={styles.editorBody}>
          <div className={styles.editorCanvas}>
            <div className={`${styles.focalPreview} ${hasImage ? "" : styles.classic}`}>
              {hasImage ? (
                <img
                  src={preset.url!}
                  alt=""
                  style={{ objectPosition: `${focalX * 100}% ${focalY * 100}%` }}
                />
              ) : (
                <span className={styles.classicAura} aria-hidden="true" />
              )}
              <FocusTimerLayoutPreview
                layoutKey={layout}
                timerPosition={position}
                focalX={focalX}
                focalY={focalY}
                scenic={hasImage}
                subjectName="Your study session"
              />
              {hasImage && (
                <>
                  <button
                    type="button"
                    className={styles.focalHit}
                    onClick={selectPoint}
                    onKeyDown={movePoint}
                    aria-label="Artwork focal point. Click or use arrow keys to reposition."
                    aria-describedby="preset-focal-coordinates"
                  />
                  <i className={styles.reticle} style={{ left: `${focalX * 100}%`, top: `${focalY * 100}%` }}>
                    <Crosshair size={18} />
                  </i>
                </>
              )}
            </div>
            <div className={styles.focalHelp}>
              <p>
                {hasImage ? "Keep the important part in view." : "Classic Sylf has no artwork to frame."}
                <small>
                  {hasImage
                    ? "Click the image or use arrow keys to set its focal point."
                    : "Choose how its timer looks and where it sits."}
                </small>
              </p>
            </div>
            <p id="preset-focal-coordinates" className={styles.imageMeta}>
              {hasImage
                ? `Focal point ${Math.round(focalX * 100)}%, ${Math.round(focalY * 100)}% · saved on this device`
                : "Saved on this device"}
            </p>
          </div>
          <fieldset className={styles.editorFields}>
            <div>
              <span className={styles.fieldLabel} id="preset-position-label">
                Timer position
              </span>
              <div className={styles.positionOptions} role="group" aria-labelledby="preset-position-label">
                {VALID_TIMER_POSITIONS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={position === value}
                    onClick={() => setPosition(value)}
                  >
                    <i data-position={value} />
                    <span>{value === "auto" ? "Automatic" : value[0].toUpperCase() + value.slice(1)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className={styles.fieldLabel} id="preset-layout-label">
                Timer style
              </span>
              <div className={styles.styleOptions} role="group" aria-labelledby="preset-layout-label">
                {VALID_LAYOUT_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    title={LAYOUT_KEY_REGISTRY[key].label}
                    aria-pressed={layout === key}
                    onClick={() => setLayout(key)}
                  >
                    {key[0].toUpperCase() + key.slice(1)}
                  </button>
                ))}
              </div>
            </div>
            <p className={hub.caption}>
              Sylf&rsquo;s original: {preset.original.layoutKey[0].toUpperCase() + preset.original.layoutKey.slice(1)},{" "}
              {preset.original.position === "auto" ? "automatic" : preset.original.position} placement.
            </p>
          </fieldset>
        </div>
        <div className={styles.editorActions}>
          {preset.customised && (
            <button
              type="button"
              className={`${hub.secondaryButton} ${styles.restoreButton}`}
              onClick={() => {
                onSave(null);
                onClose();
              }}
            >
              <RotateCcw size={13} />
              Restore original
            </button>
          )}
          <button type="button" className={hub.secondaryButton} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={hub.primaryButton}>
            <Check size={14} />
            Save
          </button>
        </div>
      </form>
    </AppearanceDialog>
  );
}
