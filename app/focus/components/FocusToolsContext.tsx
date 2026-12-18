"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import type { PdfSource } from "@/app/components/pdf-reader/pdf-engine";
import type { WorksheetIndexChapter } from "@/lib/resources/worksheets/views";
import type { DockEdge } from "@/lib/focus-tool-window-preference";
import { SylvieIcon } from "@/app/components/icons";
import { Calculator, Headphones, FileText, BookOpen, LibraryBig } from "lucide-react";

export type { DockEdge } from "@/lib/focus-tool-window-preference";

export type ToolType = "calculator" | "ai" | "audio" | "notes" | "formulas" | "resources" | null;

export const TOOL_CONFIG: Record<
  NonNullable<ToolType>,
  { title: string; icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  calculator: { title: "SYSTEM CALCULATOR", icon: Calculator, color: "text-blue-400" },
  ai: { title: "SYLVIE", icon: SylvieIcon, color: "text-purple-400" },
  audio: { title: "ACOUSTICS MIXER", icon: Headphones, color: "text-emerald-400" },
  notes: { title: "FOCUS SCRATCHPAD", icon: FileText, color: "text-amber-400" },
  formulas: { title: "FORMULAS & REFERENCE", icon: BookOpen, color: "text-cyan-400" },
  resources: { title: "RESOURCES", icon: LibraryBig, color: "text-violet-400" },
};
export type WindowMode = "normal" | "minimized";
export type DockAnchor = "bottom-right" | "bottom-center" | "bottom-left" | "right" | "left" | "top-right" | "top-left";

export interface DockPosition {
  x: number;
  y: number;
}

/** The paper or worksheet open in the Resources tool, so Sylvie's window can show her the question a student asks about. */
export interface FocusOpenDocument {
  kind: "paper" | "worksheet";
  id: string;
  title: string;
  /** The reader's open pdf.js document (shared with the reader by its key), asked for pictures of regions. */
  source: PdfSource;
  pageCount: number;
  /** A worksheet's index: the page each question starts on. */
  index?: WorksheetIndexChapter[];
}

export const getMaxOpenTools = (): number => {
  if (typeof window !== "undefined" && window.innerWidth >= 1440) {
    return 3;
  }
  return 2;
};

interface FocusToolsContextType {
  activeTool: ToolType;
  openTools: NonNullable<ToolType>[];
  isMultiToolMode: boolean;
  isDockExpanded: boolean;
  isToolbarHidden: boolean;
  windowMode: WindowMode;
  dockAnchor: DockAnchor;
  dockPosition: DockPosition | null;
  subjectName?: string;
  questTitle?: string;
  minimizedTools: Record<string, boolean>;
  maximizedTools: Record<string, boolean>;
  dockedTools: Partial<Record<NonNullable<ToolType>, DockEdge>>;
  dockedOrder: Record<DockEdge, NonNullable<ToolType>[]>;
  /** Published by the Resources tool while a reader is open, cleared when it closes. */
  openDocument: FocusOpenDocument | null;
  /** The page in view in that reader, from 1. */
  openDocumentPage: number;
  setOpenDocument: (document: FocusOpenDocument | null) => void;
  setOpenDocumentPage: (page: number) => void;
  /** Invisible Sylvie: her chat drawn straight on the Focus background instead of in a window. Kept on this device. */
  sylvieInvisible: boolean;
  setSylvieInvisible: (invisible: boolean) => void;
  /** The conversation Sylvie has open, shared by her window and invisible mode so switching keeps it. */
  sylvieSessionId: number | null;
  setSylvieSessionId: (id: number | null) => void;
  openTool: (tool: ToolType) => void;
  closeTool: (tool?: ToolType) => void;
  toggleTool: (tool: ToolType) => void;
  focusTool: (tool: NonNullable<ToolType>) => void;
  minimizeTool: (tool: NonNullable<ToolType>) => void;
  restoreTool: (tool: NonNullable<ToolType>) => void;
  toggleToolMinimized: (tool: NonNullable<ToolType>) => void;
  toggleMaximizeTool: (tool: NonNullable<ToolType>) => void;
  dockToolToEdge: (tool: NonNullable<ToolType>, edge: DockEdge) => void;
  undockTool: (tool: NonNullable<ToolType>, opts?: { swapActiveIfSingle?: boolean }) => void;
  undockAllFromEdge: (edge: DockEdge) => void;
  toggleMultiToolMode: () => void;
  setIsMultiToolMode: (enabled: boolean) => void;
  toggleDock: () => void;
  setIsDockExpanded: (expanded: boolean) => void;
  setIsToolbarHidden: (hidden: boolean) => void;
  toggleToolbarHidden: () => void;
  setWindowMode: (mode: WindowMode) => void;
  setDockAnchor: (anchor: DockAnchor) => void;
  setDockPosition: (pos: DockPosition | null) => void;
}

const SYLVIE_INVISIBLE_KEY = "focus_sylvie_invisible";

const FocusToolsContext = createContext<FocusToolsContextType | undefined>(undefined);

interface FocusToolsProviderProps {
  children: React.ReactNode;
  subjectName?: string;
  questTitle?: string;
}

export function FocusToolsProvider({
  children,
  subjectName,
  questTitle,
}: FocusToolsProviderProps) {
  const [openTools, setOpenTools] = useState<NonNullable<ToolType>[]>([]);
  const [minimizedTools, setMinimizedTools] = useState<Record<string, boolean>>({});
  const [maximizedTools, setMaximizedTools] = useState<Record<string, boolean>>({});
  const [dockedTools, setDockedTools] = useState<Partial<Record<NonNullable<ToolType>, DockEdge>>>({});
  const [dockedOrder, setDockedOrder] = useState<Record<DockEdge, NonNullable<ToolType>[]>>({
    left: [],
    right: [],
    bottom: [],
  });
  const [activeTool, setActiveTool] = useState<ToolType>(null);
  // Client-side UI state (hydrated lazily with safe SSR fallback)
  const [isMultiToolMode, setIsMultiToolMode] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("focus_multi_tool_mode") === "true";
    } catch {
      return false;
    }
  });
  const [isDockExpanded, setIsDockExpanded] = useState<boolean>(false);
  const [isToolbarHidden, setIsToolbarHidden] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem("focus_toolbar_hidden") === "true";
    } catch {
      return false;
    }
  });
  const [windowMode, setWindowMode] = useState<WindowMode>("normal");
  const [dockAnchor, setDockAnchor] = useState<DockAnchor>(() => {
    if (typeof window === "undefined") return "bottom-right";
    try {
      return (localStorage.getItem("focus_dock_anchor") as DockAnchor) || "bottom-right";
    } catch {
      return "bottom-right";
    }
  });
  const [dockPosition, setDockPosition] = useState<DockPosition | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const savedPos = localStorage.getItem("focus_dock_pos");
      return savedPos ? JSON.parse(savedPos) : null;
    } catch {
      return null;
    }
  });
  const [openDocument, setOpenDocument] = useState<FocusOpenDocument | null>(null);
  const [openDocumentPage, setOpenDocumentPage] = useState(1);
  const [sylvieInvisible, setSylvieInvisibleState] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(SYLVIE_INVISIBLE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [sylvieSessionId, setSylvieSessionId] = useState<number | null>(null);

  const setSylvieInvisible = useCallback((invisible: boolean) => {
    setSylvieInvisibleState(invisible);
    try {
      localStorage.setItem(SYLVIE_INVISIBLE_KEY, String(invisible));
    } catch {}
    if (!invisible) return;
    // Invisible Sylvie has no window: take her off an edge strip and out of the minimised or fullscreen states.
    setDockedTools((prev) => {
      if (!prev.ai) return prev;
      const next = { ...prev };
      delete next.ai;
      return next;
    });
    setDockedOrder((prev) => ({
      left: prev.left.filter((t) => t !== "ai"),
      right: prev.right.filter((t) => t !== "ai"),
      bottom: prev.bottom.filter((t) => t !== "ai"),
    }));
    setMinimizedTools((prev) => (prev.ai ? { ...prev, ai: false } : prev));
    setMaximizedTools((prev) => (prev.ai ? { ...prev, ai: false } : prev));
    setOpenTools((prev) => (prev.includes("ai") ? prev : [...prev, "ai"]));
    setActiveTool("ai");
  }, []);

  const handleSetDockAnchor = useCallback((anchor: DockAnchor) => {
    setDockAnchor(anchor);
    try {
      localStorage.setItem("focus_dock_anchor", anchor);
    } catch {}
  }, []);

  const handleSetDockPosition = useCallback((pos: DockPosition | null) => {
    setDockPosition(pos);
    try {
      if (pos) {
        localStorage.setItem("focus_dock_pos", JSON.stringify(pos));
      } else {
        localStorage.removeItem("focus_dock_pos");
      }
    } catch {}
  }, []);

  const handleSetIsToolbarHidden = useCallback((hidden: boolean) => {
    setIsToolbarHidden(hidden);
    try {
      localStorage.setItem("focus_toolbar_hidden", String(hidden));
    } catch {}
  }, []);

  const toggleToolbarHidden = useCallback(() => {
    setIsToolbarHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("focus_toolbar_hidden", String(next));
      } catch {}
      return next;
    });
  }, []);

  const handleSetIsMultiToolMode = useCallback(
    (enabled: boolean) => {
      setIsMultiToolMode(enabled);
      try {
        localStorage.setItem("focus_multi_tool_mode", String(enabled));
      } catch {}
      setOpenTools((current) => {
        const docked = current.filter((t) => Boolean(dockedTools[t]));
        const floating = current.filter((t) => !dockedTools[t]);
        if (!enabled) {
          if (floating.length <= 1) return current;
          const keepTool =
            activeTool && floating.includes(activeTool)
              ? activeTool
              : floating[floating.length - 1];
          return keepTool ? [...docked, keepTool] : docked;
        }
        const maxAllowed = getMaxOpenTools();
        if (floating.length > maxAllowed) {
          return [...docked, ...floating.slice(-maxAllowed)];
        }
        return current;
      });
    },
    [activeTool, dockedTools]
  );

  const toggleMultiToolMode = useCallback(() => {
    const nextMulti = !isMultiToolMode;
    setIsMultiToolMode(nextMulti);
    try {
      localStorage.setItem("focus_multi_tool_mode", String(nextMulti));
    } catch {}
    setOpenTools((current) => {
      const docked = current.filter((t) => Boolean(dockedTools[t]));
      const floating = current.filter((t) => !dockedTools[t]);
      if (!nextMulti) {
        if (floating.length <= 1) return current;
        const keepTool =
          activeTool && floating.includes(activeTool)
            ? activeTool
            : floating[floating.length - 1];
        return keepTool ? [...docked, keepTool] : docked;
      }
      const maxAllowed = getMaxOpenTools();
      if (floating.length > maxAllowed) {
        return [...docked, ...floating.slice(-maxAllowed)];
      }
      return current;
    });
  }, [isMultiToolMode, activeTool, dockedTools]);

  const focusTool = useCallback((tool: NonNullable<ToolType>) => {
    setActiveTool(tool);
    setMinimizedTools((prev) => {
      if (prev[tool]) {
        const next = { ...prev };
        delete next[tool];
        return next;
      }
      return prev;
    });
  }, []);

  const minimizeTool = useCallback((tool: NonNullable<ToolType>) => {
    setMinimizedTools((prev) => ({ ...prev, [tool]: true }));
  }, []);

  const restoreTool = useCallback((tool: NonNullable<ToolType>) => {
    setMinimizedTools((prev) => {
      const next = { ...prev };
      delete next[tool];
      return next;
    });
    setActiveTool(tool);
  }, []);

  const toggleToolMinimized = useCallback((tool: NonNullable<ToolType>) => {
    setMinimizedTools((prev) => {
      const isMin = !prev[tool];
      if (!isMin) {
        setActiveTool(tool);
      }
      return { ...prev, [tool]: isMin };
    });
  }, []);

  const toggleMaximizeTool = useCallback((tool: NonNullable<ToolType>) => {
    setMaximizedTools((prev) => ({ ...prev, [tool]: !prev[tool] }));
  }, []);

  const dockToolToEdge = useCallback(
    (tool: NonNullable<ToolType>, edge: DockEdge) => {
      setOpenTools((prev) => (prev.includes(tool) ? prev : [...prev, tool]));
      setDockedTools((prev) => ({ ...prev, [tool]: edge }));
      setDockedOrder((prev) => ({
        left: prev.left.filter((t) => t !== tool).concat(edge === "left" ? [tool] : []),
        right: prev.right.filter((t) => t !== tool).concat(edge === "right" ? [tool] : []),
        bottom: prev.bottom.filter((t) => t !== tool).concat(edge === "bottom" ? [tool] : []),
      }));
      setMinimizedTools((prev) => {
        if (!prev[tool]) return prev;
        const next = { ...prev };
        delete next[tool];
        return next;
      });
      setMaximizedTools((prev) => {
        if (!prev[tool]) return prev;
        const next = { ...prev };
        delete next[tool];
        return next;
      });
      setActiveTool((curr) => {
        if (curr !== tool) return curr;
        const remainingFloating = openTools.filter(
          (t) => t !== tool && !dockedTools[t] && !minimizedTools[t]
        );
        return remainingFloating.length > 0
          ? remainingFloating[remainingFloating.length - 1]
          : null;
      });
    },
    [openTools, dockedTools, minimizedTools]
  );

  const undockTool = useCallback(
    (tool: NonNullable<ToolType>, opts?: { swapActiveIfSingle?: boolean }) => {
      const fromEdge = dockedTools[tool];
      const floatingOthers = openTools.filter(
        (t) => t !== tool && !dockedTools[t] && !minimizedTools[t]
      );

      let toolToTuck: NonNullable<ToolType> | null = null;
      let toolToEvict: NonNullable<ToolType> | null = null;

      if (!isMultiToolMode && opts?.swapActiveIfSingle !== false && fromEdge) {
        // Smart swap in single-tool mode: tuck the current floating tool onto the vacated edge.
        if (floatingOthers.length > 0) {
          toolToTuck =
            activeTool && floatingOthers.includes(activeTool)
              ? activeTool
              : floatingOthers[floatingOthers.length - 1];
        }
      } else if (isMultiToolMode) {
        const maxAllowed = getMaxOpenTools();
        if (floatingOthers.length >= maxAllowed) {
          const overflow =
            floatingOthers.find((t) => t !== activeTool) || floatingOthers[0];
          if (overflow) {
            if (fromEdge) toolToTuck = overflow;
            else toolToEvict = overflow;
          }
        }
      }

      setDockedTools((prev) => {
        const next = { ...prev };
        delete next[tool];
        if (toolToTuck && fromEdge) {
          next[toolToTuck] = fromEdge;
        }
        return next;
      });

      setDockedOrder((prev) => {
        const next: Record<DockEdge, NonNullable<ToolType>[]> = {
          left: prev.left.filter((t) => t !== tool && t !== toolToTuck),
          right: prev.right.filter((t) => t !== tool && t !== toolToTuck),
          bottom: prev.bottom.filter((t) => t !== tool && t !== toolToTuck),
        };
        if (toolToTuck && fromEdge) {
          next[fromEdge] = [...next[fromEdge], toolToTuck];
        }
        return next;
      });

      setMinimizedTools((prev) => {
        if (!prev[tool]) return prev;
        const next = { ...prev };
        delete next[tool];
        return next;
      });

      setOpenTools((prev) => {
        let next = prev.includes(tool) ? prev : [...prev, tool];
        if (toolToEvict) {
          next = next.filter((t) => t !== toolToEvict);
        }
        if (!isMultiToolMode && !toolToTuck) {
          // If swap was explicitly disabled in single mode, keep docked tools + newly undocked tool.
          next = next.filter((t) => t === tool || Boolean(dockedTools[t]));
        }
        return next;
      });

      setIsToolbarHidden(false);
      setWindowMode("normal");
      setActiveTool(tool);
    },
    [dockedTools, openTools, minimizedTools, isMultiToolMode, activeTool]
  );

  const undockAllFromEdge = useCallback(
    (edge: DockEdge) => {
      const toolsOnEdge = dockedOrder[edge];
      if (!toolsOnEdge || toolsOnEdge.length === 0) return;

      const maxAllowed = getMaxOpenTools();
      const toUndock = toolsOnEdge.slice(-maxAllowed);
      const remainingOnEdge = toolsOnEdge.slice(0, toolsOnEdge.length - toUndock.length);

      if (toUndock.length > 1 && !isMultiToolMode) {
        setIsMultiToolMode(true);
        try {
          localStorage.setItem("focus_multi_tool_mode", "true");
        } catch {}
      }

      const currentFloating = openTools.filter(
        (t) => !dockedTools[t] && !toUndock.includes(t)
      );
      const overflowCount = Math.max(0, currentFloating.length + toUndock.length - maxAllowed);
      const toTuck: NonNullable<ToolType>[] = [];
      if (overflowCount > 0) {
        const candidates = [
          ...currentFloating.filter((t) => t !== activeTool),
          ...currentFloating.filter((t) => t === activeTool),
        ];
        toTuck.push(...candidates.slice(0, overflowCount));
      }

      setDockedTools((prev) => {
        const next = { ...prev };
        for (const t of toUndock) {
          delete next[t];
        }
        for (const t of toTuck) {
          next[t] = edge;
        }
        return next;
      });

      setDockedOrder((prev) => ({
        ...prev,
        [edge]: [...remainingOnEdge, ...toTuck],
      }));

      setOpenTools((prev) => {
        const next = [...prev];
        for (const t of toUndock) {
          if (!next.includes(t)) next.push(t);
        }
        return next;
      });

      setIsToolbarHidden(false);
      setWindowMode("normal");
      setActiveTool(toUndock[toUndock.length - 1]);
    },
    [dockedOrder, isMultiToolMode, openTools, dockedTools, activeTool]
  );

  const openTool = useCallback(
    (tool: ToolType) => {
      if (!tool) {
        setActiveTool(null);
        setOpenTools([]);
        setDockedTools({});
        setDockedOrder({ left: [], right: [], bottom: [] });
        return;
      }
      if (dockedTools[tool]) {
        undockTool(tool);
        return;
      }
      setIsToolbarHidden(false);
      setWindowMode("normal");
      setActiveTool(tool);
      setMinimizedTools((prev) => {
        if (prev[tool]) {
          const next = { ...prev };
          delete next[tool];
          return next;
        }
        return prev;
      });
      setOpenTools((prev) => {
        const docked = prev.filter((t) => Boolean(dockedTools[t]) && t !== tool);
        const floating = prev.filter((t) => !dockedTools[t]);
        if (isMultiToolMode) {
          if (floating.includes(tool)) return prev;
          const maxAllowed = getMaxOpenTools();
          if (floating.length >= maxAllowed) {
            // Replace the oldest non-active floating tool; preserve docked tools
            const targetToRemove = floating.find((t) => t !== activeTool) || floating[0];
            const filtered = floating.filter((t) => t !== targetToRemove);
            return [...docked, ...filtered, tool];
          }
          return [...docked, ...floating, tool];
        }
        return [...docked, tool];
      });
    },
    [isMultiToolMode, activeTool, dockedTools, undockTool]
  );

  const closeTool = useCallback(
    (toolToClose?: ToolType | unknown) => {
      let validTool: NonNullable<ToolType> | undefined;
      if (typeof toolToClose === "string") {
        if (toolToClose === "scratchpad") validTool = "notes";
        else if (toolToClose === "audiomixer") validTool = "audio";
        else if (["calculator", "ai", "audio", "notes", "formulas", "resources"].includes(toolToClose)) {
          validTool = toolToClose as NonNullable<ToolType>;
        }
      }

      const floatingOpen = openTools.filter((t) => !dockedTools[t]);
      const target =
        validTool ||
        activeTool ||
        (floatingOpen.length > 0
          ? floatingOpen[floatingOpen.length - 1]
          : openTools.length > 0
          ? openTools[openTools.length - 1]
          : null);

      if (!target) {
        setActiveTool(null);
        setOpenTools([]);
        return;
      }

      setOpenTools((prev) => {
        const updated = prev.filter((t) => t !== target);
        setActiveTool((curr) => {
          if (curr === target || !curr) {
            const remainingFloating = updated.filter((t) => !dockedTools[t] && t !== target);
            return remainingFloating.length > 0
              ? remainingFloating[remainingFloating.length - 1]
              : null;
          }
          return curr;
        });
        return updated;
      });

      setDockedTools((prev) => {
        if (!prev[target]) return prev;
        const next = { ...prev };
        delete next[target];
        return next;
      });
      setDockedOrder((prev) => {
        if (
          !prev.left.includes(target) &&
          !prev.right.includes(target) &&
          !prev.bottom.includes(target)
        ) {
          return prev;
        }
        return {
          left: prev.left.filter((t) => t !== target),
          right: prev.right.filter((t) => t !== target),
          bottom: prev.bottom.filter((t) => t !== target),
        };
      });
      setMinimizedTools((prev) => {
        if (!prev[target]) return prev;
        const next = { ...prev };
        delete next[target];
        return next;
      });
      setMaximizedTools((prev) => {
        if (!prev[target]) return prev;
        const next = { ...prev };
        delete next[target];
        return next;
      });
    },
    [activeTool, openTools, dockedTools]
  );

  const toggleTool = useCallback(
    (tool: ToolType) => {
      if (!tool) return;
      setIsToolbarHidden(false);
      setWindowMode("normal");

      // If it's currently docked to an edge strip, pull it out and focus it
      if (dockedTools[tool]) {
        undockTool(tool);
        return;
      }

      // If it's currently minimized, restore it
      if (minimizedTools[tool]) {
        restoreTool(tool);
        return;
      }

      setOpenTools((prev) => {
        const docked = prev.filter((t) => Boolean(dockedTools[t]) && t !== tool);
        const floating = prev.filter((t) => !dockedTools[t]);
        if (isMultiToolMode) {
          if (floating.includes(tool)) {
            const updatedFloating = floating.filter((t) => t !== tool);
            setActiveTool((curr) =>
              curr === tool ? updatedFloating[updatedFloating.length - 1] || null : curr
            );
            return [...docked, ...updatedFloating];
          } else {
            setActiveTool(tool);
            const maxAllowed = getMaxOpenTools();
            if (floating.length >= maxAllowed) {
              const targetToRemove = floating.find((t) => t !== activeTool) || floating[0];
              const filtered = floating.filter((t) => t !== targetToRemove);
              return [...docked, ...filtered, tool];
            }
            return [...docked, ...floating, tool];
          }
        } else {
          if (floating.includes(tool)) {
            setActiveTool(null);
            return docked;
          } else {
            setActiveTool(tool);
            return [...docked, tool];
          }
        }
      });
    },
    [isMultiToolMode, activeTool, minimizedTools, dockedTools, restoreTool, undockTool]
  );

  const toggleDock = useCallback(() => {
    setIsDockExpanded((prev) => !prev);
  }, []);

  // Global Keyboard Shortcuts (Alt+C, Alt+A, Alt+M, Alt+N, Alt+F, Alt+H, Alt+U, Escape)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is actively typing in an input, textarea, or contentEditable
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if (e.key === "Escape") {
        if (isDockExpanded) {
          e.preventDefault();
          setIsDockExpanded(false);
          return;
        }
        if (activeTool && maximizedTools[activeTool]) {
          e.preventDefault();
          toggleMaximizeTool(activeTool);
          return;
        }
        const floatingOpen = openTools.filter((t) => !dockedTools[t]);
        if (floatingOpen.length > 0) {
          e.preventDefault();
          closeTool();
          return;
        }
        return;
      }

      // Alt/Option + Key combinations or single letter keys when not in an input
      if (e.altKey) {
        switch (e.key.toLowerCase()) {
          case "c":
            e.preventDefault();
            toggleTool("calculator");
            break;
          case "a":
          case "s":
            e.preventDefault();
            toggleTool("ai");
            break;
          case "m":
            e.preventDefault();
            toggleTool("audio");
            break;
          case "n":
            e.preventDefault();
            toggleTool("notes");
            break;
          case "f":
            e.preventDefault();
            toggleTool("formulas");
            break;
          case "r":
            e.preventDefault();
            toggleTool("resources");
            break;
          case "d":
            e.preventDefault();
            toggleDock();
            break;
          case "h":
            e.preventDefault();
            toggleToolbarHidden();
            break;
          case "u":
            e.preventDefault();
            toggleMultiToolMode();
            break;
        }
      } else if (!isInput && !e.ctrlKey && !e.metaKey) {
        // Single key shortcuts when not typing
        if (e.key === "c" || e.key === "C") {
          e.preventDefault();
          toggleTool("calculator");
        } else if (e.key === "m" || e.key === "M") {
          e.preventDefault();
          toggleTool("audio");
        } else if (e.key === "n" || e.key === "N") {
          e.preventDefault();
          toggleTool("notes");
        } else if (e.key === "f" || e.key === "F") {
          e.preventDefault();
          toggleTool("formulas");
        } else if (e.key === "h" || e.key === "H") {
          e.preventDefault();
          toggleToolbarHidden();
        } else if (e.key === "u" || e.key === "U") {
          e.preventDefault();
          toggleMultiToolMode();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    openTools,
    activeTool,
    isDockExpanded,
    maximizedTools,
    dockedTools,
    toggleTool,
    closeTool,
    toggleDock,
    toggleToolbarHidden,
    toggleMultiToolMode,
    toggleMaximizeTool,
  ]);

  return (
    <FocusToolsContext.Provider
      value={{
        activeTool,
        openTools,
        isMultiToolMode,
        isDockExpanded,
        isToolbarHidden,
        windowMode,
        dockAnchor,
        dockPosition,
        subjectName,
        questTitle,
        minimizedTools,
        maximizedTools,
        dockedTools,
        dockedOrder,
        openDocument,
        openDocumentPage,
        setOpenDocument,
        setOpenDocumentPage,
        sylvieInvisible,
        setSylvieInvisible,
        sylvieSessionId,
        setSylvieSessionId,
        openTool,
        closeTool,
        toggleTool,
        focusTool,
        minimizeTool,
        restoreTool,
        toggleToolMinimized,
        toggleMaximizeTool,
        dockToolToEdge,
        undockTool,
        undockAllFromEdge,
        toggleMultiToolMode,
        setIsMultiToolMode: handleSetIsMultiToolMode,
        toggleDock,
        setIsDockExpanded,
        setIsToolbarHidden: handleSetIsToolbarHidden,
        toggleToolbarHidden,
        setWindowMode,
        setDockAnchor: handleSetDockAnchor,
        setDockPosition: handleSetDockPosition,
      }}
    >
      {children}
    </FocusToolsContext.Provider>
  );
}

export function useFocusTools() {
  const context = useContext(FocusToolsContext);
  if (!context) {
    throw new Error("useFocusTools must be used within a FocusToolsProvider");
  }
  return context;
}

/** Like useFocusTools, but null outside a FocusToolsProvider (e.g. a tool hosted in a Workspace window). */
export function useOptionalFocusTools() {
  return useContext(FocusToolsContext);
}
