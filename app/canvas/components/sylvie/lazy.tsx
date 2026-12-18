"use client";
// Sylvie's canvas presence, loaded only when she is on the canvas. These are the components the screen imports; each is a thin shell that
// renders nothing (and fetches nothing) until there is a Sylvie window on the canvas, then lazy-loads the real implementation.
import { lazy, memo, Suspense, useState, type ComponentProps, type ReactNode } from "react";
import type { Rect } from "@/lib/workspace/canvas";
import type { WorkspaceWindow } from "@/lib/workspace/windows";
import { SylvieContext, useSylvieCanvas, type SylvieCanvasSession } from "./context";

const SessionHost = lazy(() => import("./SylvieCanvasProvider"));
const Layer = lazy(() => import("./SylvieLayer").then((m) => ({ default: m.SylvieLayer })));
const Ask = lazy(() => import("./AskBar").then((m) => ({ default: m.AskBar })));
const Pill = lazy(() => import("./StatusPill").then((m) => ({ default: m.StatusPill })));
const Strip = lazy(() => import("./SeeStrip").then((m) => ({ default: m.SeeStrip })));

/**
 * Provides Sylvie's canvas session to the layer, pill and ask bar. With no window on the canvas the context is null and nothing is
 * loaded. The session itself is held by a lazy host that renders nothing, so `children` (the whole canvas) never remounts on arrival.
 */
export function SylvieCanvasProvider({ window, obstacles, children }: { window: WorkspaceWindow | null; obstacles: readonly Rect[]; children: ReactNode }) {
  const [session, setSession] = useState<SylvieCanvasSession | null>(null);
  return (
    <SylvieContext.Provider value={window ? session : null}>
      {children}
      {window ? (
        <Suspense fallback={null}>
          <SessionHost window={window} obstacles={obstacles} publish={setSession} />
        </Suspense>
      ) : null}
    </SylvieContext.Provider>
  );
}

export const SylvieLayer = memo(function SylvieLayer(props: ComponentProps<typeof Layer>) {
  if (!useSylvieCanvas()) return null;
  return <Suspense fallback={null}><Layer {...props} /></Suspense>;
});

export function AskBar(props: ComponentProps<typeof Ask>) {
  if (!useSylvieCanvas()) return null;
  return <Suspense fallback={null}><Ask {...props} /></Suspense>;
}

export function StatusPill(props: ComponentProps<typeof Pill>) {
  if (!useSylvieCanvas()) return null;
  return <Suspense fallback={null}><Pill {...props} /></Suspense>;
}

export function SeeStrip() {
  if (!useSylvieCanvas()) return null;
  return <Suspense fallback={null}><Strip /></Suspense>;
}
