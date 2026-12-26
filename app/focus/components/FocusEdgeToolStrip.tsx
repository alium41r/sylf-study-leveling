"use client";

import React, { useRef } from "react";
import { Layers, X } from "lucide-react";
import { TOOL_CONFIG, type DockEdge, type ToolType } from "./FocusToolsContext";

export interface FocusEdgeToolStripProps {
  dockedOrder: Record<DockEdge, NonNullable<ToolType>[]>;
  activeSnapEdge: DockEdge | null;
  hidden?: boolean;
  onClickTool: (toolId: NonNullable<ToolType>) => void;
  onCloseTool: (toolId: NonNullable<ToolType>) => void;
  onUndockAll: (edge: DockEdge) => void;
  onStartPullOut: (
    toolId: NonNullable<ToolType>,
    edge: DockEdge,
    startEvent: React.PointerEvent<HTMLElement>
  ) => void;
}

const EDGES: readonly DockEdge[] = ["left", "right", "bottom"];

const DROP_LABELS: Record<DockEdge, string> = {
  left: "Drop to dock · Left",
  right: "Drop to dock · Right",
  bottom: "Drop to dock · Bottom",
};

function getDropZoneClasses(edge: DockEdge): string {
  switch (edge) {
    case "left":
      return "left-0 top-1/2 -translate-y-1/2 h-48 w-12 rounded-r-2xl border-y border-r flex-col";
    case "right":
      return "right-0 top-1/2 -translate-y-1/2 h-48 w-12 rounded-l-2xl border-y border-l flex-col";
    case "bottom":
      return "bottom-[calc(var(--mobile-bottom-nav-height,0px)+env(safe-area-inset-bottom,0px))] md:bottom-0 left-1/2 -translate-x-1/2 w-56 h-11 rounded-t-2xl border-x border-t flex-row";
  }
}

function getStripContainerClasses(edge: DockEdge): string {
  switch (edge) {
    case "left":
      return "left-0 top-1/2 -translate-y-1/2 flex-col rounded-r-2xl border-y border-r py-2 px-1.5";
    case "right":
      return "right-0 top-1/2 -translate-y-1/2 flex-col rounded-l-2xl border-y border-l py-2 px-1.5";
    case "bottom":
      return "bottom-[calc(var(--mobile-bottom-nav-height,0px)+env(safe-area-inset-bottom,0px))] md:bottom-0 left-1/2 -translate-x-1/2 flex-row rounded-t-2xl border-x border-t px-2.5 py-1.5";
  }
}

function getTooltipPositionClasses(edge: DockEdge): string {
  switch (edge) {
    case "left":
      return "left-full top-1/2 -translate-y-1/2 ml-2.5";
    case "right":
      return "right-full top-1/2 -translate-y-1/2 mr-2.5";
    case "bottom":
      return "bottom-full left-1/2 -translate-x-1/2 mb-2.5";
  }
}

export default function FocusEdgeToolStrip({
  dockedOrder,
  activeSnapEdge,
  hidden = false,
  onClickTool,
  onCloseTool,
  onUndockAll,
  onStartPullOut,
}: FocusEdgeToolStripProps) {
  const lastPointerDownAtRef = useRef<number>(0);

  return (
    <>
      {EDGES.map((edge) => {
        const tools = dockedOrder[edge] ?? [];
        const isSnapTarget = activeSnapEdge === edge;
        const isHorizontal = edge === "bottom";

        return (
          <React.Fragment key={edge}>
            {/* Drop-zone preview rail shown while dragging a window near this edge */}
            {isSnapTarget && (
              <div
                data-testid={`edge-drop-zone-${edge}`}
                aria-hidden="true"
                className={`fixed z-[54] pointer-events-none flex items-center justify-center border-accent-primary/70 bg-accent-primary/15 backdrop-blur-xl text-accent-text-light shadow-[0_0_24px_rgba(0,0,0,0.35)] transition-all ${getDropZoneClasses(
                  edge
                )}`}
              >
                <span
                  className={`text-[10px] font-bold uppercase tracking-widest whitespace-nowrap ${
                    isHorizontal ? "" : "[writing-mode:vertical-rl] rotate-180"
                  }`}
                >
                  {DROP_LABELS[edge]}
                </span>
              </div>
            )}

            {/* Docked pull-strip */}
            {!hidden && tools.length > 0 && (
              <div
                data-testid={`edge-dock-strip-${edge}`}
                data-dock-edge={edge}
                data-timer-obstacle={`edge-dock-strip-${edge}`}
                role="region"
                aria-label={`Docked tools on ${edge} edge`}
                className={`fixed z-[55] pointer-events-auto flex items-center gap-1.5 bg-bg-abyss/92 backdrop-blur-2xl border-border-subtle shadow-[0_8px_32px_rgba(0,0,0,0.38)] select-none ${getStripContainerClasses(
                  edge
                )}`}
              >
                {/* Subtle inward pull-handle pill */}
                <span
                  aria-hidden="true"
                  className={`shrink-0 rounded-full bg-text-muted/40 ${
                    isHorizontal ? "h-1 w-6 mr-0.5" : "w-1 h-6 mb-0.5"
                  }`}
                />

                <div
                  className={`flex items-center gap-1.5 ${
                    isHorizontal ? "flex-row" : "flex-col"
                  }`}
                >
                  {tools.map((toolId) => {
                    const cfg = TOOL_CONFIG[toolId];
                    const Icon = cfg.icon;
                    return (
                      <div key={toolId} className="relative group/tab flex items-center justify-center">
                        <button
                          type="button"
                          data-testid={`edge-dock-tab-${toolId}`}
                          data-dock-edge={edge}
                          aria-label={`Pull out ${cfg.title} from ${edge} edge`}
                          title={`${cfg.title} — Drag or click to pull out`}
                          style={{ touchAction: "none" }}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            lastPointerDownAtRef.current = Date.now();
                            onStartPullOut(toolId, edge, e);
                          }}
                          onClick={(e) => {
                            if (e.detail > 0 && Date.now() - lastPointerDownAtRef.current < 400) {
                              return;
                            }
                            onClickTool(toolId);
                          }}
                          className={`group flex items-center justify-center p-2 rounded-xl border border-transparent hover:border-accent-primary/50 hover:bg-bg-panel/90 text-text-primary transition-all cursor-grab active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary ${cfg.color}`}
                        >
                          <Icon className="w-4 h-4 transition-transform duration-150 group-hover:scale-110" />
                        </button>

                        {/* Hover-revealed close button */}
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onCloseTool(toolId);
                          }}
                          aria-label={`Close docked ${cfg.title}`}
                          title={`Close ${cfg.title}`}
                          className="opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100 transition-opacity absolute -top-1 -right-1 w-4 h-4 rounded-full bg-bg-abyss border border-border-subtle text-text-muted hover:text-red-400 hover:border-red-400/50 flex items-center justify-center cursor-pointer shadow-sm"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>

                        {/* Inward hover tooltip pill */}
                        <div
                          aria-hidden="true"
                          className={`pointer-events-none opacity-0 group-hover/tab:opacity-100 transition-opacity duration-150 absolute z-10 px-2.5 py-1 rounded-lg border border-border-subtle bg-bg-abyss/95 backdrop-blur-xl shadow-lg whitespace-nowrap flex items-center gap-1.5 ${getTooltipPositionClasses(
                            edge
                          )}`}
                        >
                          <span className="text-[10px] font-bold tracking-wider uppercase text-text-primary">
                            {cfg.title}
                          </span>
                          <span className="text-[10px] text-text-muted">· Drag or click</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Pull-all button when 2+ tools share an edge */}
                {tools.length >= 2 && (
                  <button
                    type="button"
                    data-testid={`edge-pull-all-${edge}`}
                    aria-label={`Pull all ${edge} tools out`}
                    title={`Pull all ${tools.length} tools out`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onUndockAll(edge)}
                    className={`flex items-center justify-center gap-1 rounded-xl border border-border-subtle bg-bg-panel/80 hover:border-accent-primary/60 hover:text-accent-text-light text-text-muted transition-colors cursor-pointer ${
                      isHorizontal ? "px-2 py-1.5 ml-0.5" : "px-1.5 py-1.5 mt-0.5"
                    }`}
                  >
                    <Layers className="w-3 h-3" />
                    <span className="text-[10px] font-mono font-bold leading-none">
                      {tools.length}
                    </span>
                  </button>
                )}
              </div>
            )}
          </React.Fragment>
        );
      })}
    </>
  );
}
