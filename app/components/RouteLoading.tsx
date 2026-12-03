"use client";

import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import {
  CardGridSkeleton,
  SkeletonBlock,
  SlowLoadHint,
} from "@/app/components/ui/DeferredLoading";

/**
 * Deferred route-transition skeleton used by loading.tsx boundaries.
 * Shows nothing for the first 150ms so fast transitions never flash, then
 * presents a layout-matched calm skeleton using semantic appearance tokens.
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
      className="w-full max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8 py-8 min-h-[50vh] flex flex-col gap-6"
      role="status"
      aria-live="polite"
      aria-label={label}
      data-testid="route-loading-skeleton"
    >
      <span className="sr-only">{label}</span>
      <div className="flex items-center justify-between gap-4">
        <SkeletonBlock width={200} height={34} rounded="md" />
        <SkeletonBlock width={110} height={32} rounded="lg" />
      </div>
      <CardGridSkeleton cards={3} cardHeight={200} />
      <SlowLoadHint visible={slow} />
    </div>
  );
}
