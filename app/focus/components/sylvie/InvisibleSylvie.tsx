"use client";

// Invisible Sylvie: her chat with no window, written straight on the Focus background beside the timer. A soft veil (a fading tint and
// blur, never a box) keeps her words legible on any backdrop, and the timer slides aside to give her room. Her window and this mode share
// one conversation (FocusToolsContext), so switching between them keeps it.
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AnimatePresence, motion, useDragControls, useReducedMotion } from "framer-motion";
import { useVisualViewportKeyboard } from "@/app/hooks/useVisualViewportKeyboard";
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
  const { openTools, sylvieInvisible, closeTool } = useFocusTools();
  const open = sylvieInvisible && openTools.includes("ai");
  const side: "left" | "right" = timerAlign === "right" ? "left" : "right";
  const reduceMotion = useReducedMotion();
  const anchor = useRef<HTMLSpanElement>(null);
  const dragControls = useDragControls();
  // On a phone she is a bottom sheet: it follows the visual viewport (so the composer rides above the keyboard) and swipes down to dismiss.
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(max-width: 767px)");
    const sync = () => setPhone(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  useVisualViewportKeyboard(open && phone);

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

  const offset = phone ? 0 : side === "right" ? 36 : -36;
  const rise = phone ? 48 : 0;
  const startDrag = (event: ReactPointerEvent) => { if (phone) dragControls.start(event); };
  return <>
    <span ref={anchor} hidden />
    <AnimatePresence>
      {open && <motion.div key="invisible-sylvie-veil" className={styles.veil} data-side={side} data-scenic={scenic || undefined} aria-hidden="true" onClick={phone ? () => closeTool("ai") : undefined}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0.15 : 0.9, ease: MOTION_EASE.inOut }} />}
      {open && <motion.aside
        key="invisible-sylvie"
        className={styles.root}
        data-side={side}
        data-scenic={scenic || undefined}
        data-testid="invisible-sylvie"
        data-timer-obstacle="invisible-sylvie"
        aria-label="Sylvie"
        // A phone animates transform and opacity only (no blur); the desktop keeps her soft blur-in.
        initial={reduceMotion ? { opacity: 0 } : phone ? { opacity: 0, y: rise } : { opacity: 0, x: offset, filter: "blur(12px)" }}
        animate={reduceMotion ? { opacity: 1 } : phone ? { opacity: 1, y: 0 } : { opacity: 1, x: 0, filter: "blur(0px)" }}
        exit={reduceMotion ? { opacity: 0 } : phone ? { opacity: 0, y: rise } : { opacity: 0, x: offset / 2, filter: "blur(10px)" }}
        transition={{ duration: reduceMotion ? 0.15 : phone ? 0.38 : 0.7, ease: MOTION_EASE.sylf }}
        drag={phone && !reduceMotion ? "y" : false} dragControls={dragControls} dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }} dragMomentum={false}
        onDragEnd={(_, info) => { if (info.offset.y > 90 || info.velocity.y > 500) closeTool("ai"); }}
      >
        <div className={styles.column}>
          <div className={styles.grab} onPointerDown={startDrag} aria-hidden="true"><span /></div>
          <AiAssistantTool variant="invisible" />
        </div>
      </motion.aside>}
    </AnimatePresence>
  </>;
}
