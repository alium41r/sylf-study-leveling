"use client";

// A worked example from a checked ```steps payload, revealed one step at a time so the student can try the next step before seeing it, with
// the answer last. Which steps show lives only on screen.
import { useState } from "react";
import { ListOrdered, RotateCcw } from "lucide-react";
import ChatText from "../ChatText";
import type { WorkedSteps as WorkedStepsPayload } from "@/lib/ai/sylvie/rich/payloads";
import styles from "./Rich.module.css";

export function WorkedSteps({ steps }: { steps: WorkedStepsPayload }) {
  const count = steps.steps.length;
  const [shown, setShown] = useState(1);
  const done = shown > count || (shown >= count && !steps.answer);
  return <section className={styles.block} aria-label={steps.title ? `Worked example: ${steps.title}` : "Worked example"}>
    <div className={styles.blockHeader}>
      <span className={styles.kind}><ListOrdered size={13} aria-hidden="true" />Worked steps</span>
      <span className={styles.spacer} />
      <span className={styles.muted}>{Math.min(shown, count)} of {count}</span>
    </div>
    {steps.title && <div className={styles.blockTitle}><ChatText content={steps.title} inline /></div>}
    <ol className={styles.workedList} aria-live="polite">
      {steps.steps.slice(0, shown).map((step, index) => <li key={index} className={styles.workedItem}>
        <span className={styles.badge} aria-hidden="true">{index + 1}</span>
        <div className={styles.workedBody}>
          {step.title && <span className={styles.workedTitle}><ChatText content={step.title} inline /></span>}
          <ChatText content={step.body} compact />
        </div>
      </li>)}
    </ol>
    {steps.answer && shown > count && <div className={styles.finalAnswer} role="status"><span className={styles.label}>Answer</span><ChatText content={steps.answer} compact /></div>}
    <div className={styles.row}>
      {done ? <button type="button" className={`${styles.button} ${styles.ghost}`} onClick={() => setShown(1)}><RotateCcw size={14} />Start again</button>
        : <>
          <button type="button" className={styles.primary} onClick={() => setShown(now => now + 1)}>{shown < count ? "Next step" : "Show the answer"}</button>
          <button type="button" className={`${styles.button} ${styles.ghost}`} onClick={() => setShown(count + 1)}>Show all</button>
        </>}
    </div>
  </section>;
}
