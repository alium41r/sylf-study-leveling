"use client";

import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import { SlowLoadHint } from "@/app/components/ui/DeferredLoading";

/**
 * Deferred route-transition skeleton used by loading.tsx boundaries.
 * Shows nothing for the first 150ms so fast transitions never flash, then
 * presents a layout-matched calm shimmering skeleton using semantic appearance tokens.
 */
export default function RouteLoading({
  label = "Loading...",
}: {
  label?: string;
}) {
  const { showSkeleton, slow } = useDeferredLoading(true);

  if (!showSkeleton) {
    return (
      <div
        className="min-h-[50vh] w-full"
        aria-busy="true"
        data-testid="route-loading-idle"
      />
    );
  }

  return (
    <div
      className="w-full max-w-[1240px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 min-h-[50vh] flex flex-col gap-4 sm:gap-6"
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid="route-loading-skeleton"
    >
      <span className="sr-only">{label}</span>

      {/* Page header shimmer */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-2 min-w-0">
          <div className="sylf-shimmer h-7 sm:h-8 w-44 sm:w-56 rounded-xl" />
          <div className="sylf-shimmer h-3.5 w-32 sm:w-44 rounded-md opacity-80" />
        </div>
        <div className="sylf-shimmer h-9 w-24 sm:w-28 rounded-full shrink-0" />
      </div>

      {/* Primary summary card shimmer */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4 sm:p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="sylf-shimmer h-4 w-32 rounded-md" />
          <div className="sylf-shimmer h-4 w-16 rounded-md" />
        </div>
        <div className="sylf-shimmer h-2.5 w-full rounded-full" />
      </div>

      {/* Responsive card grid shimmer */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-1)] p-4 sm:p-5 flex flex-col gap-3"
          >
            <div className="flex items-center gap-3">
              <div className="sylf-shimmer w-10 h-10 rounded-xl shrink-0" />
              <div className="flex-1 min-w-0 flex flex-col gap-2">
                <div className="sylf-shimmer h-4 w-3/4 rounded-md" />
                <div className="sylf-shimmer h-3 w-1/2 rounded-md" />
              </div>
            </div>
            <div className="sylf-shimmer h-16 sm:h-20 w-full rounded-xl" />
          </div>
        ))}
      </div>

      <SlowLoadHint visible={slow} />
    </div>
  );
}
