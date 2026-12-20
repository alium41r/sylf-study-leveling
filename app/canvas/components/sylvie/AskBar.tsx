"use client";
// Talking to Sylvie while she is on the canvas. It sits in the dock's shelf, beside the tools on a wide screen and above them on a narrower
// one. What it sends goes into the same conversation as her window.
import { useEffect, useRef } from "react";
import { ChoicesMenu } from "@/app/components/system/chat/rich/ChoicesMenu";
import { IconButton } from "@/app/canvas/components/ui";
import { ASK_BAR_HEIGHT } from "./constants";
import { SeeStrip } from "./SeeStrip";
import { useSylvieCanvas } from "./context";
import styles from "./Sylvie.module.css";


export function AskBar({ beside = false }: { beside?: boolean }) {
  const session = useSylvieCanvas();
  const field = useRef<HTMLInputElement>(null);
  const focus = session?.askFocus ?? 0;
  useEffect(() => { if (focus) field.current?.focus(); }, [focus]);
  if (!session) return null;
  const { answering, working } = session;
  const empty = !session.draft.trim();
  const submit = async () => {
    const asked = session.draft.trim();
    if (!asked || working) return;
    session.setDraft("");
    if (!(await session.send(asked))) session.setDraft(asked);
  };
  return (
    <div className={styles.ask} data-beside={beside || undefined} data-testid="sylvie-ask-bar">
      {session.failure ? <p className={styles.failure} role="alert">{session.failure}</p> : null}
      <SeeStrip />
      <form className={styles.askField} style={{ minHeight: ASK_BAR_HEIGHT - 8 }} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <input ref={field} className={styles.askInput} aria-label={answering ? "Your answer to Sylvie" : "Ask Sylvie"} placeholder={answering ? "Your answer…" : "Ask Sylvie or add to this…"}
          value={session.draft} onChange={(event) => session.setDraft(event.target.value)} disabled={working} data-testid="sylvie-ask" />
        {answering ? <IconButton icon="close" label="Not an answer" size="small" bare onClick={() => session.answerInOwnWords(null)} /> : null}
        <ChoicesMenu choices={session.choices} disabled={working} />
        <button type="submit" className={styles.send} disabled={empty || working} data-testid="sylvie-ask-send">{answering ? "Answer" : "Send"}</button>
      </form>
    </div>
  );
}
