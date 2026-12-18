"use client";

// Invisible Sylvie: her chat with no window, written straight on the Focus background beside the timer. A soft veil (a fading tint and
// blur, never a box) keeps her words legible on any backdrop, and the timer slides aside to give her room. Her window and this mode share
// one conversation (FocusToolsContext), so switching between them keeps it.
import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useFocusTools } from "../FocusToolsContext";
import AiAssistantTool from "../tools/AiAssistantTool";
import { MOTION_EASE } from "@/lib/motion";
import styles from "./InvisibleSylvie.module.css";
import "./invisible-sylvie-layout.css";

type Align = "left" | "center" | "right";

interface Props {
  /** Where the timer sits; Sylvie takes the other side, and a centred timer moves away from her. */
  timerAlign: Align;
  /** A photo or video backdrop: she writes in light ink over a darker veil, like the timer does. */
  scenic: boolean;
}

export default function InvisibleSylvie({ timerAlign, scenic }: Props) {
  const { openTools, sylvieInvisible } = useFocusTools();
  const open = sylvieInvisible && openTools.includes("ai");
  const side: "left" | "right" = timerAlign === "right" ? "left" : "right";
  const reduceMotion = useReducedMotion();
  const anchor = useRef<HTMLSpanElement>(null);

  // The timer lives in the Focus screen's own tree, so its shift is driven by attributes on the workspace (see invisible-sylvie-layout.css).
  useEffect(() => {
    const workspace = anchor.current?.closest<HTMLElement>("[data-focus-workspace]");
    if (!workspace) return;
    if (open) {
      workspace.dataset.sylvieSide = side;
      workspace.dataset.sylvieShift = timerAlign === "center" ? (side === "right" ? "left" : "right") : "none";
    } else {
      delete workspace.dataset.sylvieSide;
      delete workspace.dataset.sylvieShift;
    }
    return () => { delete workspace.dataset.sylvieSide; delete workspace.dataset.sylvieShift; };
  }, [open, side, timerAlign]);

  const offset = side === "right" ? 36 : -36;
  return <>
    <span ref={anchor} hidden />
    <AnimatePresence>
      {open && <motion.div key="invisible-sylvie-veil" className={styles.veil} data-side={side} data-scenic={scenic || undefined} aria-hidden="true"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0.15 : 0.9, ease: MOTION_EASE.inOut }} />}
      {open && <motion.aside
        key="invisible-sylvie"
        className={styles.root}
        data-side={side}
        data-scenic={scenic || undefined}
        data-testid="invisible-sylvie"
        aria-label="Sylvie"
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: offset, filter: "blur(12px)" }}
        animate={reduceMotion ? { opacity: 1 } : { opacity: 1, x: 0, filter: "blur(0px)" }}
        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: offset / 2, filter: "blur(10px)" }}
        transition={{ duration: reduceMotion ? 0.15 : 0.7, ease: MOTION_EASE.sylf }}
      >
        <div className={styles.column}>
          <AiAssistantTool variant="invisible" />
        </div>
      </motion.aside>}
    </AnimatePresence>
  </>;
}
