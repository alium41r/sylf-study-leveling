"use client";

// Phone presentation of one Focus tool: a bottom sheet with a grabber, half/full snap heights, swipe-down to close, a
// backdrop, a tool switcher and keyboard awareness. Desktop keeps the floating windows (FocusToolWindow).

import React, { useEffect, useState } from "react";
import { motion, useDragControls, useReducedMotion, type PanInfo, type Variants } from "framer-motion";
import { ALargeSmall, Maximize2, X } from "lucide-react";
import { backdropVariants, bottomSheetVariants } from "@/lib/motion";
import { DEFAULT_SCALE, TOOL_TEXT_SCALE_STEPS } from "@/lib/focus-tool-window-preference";
import { TOOL_CONFIG, type ToolType } from "./FocusToolsContext";
import { FocusScalePopover, ScaleStepperRow } from "./FocusScalePopover";
import { ToolHeaderSlotContext } from "./ToolHeaderSlot";
import CalculatorTool from "./tools/CalculatorTool";
import AiAssistantTool from "./tools/AiAssistantTool";
import AudioMixerTool from "./tools/AudioMixerTool";
import ScratchpadTool from "./tools/ScratchpadTool";
import FormulasTool from "./tools/FormulasTool";
import ResourcesTool from "./tools/ResourcesTool";
import styles from "./FocusToolsMobile.module.css";

type ToolId = NonNullable<ToolType>;

export const MOBILE_TOOL_LABELS: Record<ToolId, string> = {
  calculator: "Calculator",
  ai: "Sylvie",
  audio: "Audio",
  notes: "Scratchpad",
  formulas: "Formulas",
  resources: "Resources",
};

const fadeVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.12 } },
  exit: { opacity: 0, transition: { duration: 0.1 } },
};

/** The visible viewport above the on-screen keyboard (null while no keyboard is up). */
function useKeyboardBox(): { inset: number; height: number } | null {
  const [box, setBox] = useState<{ inset: number; height: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      setBox(inset > 80 ? { inset: Math.round(inset), height: Math.round(vv.height) } : null);
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return box;
}

export interface FocusToolSheetProps {
  toolId: ToolId;
  switcherTools: readonly ToolId[];
  openToolIds: readonly ToolId[];
  textScale: number;
  onTextScaleChange: (toolId: ToolId, scale: number) => void;
  onSwitch: (toolId: ToolId) => void;
  onClose: (toolId: ToolId) => void;
  onMaximize: (toolId: ToolId) => void;
}

export default function FocusToolSheet({
  toolId,
  switcherTools,
  openToolIds,
  textScale,
  onTextScaleChange,
  onSwitch,
  onClose,
  onMaximize,
}: FocusToolSheetProps) {
  const reduce = useReducedMotion();
  const controls = useDragControls();
  const keyboard = useKeyboardBox();
  const [snap, setSnap] = useState<"half" | "full">(toolId === "audio" ? "half" : "full");
  const [dragging, setDragging] = useState(false);
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const config = TOOL_CONFIG[toolId];
  const Icon = config.icon;
  const titleHidden = toolId === "ai"; // her own controls need the room; the icon names her

  // Each tool opens at its natural height.
  const [snapTool, setSnapTool] = useState(toolId);
  if (snapTool !== toolId) {
    setSnapTool(toolId);
    setSnap(toolId === "audio" ? "half" : "full");
  }

  // Escape closes the sheet.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(toolId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, toolId]);

  const handleDragEnd = (_e: unknown, info: PanInfo) => {
    setDragging(false);
    const { offset, velocity } = info;
    if (offset.y > 110 || velocity.y > 700) {
      if (snap === "full" && offset.y < 260 && velocity.y < 1200) setSnap("half");
      else onClose(toolId);
    } else if (offset.y < -50 || velocity.y < -500) {
      setSnap("full");
    }
  };

  const startDrag = (e: React.PointerEvent) => controls.start(e);

  return (
    <>
      <motion.div
        className={styles.scrim}
        variants={reduce ? fadeVariants : backdropVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        onClick={() => onClose(toolId)}
        aria-hidden="true"
        data-testid="tool-sheet-scrim"
      />
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label={config.title}
        className={styles.sheet}
        data-snap={keyboard ? "full" : snap}
        data-dragging={dragging || undefined}
        data-testid={`tool-sheet-${toolId}`}
        style={
          keyboard
            ? ({ bottom: keyboard.inset, "--sheet-max": `${keyboard.height - 8}px` } as React.CSSProperties)
            : undefined
        }
        variants={reduce ? fadeVariants : bottomSheetVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        drag={reduce ? false : "y"}
        dragControls={controls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.04, bottom: 0.5 }}
        onDragStart={() => setDragging(true)}
        onDragEnd={handleDragEnd}
      >
        <div className={styles.grabber} onPointerDown={startDrag} aria-hidden="true" />
        <div className={styles.header} onPointerDown={startDrag}>
          <div className={styles.title}>
            <Icon className={styles.titleIcon} />
            <span className={titleHidden ? "sr-only" : undefined}>{MOBILE_TOOL_LABELS[toolId]}</span>
          </div>
          <div className={styles.headerActions} onPointerDown={(e) => e.stopPropagation()}>
            <span ref={setHeaderSlot} className={styles.headerSlot} data-testid={`tool-header-slot-${toolId}`} />
            <FocusScalePopover
              label={`${config.title} view settings`}
              triggerClassName={styles.iconBtn}
              triggerContent={<ALargeSmall size={20} aria-hidden="true" />}
              testId={`tool-view-${toolId}`}
            >
              <ScaleStepperRow
                label="Text size"
                value={textScale}
                steps={TOOL_TEXT_SCALE_STEPS}
                onChange={(value) => onTextScaleChange(toolId, value)}
                decreaseLabel="Smaller text"
                increaseLabel="Larger text"
                testId={`tool-text-${toolId}`}
              />
            </FocusScalePopover>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={() => onMaximize(toolId)}
              aria-label={`Maximize ${config.title}`}
            >
              <Maximize2 size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`${styles.iconBtn} ${styles.closeBtn}`}
              onClick={() => onClose(toolId)}
              aria-label={`Close ${config.title} Window`}
            >
              <X size={22} aria-hidden="true" />
            </button>
          </div>
        </div>

        {switcherTools.length > 1 && (
          <nav className={styles.switcher} aria-label="Switch tool">
            {switcherTools.map((tId) => {
              const TabIcon = TOOL_CONFIG[tId].icon;
              return (
                <button
                  key={tId}
                  type="button"
                  className={styles.pill}
                  aria-current={tId === toolId ? "true" : undefined}
                  data-open={openToolIds.includes(tId) || undefined}
                  onClick={() => tId !== toolId && onSwitch(tId)}
                >
                  <TabIcon className="h-4 w-4" />
                  {MOBILE_TOOL_LABELS[tId]}
                </button>
              );
            })}
          </nav>
        )}

        <div className={styles.body}>
          <div
            className={styles.bodyInner}
            data-testid={`tool-content-${toolId}`}
            data-text-scale={textScale}
            style={
              textScale !== DEFAULT_SCALE && toolId !== "resources"
                ? ({ zoom: textScale, "--focus-tool-text-scale": textScale } as React.CSSProperties)
                : undefined
            }
          >
            <ToolHeaderSlotContext.Provider value={headerSlot}>
              {toolId === "calculator" && <CalculatorTool />}
              {toolId === "ai" && <AiAssistantTool />}
              {toolId === "audio" && <AudioMixerTool />}
              {toolId === "notes" && <ScratchpadTool />}
              {toolId === "formulas" && <FormulasTool />}
              {toolId === "resources" && <ResourcesTool />}
            </ToolHeaderSlotContext.Provider>
          </div>
        </div>
      </motion.section>
    </>
  );
}
