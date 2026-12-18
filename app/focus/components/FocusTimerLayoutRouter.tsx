// ============================================================================
// Focus Timer Layout Router (Phase 3A)
// ============================================================================
// Renders the one timer framing (Classic). Stored layout keys from older
// versions ("anime", "landscape", "fantasy", ...) all normalise to it.
// ============================================================================
"use client";

import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { FocusTimerLayoutProps } from "./FocusTimerLayoutProps";
import { ClassicTimerLayout } from "./layouts/ClassicTimerLayout";
import { normalizeLayoutKey } from "@/lib/focus-background-types";
import { FocusSessionBar } from "./FocusSessionBar";
import {
  DEFAULT_SCALE,
  TIMER_SCALE_STEPS,
  clampScale,
  loadTimerScale,
  saveTimerScale,
} from "@/lib/focus-tool-window-preference";
import { fitTimerScale } from "@/lib/focus-timer-fit";

export const FocusTimerLayoutRouter = memo(function FocusTimerLayoutRouter(
  props: FocusTimerLayoutProps
) {
  const normalizedKey = normalizeLayoutKey(props.layoutKey);
  const isPreview = Boolean(props.isPreview);

  // Timer card size, chosen from the session bar and kept in localStorage.
  // Previews (settings screens) always render at 100%.
  const [timerScale, setTimerScale] = useState(DEFAULT_SCALE);
  useEffect(() => {
    if (!isPreview) setTimerScale(loadTimerScale());
  }, [isPreview]);
  const handleTimerScaleChange = useCallback((value: number) => {
    const next = clampScale(value, TIMER_SCALE_STEPS);
    setTimerScale(next);
    saveTimerScale(next);
  }, []);
  const requestedScale = isPreview ? DEFAULT_SCALE : timerScale;

  // CSS zoom multiplies layout size, so cap it to what fits the visible area.
  // The wrapper is unzoomed; the dock's natural height is its measured height
  // with the zoom divided back out.
  const stageRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState<number | null>(null);
  const appliedScale = fitScale ?? requestedScale;
  const appliedRef = useRef(appliedScale);
  appliedRef.current = appliedScale;
  const placementSize = props.placement?.size ?? 1;
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage || isPreview) return;
    const measure = () => {
      const dock = stage.querySelector<HTMLElement>("[data-simple-dock]");
      if (!dock) return;
      const zoom = appliedRef.current * placementSize;
      const natural = dock.getBoundingClientRect().height / (zoom || 1);
      // Layout padding and the dock's outer margins around the card.
      const available = stage.clientHeight - 40;
      const next = fitTimerScale({
        requestedScale,
        placementScale: placementSize,
        availableHeight: available,
        naturalHeight: natural,
      });
      setFitScale((prev) => (prev !== null && Math.abs(prev - next) < 0.01 ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    const dock = stage.querySelector("[data-simple-dock]");
    if (dock) observer.observe(dock);
    return () => observer.disconnect();
  }, [isPreview, requestedScale, placementSize]);

  return (
    <>
      <FocusSessionBar
        {...props}
        timerScale={isPreview ? undefined : timerScale}
        onTimerScaleChange={isPreview ? undefined : handleTimerScaleChange}
      />
      <div ref={stageRef} className="w-full flex-1 flex flex-col min-h-0 min-w-0">
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={normalizedKey}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: "easeInOut" }}
          className="w-full flex-1 flex flex-col justify-between items-center z-10 min-h-0 min-w-0"
          data-testid="focus-timer-layout"
          data-focus-timer-shell=""
          data-timer-scale={appliedScale}
          // CSS zoom scales the whole card (digits, labels, buttons) while the
          // wrapper's own width/flex size stays fitted to the workspace.
          style={appliedScale !== DEFAULT_SCALE ? { zoom: appliedScale } : undefined}
        >
          <ClassicTimerLayout {...props} />
        </motion.div>
      </AnimatePresence>
      </div>
    </>
  );
});
