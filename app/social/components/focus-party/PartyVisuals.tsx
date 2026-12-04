"use client";

// ============================================================================
// PartyVisuals — shared pieces of the Focus Party lobby and room
// ============================================================================
// Sky, campfire meter, target picker, squad feed list and the drop-in
// countdown. Presentational only: state stays in FocusPartyContext.
// ============================================================================

import React, { memo, useEffect, useState } from "react";
import { LogIn, LogOut, Pause, Play, Flame, UserMinus, UserPlus, Zap } from "lucide-react";
import { TargetPixelCompanion } from "@/app/components/companion/TargetPixelCompanion";
import type { SelectedPixelCompanion } from "@/lib/pixel-companion-contract";
import styles from "./FocusParty.module.css";
import {
  PARTY_TARGET_PRESETS,
  formatFocusTime,
  formatShortDuration,
  getCampfireProgress,
  type PartyFocusTarget,
} from "./focus-party-utils";
import type { PartyFeedItem } from "./usePartyFeed";

/**
 * Stand-in party character for members who have not made a pixel companion:
 * a blocky figure with the member's initial, so every seat reads as a person.
 */
export const BlockBuddy = memo(function BlockBuddy({ name, size }: { name: string; size: number }) {
  const initial = (name || "S").trim().charAt(0).toUpperCase() || "S";
  return (
    <span className={styles.buddy} style={{ "--buddy": `${size}px` } as React.CSSProperties} role="img" aria-label={`${name}'s party character`}>
      <span className={styles.buddyHead}>
        <span className={styles.buddyEyes} aria-hidden="true">
          <span />
          <span />
        </span>
        <span className={styles.buddyInitial} aria-hidden="true">{initial}</span>
      </span>
      <span className={styles.buddyBody} aria-hidden="true">
        <span className={styles.buddyArm} />
        <span className={styles.buddyTorso} />
        <span className={styles.buddyArm} />
      </span>
    </span>
  );
});

/** A member's companion when they have one, else their block buddy. */
export function PartyCharacter({
  companion,
  name,
  size,
  label,
}: {
  companion?: SelectedPixelCompanion | null;
  name: string;
  size: number;
  label: string;
}) {
  const hasArt = Boolean(companion && !companion.unavailable && (companion.config || companion.creation));
  return hasArt ? <TargetPixelCompanion companion={companion} size={size} label={label} /> : <BlockBuddy name={name} size={size} />;
}

export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(" ");
}

/** Decorative sky behind the stage: stars, a halo, voxel clouds and cubes. */
export const StageSky = memo(function StageSky() {
  return (
    <div className={styles.sky} aria-hidden="true">
      <div className={styles.stars} />
      <div className={styles.halo} />
      <div className={cx(styles.cloud, styles.cloudA)} />
      <div className={cx(styles.cloud, styles.cloudB)} />
      <div className={cx(styles.cube, styles.cube1)} />
      <div className={cx(styles.cube, styles.cube2)} />
      <div className={cx(styles.cube, styles.cube3)} />
      <div className={styles.ground} />
    </div>
  );
});

// 5×6 pixel flame. 0 = empty, 1 = outer, 2 = body, 3 = core.
const FLAME_PIXELS = [
  0, 0, 1, 0, 0,
  0, 1, 2, 1, 0,
  0, 1, 2, 1, 1,
  1, 2, 3, 2, 1,
  1, 2, 3, 2, 1,
  0, 1, 2, 1, 0,
];

function flameColor(value: number): string {
  switch (value) {
    case 1:
      return "color-mix(in oklab, var(--status-red) 70%, var(--status-gold))";
    case 2:
      return "var(--status-gold)";
    case 3:
      return "color-mix(in oklab, var(--status-gold) 35%, #fff)";
    default:
      return "transparent";
  }
}

export const PixelFlame = memo(function PixelFlame({ level, lit }: { level: number; lit: boolean }) {
  const scale = lit ? 0.7 + Math.min(level, 5) * 0.08 : 0.7;
  return (
    <div className={cx(styles.flame, !lit && styles.flameOff)} aria-hidden="true">
      <div className={styles.flamePixel} style={{ scale: String(scale) }}>
        {FLAME_PIXELS.map((value, i) => (
          <span key={i} style={{ background: flameColor(value) }} />
        ))}
      </div>
    </div>
  );
});

/** The party's collective focus, shown as a campfire that grows by tier. */
export const CampfireMeter = memo(function CampfireMeter({
  collectiveSeconds,
  active,
}: {
  collectiveSeconds: number;
  active: boolean;
}) {
  const progress = getCampfireProgress(active ? collectiveSeconds : 0);
  const lit = active && collectiveSeconds > 0;
  return (
    <div className={styles.campfire} data-testid="party-campfire">
      <PixelFlame level={progress.level} lit={lit} />
      <div className={styles.campfireText}>
        <div className={styles.campfireTitleRow}>
          <span className={cx(styles.display, styles.campfireTier)}>{lit ? progress.tier.label : "Campfire"}</span>
          {active && <span className={styles.campfireTime}>{formatFocusTime(collectiveSeconds)}</span>}
        </div>
        <div
          className={styles.meter}
          role="progressbar"
          aria-label="Campfire progress to the next tier"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress.progress * 100)}
        >
          <div className={styles.meterFill} style={{ width: `${Math.round(progress.progress * 100)}%` }} />
        </div>
        <p className={styles.campfireHint}>
          {!active
            ? "Unlit — the squad's focus time feeds it"
            : progress.next
              ? `${formatShortDuration(progress.secondsToNext)} of squad focus to ${progress.next.label}`
              : "Max tier — a beacon everyone can see"}
        </p>
      </div>
    </div>
  );
});

/** Personal session target: the lobby's mode select. */
export function TargetPicker({
  value,
  onChange,
  disabled,
}: {
  value: PartyFocusTarget;
  onChange: (next: PartyFocusTarget) => void;
  disabled?: boolean;
}) {
  return (
    <div className={styles.target}>
      <div className={styles.targetHead}>
        <span className={styles.eyebrow}>Your target</span>
        <span className={cx(styles.muted)} style={{ fontSize: 11, fontWeight: 700 }}>
          Only you see this
        </span>
      </div>
      <div className={styles.targetChips} role="radiogroup" aria-label="Session target in minutes">
        {PARTY_TARGET_PRESETS.map((preset) => {
          const active = value.minutes === preset.minutes;
          return (
            <button
              key={preset.label}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              data-testid={`party-target-${preset.minutes ?? "open"}`}
              onClick={() => onChange({ ...value, minutes: preset.minutes })}
              className={cx(styles.targetChip, active && styles.targetChipActive)}
            >
              <strong>{preset.minutes ? `${preset.label}m` : preset.label}</strong>
              <span>{preset.hint}</span>
            </button>
          );
        })}
      </div>
      <input
        type="text"
        className={styles.targetInput}
        value={value.label}
        maxLength={60}
        disabled={disabled}
        onChange={(e) => onChange({ ...value, label: e.target.value })}
        placeholder="What are you working on? (optional)"
        aria-label="What you are working on"
      />
    </div>
  );
}

function feedIcon(kind: PartyFeedItem["kind"]) {
  switch (kind) {
    case "joined":
      return { Icon: UserPlus, tone: "" };
    case "left-party":
      return { Icon: UserMinus, tone: styles.feedIconLeave };
    case "dropped-in":
      return { Icon: LogIn, tone: "" };
    case "focusing":
    case "resumed":
      return { Icon: Play, tone: styles.feedIconFocus };
    case "paused":
      return { Icon: Pause, tone: styles.feedIconPause };
    case "left-focus":
      return { Icon: LogOut, tone: styles.feedIconLeave };
    case "campfire":
      return { Icon: Flame, tone: styles.feedIconPause };
    default:
      return { Icon: Zap, tone: "" };
  }
}

function relativeTime(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 10) return "now";
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.round(m / 60)}h`;
}

export function FeedLine({ item }: { item: PartyFeedItem }) {
  return (
    <>
      <b>{item.isSelf ? "You" : item.actor}</b> {item.text}
    </>
  );
}

export function PartyFeedList({ items }: { items: PartyFeedItem[] }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (items.length === 0) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [items.length]);

  if (items.length === 0) {
    return (
      <p className={styles.emptyNote}>
        Quiet for now. Joins, drop-ins, pauses and campfire tiers show up here as they happen.
      </p>
    );
  }
  return (
    <ul className={styles.feedList} aria-live="polite">
      {items.map((item) => {
        const { Icon, tone } = feedIcon(item.kind);
        return (
          <li key={item.id} className={styles.feedItem}>
            <span className={cx(styles.feedIcon, tone)}>
              <Icon size={13} strokeWidth={2.6} />
            </span>
            <span style={{ minWidth: 0 }}>
              <FeedLine item={item} />
            </span>
            <span className={styles.feedTime}>{relativeTime(item.at, Math.max(now, item.at))}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Full-screen "dropping in" countdown shown after Drop In. The server call
 * runs at the same time; navigation waits for both, so the countdown never
 * adds a wait of its own beyond its short animation.
 */
export function DropCountdown({ partyName, onDone }: { partyName: string; onDone: () => void }) {
  const [count, setCount] = useState(3);
  useEffect(() => {
    if (count <= 0) {
      onDone();
      return;
    }
    const t = setTimeout(() => setCount((c) => c - 1), 520);
    return () => clearTimeout(t);
  }, [count, onDone]);

  return (
    <div className={cx(styles.root, styles.dropOverlay)} role="status" aria-live="assertive" data-testid="party-drop-countdown">
      <span className={styles.dropLabel}>Dropping in</span>
      <span key={count} className={cx(styles.display, styles.dropCount)}>
        {count > 0 ? count : "Go"}
      </span>
      <span className={cx(styles.display, styles.dropParty)}>{partyName}</span>
    </div>
  );
}
