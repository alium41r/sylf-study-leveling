"use client";

// The composer's choices for the website's Sylvie conversation, as in Sylf Native: how hard she thinks (a browser preference) and what she
// should include in her replies (this conversation only). A button opens a small panel above the composer; what is chosen to include also
// shows as chips over the message box, each removable on its own. While her newest reply waits on a question, a line there says the next
// message answers it, with a way out.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Brain, ChevronDown, CornerDownRight, Sparkles, X } from "lucide-react";
import { SKILL_CHOICES, SKILL_LIMIT, THINKING_CHOICES, choicesSummary } from "@/lib/ai/sylvie/rich/choices";
import type { SylvieChoices } from "../useSylvieChoices";
import type { SylvieQuestion } from "@/lib/ai/sylvie/rich/trailers";
import styles from "./Rich.module.css";

export function ChoicesMenu({ choices, disabled }: { choices: SylvieChoices; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), panel = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  const panelId = useId();
  const summary = choicesSummary(choices.thinking, choices.skills);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.stopPropagation(); setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape, true); };
  }, [open]);
  // Opened, the panel stays inside the window (a narrow phone or the Focus window) and the chosen level takes focus.
  useLayoutEffect(() => {
    if (!open || !panel.current) { setShift(0); return; }
    const box = panel.current.getBoundingClientRect();
    const room = (typeof window === "undefined" ? box.right : window.innerWidth) - 8;
    setShift(box.right > room ? Math.max(-(box.left - 8), room - box.right) : box.left < 8 ? 8 - box.left : 0);
    panel.current.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
  }, [open]);
  const level = THINKING_CHOICES.find(choice => choice.value === choices.thinking) ?? THINKING_CHOICES[0]!;
  return <div ref={root} className={styles.choices}>
    <button ref={button} type="button" className={styles.choicesButton} data-active={Boolean(summary)} aria-expanded={open} aria-controls={panelId} disabled={disabled}
      title="How Sylvie thinks and what she includes" onClick={() => setOpen(now => !now)}>
      <Sparkles size={15} aria-hidden="true" /><span>{summary ?? "Options"}</span><ChevronDown size={13} aria-hidden="true" />
    </button>
    {open && <div ref={panel} id={panelId} className={styles.choicesPanel} role="dialog" aria-label="Sylvie options" style={shift ? { transform: `translateX(${shift}px)` } : undefined}>
      <div className={styles.panelSection}>
        <p className={styles.panelHeading}><span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Brain size={14} aria-hidden="true" />Thinking</span></p>
        <div className={styles.segmented} role="radiogroup" aria-label="How hard Sylvie thinks"
          onKeyDown={event => {
            const at = THINKING_CHOICES.findIndex(choice => choice.value === choices.thinking);
            const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            event.preventDefault();
            const next = THINKING_CHOICES[(at + step + THINKING_CHOICES.length) % THINKING_CHOICES.length]!;
            choices.setThinking(next.value);
            (event.currentTarget.querySelector(`[data-value="${next.value}"]`) as HTMLElement | null)?.focus();
          }}>
          {THINKING_CHOICES.map(choice => <button key={choice.value} type="button" role="radio" data-value={choice.value} aria-checked={choice.value === choices.thinking}
            tabIndex={choice.value === choices.thinking ? 0 : -1} onClick={() => choices.setThinking(choice.value)}>{choice.label}</button>)}
        </div>
        <p className={styles.soft} style={{ margin: 0 }}>{level.detail}</p>
      </div>
      <div className={styles.panelSection}>
        <p className={styles.panelHeading}>
          <span>Include in her replies</span>
          {!!choices.skills.length && <button type="button" className={`${styles.button} ${styles.ghost}`} style={{ minHeight: 24, padding: "2px 8px" }} onClick={choices.clearSkills}>Clear</button>}
        </p>
        <div className={styles.chipGrid}>
          {SKILL_CHOICES.map(choice => {
            const on = choices.skills.includes(choice.value);
            return <button key={choice.value} type="button" className={styles.chip} aria-pressed={on} disabled={!on && choices.skills.length >= SKILL_LIMIT}
              onClick={() => choices.toggleSkill(choice.value)}>{choice.label}</button>;
          })}
        </div>
        <p className={styles.soft} style={{ margin: 0 }}>Stays on for this conversation until you clear it.</p>
      </div>
    </div>}
  </div>;
}

/** Above the message box: what she was asked to include, and whether the next message answers her question. */
export function ComposerStatus({ choices, answering, onAnswerFreely, disabled }: { choices: SylvieChoices; answering: SylvieQuestion | null; onAnswerFreely: () => void; disabled?: boolean }) {
  if (!choices.skills.length && !answering) return null;
  return <div className={styles.chosen}>
    {answering && <span className={styles.chosenChip} title={answering.text}>
      <CornerDownRight size={12} aria-hidden="true" />
      <span style={{ maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Answering: {answering.text}</span>
      <button type="button" aria-label="This message is not an answer" title="Not an answer" disabled={disabled} onClick={onAnswerFreely}><X size={12} /></button>
    </span>}
    {choices.skills.map(skill => {
      const label = SKILL_CHOICES.find(choice => choice.value === skill)?.label ?? skill;
      return <span key={skill} className={styles.chosenChip}>{label}
        <button type="button" aria-label={`Stop including ${label}`} disabled={disabled} onClick={() => choices.toggleSkill(skill)}><X size={12} /></button>
      </span>;
    })}
  </div>;
}
