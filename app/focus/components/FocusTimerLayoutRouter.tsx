// ============================================================================
// Focus Timer Layout Router (Phase 3A)
// ============================================================================
// Renders the one timer framing (Classic). Stored layout keys from older
// versions ("anime", "landscape", "fantasy", ...) all normalise to it.
// ============================================================================
"use client";

import React, { memo, useCallback, useEffect, useState } from "react";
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
  const appliedScale = isPreview ? DEFAULT_SCALE : timerScale;

  return (
    <>
      <FocusSessionBar
        {...props}
        timerScale={isPreview ? undefined : timerScale}
        onTimerScaleChange={isPreview ? undefined : handleTimerScaleChange}
      />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={normalizedKey}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: "easeInOut" }}
          className="w-full flex-1 flex flex-col justify-between items-center z-10 min-h-0"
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
    </>
  );
});
