"use client";

/* eslint-disable @next/next/no-img-element -- Official assets and expiring signed URLs use the existing direct image delivery flow. */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { RotateCcw } from "lucide-react";
import type { UseFocusBackgroundReturn } from "@/app/focus/hooks/useFocusBackground";
import { FocusTimerLayoutPreview } from "@/app/focus/components/FocusTimerLayoutPreview";
import { FocusPartyTimerLayoutRouter } from "@/app/social/components/focus-party/FocusPartyTimerLayoutRouter";
import {
  LAYOUT_KEY_REGISTRY,
  VALID_LAYOUT_KEYS,
} from "@/lib/focus-background-types";
import {
  BACKDROP_BLUR_MAX,
  BACKDROP_DIM_MAX,
  DEFAULT_FOCUS_TIMER_CUSTOMIZATION,
  TIMER_ALIGN_LABELS,
  TIMER_HEIGHT_LABELS,
  TIMER_SIZE_MAX,
  TIMER_SIZE_MIN,
  defaultSurfaceSettings,
  resolveTimerPlacement,
  withSurfaceSettings,
  type ResolvedTimerPlacement,
  type TimerAlignChoice,
  type TimerHeightChoice,
  type TimerStyleChoice,
  type TimerSurface,
  type TimerSurfaceSettings,
} from "@/lib/focus-timer-customization";
import hub from "../../components/MainHub.module.css";
import styles from "./Backdrops.module.css";

/** A backdrop as the settings screen lists it (preset overrides applied). */
export interface TimerLayoutBackdrop {
  key: string;
  name: string;
  source: "classic" | "official" | "custom";
  category: string;
  url: string | null;
  layout: string;
  position: string;
  focalX: number;
  focalY: number;
}

const ALIGN_CHOICES: TimerAlignChoice[] = ["backdrop", "left", "center", "right"];
const HEIGHT_CHOICES: TimerHeightChoice[] = ["backdrop", "top", "middle", "bottom"];
const STYLE_CHOICES: TimerStyleChoice[] = ["backdrop", ...VALID_LAYOUT_KEYS];

const subscribeHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};

function percent(value: number, min: number, max: number) {
  return `${((value - min) / (max - min)) * 100}%`;
}

function sameSettings(a: TimerSurfaceSettings, b: TimerSurfaceSettings) {
  return (Object.keys(a) as (keyof TimerSurfaceSettings)[]).every((key) => a[key] === b[key]);
}

export function TimerLayoutSettings({
  environment,
  backdrops,
  activeKey,
}: {
  environment: UseFocusBackgroundReturn;
  backdrops: TimerLayoutBackdrop[];
  activeKey: string;
}) {
  // The Focus Room's backdrop button links here with #timer-layout-room.
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => "");
  const [chosenSurface, setChosenSurface] = useState<TimerSurface | null>(null);
  const surface: TimerSurface = chosenSurface ?? (hash === "#timer-layout-room" ? "room" : "solo");

  const customization = environment.timerCustomization ?? DEFAULT_FOCUS_TIMER_CUSTOMIZATION;
  const settings = customization[surface];
  const update = (patch: Partial<TimerSurfaceSettings>) =>
    environment.updateTimerCustomization?.((current) => withSurfaceSettings(current, surface, patch));

  const active = backdrops.find((item) => item.key === activeKey) ?? backdrops[0];
  const roomOwn =
    surface === "room" && settings.backdrop !== "same"
      ? backdrops.find((item) => item.key === settings.backdrop)
      : undefined;
  const scene = roomOwn ?? active;
  const placement = resolveTimerPlacement(settings, {
    layoutKey: scene?.layout,
    position: scene?.position,
    focalX: scene?.focalX,
  });
  const isDefault = sameSettings(settings, defaultSurfaceSettings(surface));
  const imageScene = Boolean(scene?.url);
  const surfaceName = surface === "room" ? "Focus Room" : "Focus timer";

  const groups = backdrops.reduce<Record<string, TimerLayoutBackdrop[]>>((all, item) => {
    if (item.source === "classic") return all;
    const group = item.source === "custom" ? "Your library" : item.category;
    (all[group] ??= []).push(item);
    return all;
  }, {});

  return (
    <section className={styles.layoutSection} id="timer-layout" aria-labelledby="timer-layout-title">
      <span id="timer-layout-room" className={styles.anchor} aria-hidden="true" />
      <div className={styles.layoutHeading}>
        <div>
          <h2 id="timer-layout-title">Timer layout</h2>
          <p>Arrange the timer, its size and the backdrop for each place you focus. Saved on this device.</p>
        </div>
        <div className={hub.segmented} role="group" aria-label="Customise">
          <button
            type="button"
            aria-pressed={surface === "solo"}
            onClick={() => setChosenSurface("solo")}
          >
            Focus timer
          </button>
          <button
            type="button"
            aria-pressed={surface === "room"}
            onClick={() => setChosenSurface("room")}
          >
            Focus Room
          </button>
        </div>
      </div>

      <div className={styles.layoutBody}>
        <div className={styles.layoutPreviewColumn}>
          <div
            className={`${styles.artwork} ${imageScene ? "" : styles.classic}`}
            data-testid="timer-layout-preview"
            data-surface={surface}
            data-timer-align={placement.align}
            data-timer-height={placement.height}
          >
            {imageScene ? (
              <img
                src={scene!.url!}
                alt=""
                style={{
                  objectPosition: `${scene!.focalX * 100}% ${scene!.focalY * 100}%`,
                  ...(placement.blur > 0
                    ? { filter: `blur(${placement.blur / 2}px)`, transform: "scale(1.06)" }
                    : {}),
                }}
                decoding="async"
              />
            ) : (
              <div className={styles.classicAura} aria-hidden="true" />
            )}
            {imageScene && placement.dim > 0 && (
              <div className={styles.previewDim} style={{ opacity: placement.dim }} aria-hidden="true" />
            )}
            {surface === "solo" ? (
              <FocusTimerLayoutPreview
                layoutKey={placement.layoutKey}
                timerPosition={placement.align}
                focalX={scene?.focalX}
                focalY={scene?.focalY}
                placement={placement}
                scenic={imageScene}
                subjectName="Your study session"
              />
            ) : (
              <RoomLayoutPreview placement={placement} />
            )}
            <span className={styles.previewBadge}>{surfaceName}</span>
          </div>
          <p className={styles.layoutCaption}>
            {surface === "room" ? (
              <>
                Backdrop: <strong>{scene?.name ?? "Classic Sylf"}</strong>
                {settings.backdrop === "same" ? " · same as your Focus timer" : ""}
              </>
            ) : (
              <>
                Backdrop in use: <strong>{scene?.name ?? "Classic Sylf"}</strong>. Browse below to change it.
              </>
            )}
          </p>
        </div>

        <div className={styles.layoutControls}>
          <fieldset className={styles.controlGroup}>
            <legend className={styles.fieldLabel}>Timer style</legend>
            <div className={styles.styleChoices}>
              {STYLE_CHOICES.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={settings.style === value}
                  title={value === "backdrop" ? "Use each backdrop's own style" : LAYOUT_KEY_REGISTRY[value].label}
                  onClick={() => update({ style: value })}
                >
                  {value === "backdrop" ? "Backdrop" : value[0].toUpperCase() + value.slice(1)}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className={styles.controlGroup}>
            <legend className={styles.fieldLabel}>Position</legend>
            <div className={styles.positionRows}>
              <span className={hub.label}>Side</span>
              <div className={hub.segmented} role="group" aria-label="Timer side">
                {ALIGN_CHOICES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={settings.align === value}
                    onClick={() => update({ align: value })}
                  >
                    {TIMER_ALIGN_LABELS[value]}
                  </button>
                ))}
              </div>
              <span className={hub.label}>Height</span>
              <div className={hub.segmented} role="group" aria-label="Timer height">
                {HEIGHT_CHOICES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={settings.height === value}
                    onClick={() => update({ height: value })}
                  >
                    {TIMER_HEIGHT_LABELS[value]}
                  </button>
                ))}
              </div>
            </div>
            <p className={hub.caption}>
              Backdrop follows each scene&rsquo;s own placement. Phones always centre the timer.
            </p>
          </fieldset>

          <fieldset className={styles.controlGroup}>
            <legend className={styles.fieldLabel}>Size</legend>
            <Range
              id={`${surface}-timer-size`}
              label="Timer size"
              value={settings.size}
              min={TIMER_SIZE_MIN}
              max={TIMER_SIZE_MAX}
              step={0.05}
              format={(value) => `${Math.round(value * 100)}%`}
              onChange={(size) => update({ size })}
            />
            <div className={styles.inlineChoice}>
              <span className={hub.label}>Details</span>
              <div className={hub.segmented} role="group" aria-label="Timer details">
                <button
                  type="button"
                  aria-pressed={settings.density === "default"}
                  onClick={() => update({ density: "default" })}
                >
                  Full
                </button>
                <button
                  type="button"
                  aria-pressed={settings.density === "compact"}
                  onClick={() => update({ density: "compact" })}
                >
                  Compact
                </button>
              </div>
            </div>
          </fieldset>

          <fieldset className={styles.controlGroup}>
            <legend className={styles.fieldLabel}>Backdrop</legend>
            {surface === "room" && (
              <label className={styles.selectField}>
                <span className={hub.label}>Room backdrop</span>
                <select
                  value={settings.backdrop === "same" || roomOwn ? settings.backdrop : "same"}
                  onChange={(event) => update({ backdrop: event.target.value })}
                >
                  <option value="same">Same as my Focus timer</option>
                  <option value="classic">Classic Sylf</option>
                  {Object.entries(groups).map(([group, items]) => (
                    <optgroup key={group} label={group}>
                      {items.map((item) => (
                        <option key={item.key} value={item.key}>
                          {item.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            )}
            <Range
              id={`${surface}-backdrop-dim`}
              label="Dim"
              value={settings.dim}
              min={0}
              max={BACKDROP_DIM_MAX}
              step={0.05}
              format={(value) => `${Math.round(value * 100)}%`}
              onChange={(dim) => update({ dim })}
            />
            <Range
              id={`${surface}-backdrop-blur`}
              label="Blur"
              value={settings.blur}
              min={0}
              max={BACKDROP_BLUR_MAX}
              step={1}
              format={(value) => `${value}px`}
              onChange={(blur) => update({ blur })}
            />
            {!imageScene && <p className={hub.caption}>Dim and blur apply to image backdrops.</p>}
          </fieldset>

          <div className={styles.layoutActions}>
            <button
              type="button"
              className={hub.secondaryButton}
              disabled={isDefault}
              onClick={() =>
                environment.updateTimerCustomization?.((current) => ({
                  ...current,
                  [surface]: defaultSurfaceSettings(surface),
                }))
              }
            >
              <RotateCcw size={13} />
              Reset {surfaceName}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Range({
  id,
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
}) {
  return (
    <div className={styles.rangeSetting}>
      <div>
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{format(value)}</output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ "--range-progress": percent(value, min, max) } as CSSProperties}
      />
    </div>
  );
}

const VIRTUAL_WIDTH = 1280;
const VIRTUAL_HEIGHT = 720;
const noop = async () => {};

/** A scaled, inert picture of the Focus Room: people on the left, the member's timer dock. */
function RoomLayoutPreview({ placement }: { placement: ResolvedTimerPlacement }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      if (element.clientWidth > 0) setScale(element.clientWidth / VIRTUAL_WIDTH);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={styles.roomPreview} aria-hidden="true" inert data-testid="room-layout-preview">
      <div
        className={styles.roomCanvas}
        style={{
          width: VIRTUAL_WIDTH,
          height: VIRTUAL_HEIGHT,
          transform: `scale(${scale})`,
        }}
      >
        <div className={styles.roomPeople}>
          <strong>Study room</strong>
          {["You", "Maya", "Jun"].map((name, index) => (
            <span key={name}>
              <i data-tone={index} />
              {name}
              <small>{["25:00", "41:12", "08:30"][index]}</small>
            </span>
          ))}
        </div>
        <div
          className={styles.roomStageMock}
          style={{ gridColumn: placement.align === "left" ? 2 : "1 / -1" }}
        >
          <FocusPartyTimerLayoutRouter
            myTimerState="FOCUSING"
            myLiveSeconds={1500}
            isActionLoading={false}
            onAction={noop}
            layoutKey={placement.layoutKey}
            placement={placement}
          />
        </div>
      </div>
    </div>
  );
}
