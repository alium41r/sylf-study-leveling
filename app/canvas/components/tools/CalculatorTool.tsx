"use client";

import { lazy, Suspense, useCallback, useEffect, useRef } from "react";
import type { ToolProps } from "./contract";
import s from "./ToolFill.module.css";

// The Focus calculator is self-contained (no props, no providers), so a canvas window simply hosts it.
const FocusCalculator = lazy(() => import("@/app/focus/components/tools/CalculatorTool"));

function KeypadShimmer() {
  return (
    <div className={s.pad} aria-hidden="true">
      <div className={s.readout} />
      <div className={s.keys}>
        {Array.from({ length: 30 }, (_, i) => <div key={i} className={s.key} />)}
      </div>
    </div>
  );
}

export default function CalculatorTool({ lifecycle }: ToolProps) {
  // The Focus calculator listens to the whole page. On the canvas, other windows and the canvas shortcuts (Alt+4, Shift+1) share
  // that page, so only the active calculator window takes keys, and never with a modifier held.
  const active = useRef(lifecycle === "active");
  useEffect(() => {
    active.current = lifecycle === "active";
  }, [lifecycle]);
  const acceptKey = useCallback((event: KeyboardEvent) => active.current && !event.altKey && !event.ctrlKey && !event.metaKey, []);
  return (
    <div className={s.fill} data-owns-wheel="scroll" role="group" aria-label="Calculator">
      <div className={s.calc}>
        <Suspense fallback={<KeypadShimmer />}>
          <FocusCalculator acceptKey={acceptKey} />
        </Suspense>
      </div>
    </div>
  );
}
