"use client";

import { lazy, Suspense } from "react";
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

export default function CalculatorTool(_props: ToolProps) {
  return (
    <div className={s.fill} data-owns-wheel="scroll" role="group" aria-label="Calculator">
      <div className={s.calc}>
        <Suspense fallback={<KeypadShimmer />}>
          <FocusCalculator />
        </Suspense>
      </div>
    </div>
  );
}
