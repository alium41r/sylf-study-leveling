"use client";

// Runs one tool inside its window. Native: workspace/ToolHost.tsx. Tools are lazy chunks, mounted staggered by most-recent rank,
// kept hidden while backgrounded, unmounted when suspended, and each sits in an error boundary so one tool cannot take down the canvas.
import { Component, Suspense, lazy, memo, useCallback, useEffect, useMemo, useState, type ComponentType, type LazyExoticComponent, type ReactNode } from "react";
import type { ToolLifecycle } from "@/lib/workspace/lifecycle";
import { TOOLS, type ToolId } from "@/lib/workspace/tools";
import type { ToolState, WorkspaceWindow } from "@/lib/workspace/windows";
import { Icon, Text, TOOL_ICONS } from "@/app/canvas/components/ui";
import type { ToolProps } from "@/app/canvas/components/tools/contract";
import styles from "./ToolHost.module.css";

const REGISTRY: Record<ToolId, LazyExoticComponent<ComponentType<ToolProps>>> = {
  notes: lazy(() => import("@/app/canvas/components/tools/NotesTool")),
  pdfs: lazy(() => import("@/app/canvas/components/tools/PdfsTool")),
  whiteboard: lazy(() => import("@/app/canvas/components/tools/WhiteboardTool")),
  sylvie: lazy(() => import("@/app/canvas/components/tools/SylvieTool")),
  timer: lazy(() => import("@/app/canvas/components/tools/TimerTool")),
  calculator: lazy(() => import("@/app/canvas/components/tools/CalculatorTool")),
  audio: lazy(() => import("@/app/canvas/components/tools/AudioTool")),
  resources: lazy(() => import("@/app/canvas/components/tools/ResourcesTool")),
};

/** Staggered mount: entering a busy workspace shows every frame at once and fills them in recency order. */
export const FILL_STEP_MS = 48;

export function ToolLoading() {
  return (
    <div className={styles.loading} aria-busy="true" aria-label="Loading tool">
      <div className={styles.bar} /><div className={styles.bar} /><div className={styles.bar} /><div className={styles.bar} />
    </div>
  );
}

/** What a window shows when its tool is not running: the tool's icon and name. In overview it is one big press target. */
export function ToolResting({ tool, title, overview, onPress }: { tool: ToolId; title: string; overview?: boolean; onPress?: () => void }) {
  const icon = TOOL_ICONS[tool];
  if (overview) {
    return (
      <button type="button" className={`${styles.resting} ${styles.overview}`} aria-label={`Go to ${title}`} onClick={onPress}>
        <Icon name={icon} size={96} />
        <span className={styles.overviewTitle}>{title}</span>
      </button>
    );
  }
  return (
    <div className={styles.resting} data-testid="tool-resting">
      <Icon name={icon} size={28} />
      <Text variant="small" tone="soft" className={styles.restingTitle}>{title}</Text>
    </div>
  );
}

interface BoundaryProps { onRetry: () => void; children: ReactNode }
class ToolBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { if (process.env.NODE_ENV !== "production") console.error("[canvas] tool crashed", error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={styles.error} role="alert">
        <Text variant="small" tone="soft">This tool hit a problem</Text>
        <button type="button" className={styles.retry} onClick={() => { this.setState({ failed: false }); this.props.onRetry(); }}>Retry</button>
      </div>
    );
  }
}

export interface ToolHostProps {
  window: WorkspaceWindow;
  title: string;
  lifecycle: ToolLifecycle;
  fillOrder: number;
  patchTool: (id: string, state: ToolState) => void;
  /** Space the tool must leave clear at the bottom of its body (the tucked tool handle sits there). */
  bottomInset?: number;
}

export const ToolHost = memo(function ToolHost({ window: win, title, lifecycle, fillOrder, patchTool, bottomInset = 0 }: ToolHostProps) {
  const [ready, setReady] = useState(fillOrder <= 0);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setReady(true), fillOrder * FILL_STEP_MS);
    return () => clearTimeout(timer);
  }, [ready, fillOrder]);

  const id = win.id;
  const patch = useCallback((state: ToolState) => patchTool(id, state), [id, patchTool]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const Tool = REGISTRY[win.tool];
  const mounted = ready && lifecycle !== "suspended";
  const hidden = lifecycle === "background";
  const content = useMemo(() => (mounted ? (
    <ToolBoundary key={attempt} onRetry={retry}>
      <Suspense fallback={<ToolLoading />}>
        <div className={styles.tool}><Tool window={win} lifecycle={lifecycle} patch={patch} /></div>
      </Suspense>
    </ToolBoundary>
  ) : null), [mounted, attempt, retry, Tool, win, lifecycle, patch]);

  if (!mounted) return <div className={styles.host}><ToolResting tool={win.tool} title={title || TOOLS[win.tool].label} /></div>;
  return (
    <div className={`${styles.host} ${hidden ? styles.hostHidden : ""}`} style={bottomInset ? { paddingBottom: bottomInset } : undefined} aria-hidden={hidden || undefined} inert={hidden || undefined}>
      {content}
    </div>
  );
});
