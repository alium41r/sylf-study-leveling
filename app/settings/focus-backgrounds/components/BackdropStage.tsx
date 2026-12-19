"use client";

import { Check, Image as ImageIcon, LayoutGrid, MoreHorizontal, SlidersHorizontal, Timer, Users } from "lucide-react";
import { Button, IconButton, Segmented } from "@/app/components/aloft/ui";
import type { ResolvedTimerPlacement, TimerAlign, TimerHeight, TimerSurface } from "@/lib/focus-timer-customization";
import { BackdropScene, TimerMock } from "./BackdropArt";
import { PlacementGrid } from "./PlacementGrid";
import type { BackdropChoice } from "./backdropModel";
import styles from "./Backdrops.module.css";

/** The hero: the browsed backdrop with the timer drawn where it will sit. Tap a cell to move it. */
export function BackdropStage({
  preview,
  surface,
  onSurface,
  placement,
  imageFailed,
  onImageError,
  placing,
  onPlacing,
  onPlace,
  auto,
  adjustOpen,
  onAdjust,
  onMore,
  isCurrent,
  pending,
  loading,
  onUse,
  onReload,
  reloading,
}: {
  preview: BackdropChoice;
  surface: TimerSurface;
  onSurface: (surface: TimerSurface) => void;
  placement: ResolvedTimerPlacement;
  imageFailed: boolean;
  onImageError: () => void;
  placing: boolean;
  onPlacing: (value: boolean) => void;
  onPlace: (align: TimerAlign, height: TimerHeight) => void;
  auto: boolean;
  adjustOpen: boolean;
  onAdjust: () => void;
  onMore: () => void;
  /** The browsed backdrop is already the one this surface uses. */
  isCurrent: boolean;
  pending: boolean;
  loading: boolean;
  onUse: () => void;
  onReload: () => void;
  reloading: boolean;
}) {
  const broken = preview.source !== "classic" && (!preview.url || imageFailed);
  const url = preview.url && !imageFailed ? preview.url : null;
  return (
    <section
      className={styles.stage}
      aria-label="Backdrop preview"
      data-testid="timer-layout-preview"
      data-surface={surface}
      data-timer-align={placement.align}
      data-timer-height={placement.height}
    >
      <BackdropScene
        url={url}
        alt={preview.name}
        focalX={preview.focalX}
        focalY={preview.focalY}
        blur={placement.blur}
        dim={placement.dim}
        onImageError={onImageError}
        className={styles.stageScene}
      >
        {broken ? (
          <div className={styles.unavailable}>
            <ImageIcon size={30} strokeWidth={1.3} aria-hidden="true" />
            <span>Preview unavailable</span>
            {preview.source === "custom" && (
              <Button size="small" disabled={reloading} onClick={onReload}>
                Reload library
              </Button>
            )}
          </div>
        ) : (
          <TimerMock
            align={placement.align}
            height={placement.height}
            size={placement.size}
            density={placement.density}
            room={surface === "room"}
          />
        )}
      </BackdropScene>

      {!broken && placing && (
        <div className={styles.field}>
          <PlacementGrid auto={auto} align={placement.align} height={placement.height} onPlace={onPlace} />
        </div>
      )}

      <div className={`${styles.corner} ${styles.cornerStart}`}>
        <Segmented<TimerSurface>
          label="Surface"
          value={surface}
          options={[
            { value: "solo", label: "Focus", icon: <Timer aria-hidden="true" /> },
            { value: "room", label: "Room", icon: <Users aria-hidden="true" /> },
          ]}
          onChange={onSurface}
        />
      </div>

      <div className={`${styles.corner} ${styles.cornerEnd}`}>
        <IconButton
          className={styles.tap}
          label="Place timer"
          icon={<LayoutGrid />}
          aria-pressed={placing}
          data-on={placing ? "true" : undefined}
          onClick={() => onPlacing(!placing)}
        />
        <IconButton
          className={styles.tap}
          label="Adjust"
          icon={<SlidersHorizontal />}
          aria-pressed={adjustOpen}
          data-on={adjustOpen ? "true" : undefined}
          onClick={onAdjust}
        />
        <IconButton className={styles.tap} label="Options" icon={<MoreHorizontal />} onClick={onMore} />
      </div>

      <div className={`${styles.corner} ${styles.cornerBottomStart}`}>
        <h2 className={styles.name}>
          <span>{preview.name}</span>
          {preview.customised && (
            <span role="img" aria-label="Customised" title="Customised" data-testid="preset-customised">
              <SlidersHorizontal size={14} aria-hidden="true" />
            </span>
          )}
        </h2>
      </div>

      <div className={`${styles.corner} ${styles.cornerBottomEnd}`}>
        {isCurrent ? (
          <span className={styles.activeChip}>
            <Check size={16} aria-hidden="true" />
            Active
          </span>
        ) : (
          <Button variant="solid" className={styles.use} disabled={pending || broken} onClick={onUse}>
            {loading ? "Loading" : "Use"}
          </Button>
        )}
      </div>
    </section>
  );
}
