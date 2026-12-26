"use client";

import { useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { Button, Segmented } from "@/app/components/aloft/ui";
import { HubSheet } from "../../components/hub";
import type { FocusBackgroundViewport, FocusTimerPosition } from "@/lib/focus-background-types";
import type { BackdropComposition, PresetOverride } from "@/lib/focus-timer-customization";
import { FocalPicker } from "./FocalPicker";
import styles from "./Backdrops.module.css";

export interface PresetEditorTarget {
  key: string;
  name: string;
  url: string | null;
  viewport?: FocusBackgroundViewport;
  /** The backdrop as Sylf ships it. */
  original: BackdropComposition;
  /** The backdrop as the person sees it now (override applied). */
  current: BackdropComposition;
  customised: boolean;
}

const POSITIONS: FocusTimerPosition[] = ["auto", "left", "center", "right"];
const POSITION_LABELS: Record<FocusTimerPosition, string> = {
  auto: "Auto",
  left: "Left",
  center: "Centre",
  right: "Right",
};

/** Customise a built-in backdrop's timer placement and focal point, on this device. */
export function PresetEditor({
  preset,
  onClose,
  onSave,
}: {
  preset: PresetEditorTarget;
  onClose: () => void;
  onSave: (override: PresetOverride | null) => void;
}) {
  const [position, setPosition] = useState<FocusTimerPosition>(preset.current.position);
  const [focalX, setFocalX] = useState(preset.current.focalX);
  const [focalY, setFocalY] = useState(preset.current.focalY);
  const hasImage = Boolean(preset.url);

  const save = () => {
    const { original } = preset;
    const override: PresetOverride = {};
    if (position !== original.position) override.position = position;
    if (hasImage && (focalX !== original.focalX || focalY !== original.focalY)) {
      override.focalX = focalX;
      override.focalY = focalY;
    }
    onSave(Object.keys(override).length > 0 ? override : null);
    onClose();
  };

  return (
    <HubSheet
      open
      onClose={onClose}
      title={`Customise ${preset.name}`}
      size="wide"
      footer={
        <>
          {preset.customised && (
            <Button
              icon={<RotateCcw />}
              onClick={() => {
                onSave(null);
                onClose();
              }}
            >
              Restore original
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="solid" icon={<Check />} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <form
        className={styles.editorForm}
        data-testid="preset-editor"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <FocalPicker
          url={preset.url}
          focalX={focalX}
          focalY={focalY}
          position={position}
          viewport={preset.viewport ?? "desktop"}
          interactive={hasImage}
          describedBy="preset-focal-coordinates"
          onChange={(x, y) => {
            setFocalX(x);
            setFocalY(y);
          }}
        />
        {hasImage && (
          <p id="preset-focal-coordinates" className={styles.editorMeta}>
            <span>
              {Math.round(focalX * 100)}% · {Math.round(focalY * 100)}%
            </span>
          </p>
        )}
        <fieldset className={styles.editorFields}>
          <Segmented
            label="Timer position"
            value={position}
            options={POSITIONS.map((value) => ({ value, label: POSITION_LABELS[value] }))}
            onChange={setPosition}
          />
        </fieldset>
      </form>
    </HubSheet>
  );
}
