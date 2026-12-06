"use client";

import React, { useEffect, useSyncExternalStore } from "react";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(callback: () => void): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return () => {};
  }
  const mql = window.matchMedia(REDUCED_MOTION_QUERY);
  if (typeof mql.addEventListener === "function") {
    mql.addEventListener("change", callback);
    return () => mql.removeEventListener("change", callback);
  }
  // Legacy Safari fallback
  mql.addListener?.(callback);
  return () => mql.removeListener?.(callback);
}

function getReducedMotionSnapshot(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot(): boolean {
  return false;
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );
}

const SKELETON_STYLE_ID = "sylf-deferred-skeleton-styles";
const SKELETON_CSS = `
.sylf-skeleton-block {
  position: relative;
  overflow: hidden;
  background-color: var(--surface-2);
  border: 1px solid var(--border-subtle);
}
@media (prefers-reduced-motion: no-preference) {
  .sylf-skeleton-shimmer::after {
    content: "";
    position: absolute;
    inset: 0;
    transform: translateX(-100%);
    background: linear-gradient(
      90deg,
      transparent 0%,
      var(--accent-primary-dim) 50%,
      transparent 100%
    );
    animation: sylfSkeletonShimmer 1.6s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    will-change: transform;
  }
  .sylf-stale-dot {
    animation: sylfStalePulse 1.8s ease-in-out infinite;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sylf-skeleton-shimmer::after {
    content: none !important;
    animation: none !important;
  }
  .sylf-stale-dot {
    animation: none !important;
  }
}
@keyframes sylfSkeletonShimmer {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(100%); }
}
@keyframes sylfStalePulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}
`;

let activeSkeletonMountCount = 0;

/**
 * Mounts the shared skeleton shimmer CSS into <head> ONLY while at least one
 * skeleton or refresh pill is mounted, removing it immediately on unmount.
 */
function useSkeletonStylesheet(): void {
  useEffect(() => {
    if (typeof document === "undefined") return;
    activeSkeletonMountCount += 1;
    let styleEl = document.getElementById(
      SKELETON_STYLE_ID
    ) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = SKELETON_STYLE_ID;
      styleEl.textContent = SKELETON_CSS;
      document.head.appendChild(styleEl);
    }
    return () => {
      activeSkeletonMountCount = Math.max(0, activeSkeletonMountCount - 1);
      if (activeSkeletonMountCount === 0) {
        document.getElementById(SKELETON_STYLE_ID)?.remove();
      }
    };
  }, []);
}

const RADIUS_MAP = {
  sm: "6px",
  md: "10px",
  lg: "14px",
  xl: "18px",
  full: "9999px",
} as const;

export interface SkeletonBlockProps {
  width?: number | string;
  height?: number | string;
  rounded?: keyof typeof RADIUS_MAP | number;
  className?: string;
  style?: React.CSSProperties;
  "data-testid"?: string;
}

export function SkeletonBlock({
  width = "100%",
  height = 16,
  rounded = "md",
  className = "",
  style,
  "data-testid": testId,
}: SkeletonBlockProps) {
  useSkeletonStylesheet();
  const reducedMotion = usePrefersReducedMotion();
  const borderRadius =
    typeof rounded === "number" ? `${rounded}px` : RADIUS_MAP[rounded];

  return (
    <div
      aria-hidden="true"
      data-testid={testId}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      className={`sylf-skeleton-block ${reducedMotion ? "" : "sylf-skeleton-shimmer"} ${className}`.trim()}
      style={{
        width,
        height,
        borderRadius,
        ...style,
      }}
    />
  );
}

export interface SlowLoadHintProps {
  visible: boolean;
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function SlowLoadHint({
  visible,
  message = "Taking a little longer than usual…",
  onRetry,
  retryLabel = "Retry",
  className = "",
}: SlowLoadHintProps) {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="slow-load-hint"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs ${className}`.trim()}
      style={{
        backgroundColor: "var(--surface-1)",
        border: "1px solid var(--border-subtle)",
        color: "var(--text-muted)",
      }}
    >
      <span>{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{
            backgroundColor: "var(--accent-primary-dim)",
            border: "1px solid var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export interface StaleRefreshPillProps {
  isRefreshing: boolean;
  label?: string;
  className?: string;
}

export function StaleRefreshPill({
  isRefreshing,
  label = "Updating",
  className = "",
}: StaleRefreshPillProps) {
  useSkeletonStylesheet();
  const reducedMotion = usePrefersReducedMotion();

  if (!isRefreshing) return null;

  return (
    <span
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid="stale-refresh-pill"
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${className}`.trim()}
      style={{
        backgroundColor: "var(--surface-2)",
        border: "1px solid var(--border-subtle)",
        color: "var(--text-muted)",
      }}
    >
      <span
        aria-hidden="true"
        className={`w-1.5 h-1.5 rounded-full ${reducedMotion ? "" : "sylf-stale-dot"}`.trim()}
        style={{ backgroundColor: "var(--accent-primary)" }}
      />
      <span>{label}</span>
    </span>
  );
}

export interface DashboardSkeletonProps {
  slow?: boolean;
  onRetry?: () => void;
  label?: string;
  className?: string;
}

export function DashboardSkeleton({
  slow = false,
  onRetry,
  label = "Loading Dashboard...",
  className = "",
}: DashboardSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid="dashboard-skeleton"
      className={`flex flex-col gap-6 w-full ${className}`.trim()}
    >
      <span className="sr-only">{label}</span>
      {/* Title + Character Overview Card */}
      <div className="flex flex-col gap-6">
        <SkeletonBlock width={180} height={38} rounded="md" />
        <div
          className="grid grid-cols-1 md:grid-cols-[256px_minmax(0,1fr)] items-center gap-6 p-5 rounded-[var(--aloft-radius-xl)]"
          style={{
            backgroundColor: "var(--surface-1)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div className="flex flex-col gap-2">
            <SkeletonBlock width="60%" height={14} rounded="sm" />
            <SkeletonBlock width="100%" height={196} rounded="lg" />
          </div>
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3">
              <SkeletonBlock width="100%" height={22} rounded="full" />
              <SkeletonBlock width="100%" height={22} rounded="full" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <SkeletonBlock width="100%" height={92} rounded="lg" />
              <SkeletonBlock width="100%" height={92} rounded="lg" />
              <SkeletonBlock width="100%" height={92} rounded="lg" />
            </div>
          </div>
        </div>
      </div>

      {/* Primary Two-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="flex flex-col gap-5">
          <div
            className="p-5 rounded-[var(--aloft-radius-lg)] flex flex-col gap-4 min-h-[300px]"
            style={{
              backgroundColor: "var(--surface-1)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <SkeletonBlock width={160} height={22} rounded="sm" />
              <SkeletonBlock width={84} height={20} rounded="full" />
            </div>
            <SkeletonBlock width="100%" height={74} rounded="lg" />
            <SkeletonBlock width="100%" height={56} rounded="md" />
            <SkeletonBlock width="100%" height={56} rounded="md" />
          </div>
          <div
            className="p-5 rounded-[var(--aloft-radius-lg)] flex flex-col gap-3"
            style={{
              backgroundColor: "var(--surface-1)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <SkeletonBlock width={180} height={18} rounded="sm" />
            <SkeletonBlock width="100%" height={14} rounded="full" />
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <div
            className="p-5 rounded-[var(--aloft-radius-lg)] flex flex-col gap-3 min-h-[260px]"
            style={{
              backgroundColor: "var(--surface-1)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <SkeletonBlock width={140} height={22} rounded="sm" />
            <SkeletonBlock width="100%" height={52} rounded="md" />
            <SkeletonBlock width="100%" height={52} rounded="md" />
            <SkeletonBlock width="100%" height={52} rounded="md" />
          </div>
          <div
            className="p-5 rounded-[var(--aloft-radius-lg)] flex flex-col gap-3 min-h-[148px]"
            style={{
              backgroundColor: "var(--surface-1)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <SkeletonBlock width={150} height={22} rounded="sm" />
            <SkeletonBlock width="100%" height={68} rounded="md" />
          </div>
        </div>
      </div>

      <SlowLoadHint visible={slow} onRetry={onRetry} />
    </div>
  );
}

export interface ListSkeletonProps {
  rows?: number;
  showHeader?: boolean;
  showAvatar?: boolean;
  rowHeight?: number;
  minHeight?: number | string;
  className?: string;
  slow?: boolean;
  onRetry?: () => void;
  label?: string;
}

export function ListSkeleton({
  rows = 4,
  showHeader = false,
  showAvatar = false,
  rowHeight = 68,
  minHeight,
  className = "",
  slow = false,
  onRetry,
  label = "Loading items...",
}: ListSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid="list-skeleton"
      className={`flex flex-col gap-3 w-full ${className}`.trim()}
      style={minHeight !== undefined ? { minHeight } : undefined}
    >
      <span className="sr-only">{label}</span>
      {showHeader && (
        <div className="flex items-center justify-between gap-4 pb-1">
          <SkeletonBlock width={180} height={24} rounded="sm" />
          <SkeletonBlock width={96} height={28} rounded="md" />
        </div>
      )}
      {Array.from({ length: rows }, (_, idx) => (
        <div
          key={idx}
          className="flex items-center gap-3.5 px-4 py-3 rounded-xl"
          style={{
            minHeight: rowHeight,
            backgroundColor: "var(--surface-1)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          {showAvatar && <SkeletonBlock width={40} height={40} rounded="md" />}
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <SkeletonBlock
              width={idx % 2 === 0 ? "55%" : "42%"}
              height={14}
              rounded="sm"
            />
            <SkeletonBlock
              width={idx % 2 === 0 ? "32%" : "48%"}
              height={11}
              rounded="sm"
            />
          </div>
          <SkeletonBlock width={64} height={24} rounded="md" />
        </div>
      ))}
      <SlowLoadHint visible={slow} onRetry={onRetry} />
    </div>
  );
}

export interface CardGridSkeletonProps {
  cards?: number;
  columnsClassName?: string;
  cardHeight?: number;
  showPreview?: boolean;
  minHeight?: number | string;
  className?: string;
  slow?: boolean;
  onRetry?: () => void;
  label?: string;
}

export function CardGridSkeleton({
  cards = 6,
  columnsClassName = "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4",
  cardHeight = 220,
  showPreview = false,
  minHeight,
  className = "",
  slow = false,
  onRetry,
  label = "Loading content...",
}: CardGridSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid="card-grid-skeleton"
      className={`flex flex-col gap-4 w-full ${className}`.trim()}
      style={minHeight !== undefined ? { minHeight } : undefined}
    >
      <span className="sr-only">{label}</span>
      <div className={columnsClassName}>
        {Array.from({ length: cards }, (_, idx) => (
          <div
            key={idx}
            className="flex flex-col justify-between gap-3 p-4 rounded-xl"
            style={{
              minHeight: cardHeight,
              backgroundColor: "var(--surface-1)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div className="flex flex-col gap-3">
              {showPreview && (
                <SkeletonBlock width="100%" height={112} rounded="md" />
              )}
              <div className="flex items-center justify-between gap-2">
                <SkeletonBlock width={68} height={18} rounded="sm" />
                <SkeletonBlock width={46} height={18} rounded="sm" />
              </div>
              <SkeletonBlock
                width={idx % 2 === 0 ? "72%" : "60%"}
                height={18}
                rounded="sm"
              />
              <SkeletonBlock width="90%" height={12} rounded="sm" />
            </div>
            <div className="flex items-center justify-between gap-2 pt-2">
              <SkeletonBlock width={64} height={16} rounded="sm" />
              <SkeletonBlock width={82} height={30} rounded="md" />
            </div>
          </div>
        ))}
      </div>
      <SlowLoadHint visible={slow} onRetry={onRetry} />
    </div>
  );
}
