"use client";

// One of Sylvie's replies, drawn in full: the steps she showed while working, her words (with cards, callouts and interactive blocks), the pages
// she found and the question she ended on. A live reply carries its steps, question and pages on the message (from the stream's events); a
// stored one carries them in fenced trailers after her words (`readSylvieTrailers`), which never reach the screen as text.
import { memo, useMemo, useState } from "react";
import { CircleAlert, CircleCheck, CircleDashed, ExternalLink, Globe, LoaderCircle, MessageCircleQuestion, RotateCcw } from "lucide-react";
import { readSylvieTrailers, type SylvieQuestion, type SylvieSource, type SylvieStep } from "@/lib/ai/sylvie/rich/trailers";
import { splitCards } from "@/lib/ai/sylvie/rich/cards";
import { RichBody } from "./RichBody";
import styles from "./Rich.module.css";

const STATUS_WORDS: Record<SylvieStep["status"], string> = {
  pending: "Waiting", searching: "Searching", reading: "Reading", thinking: "Thinking", done: "Done", failed: "Didn’t work",
};

function StepIcon({ status }: { status: SylvieStep["status"] }) {
  if (status === "done") return <CircleCheck size={15} aria-hidden="true" />;
  if (status === "failed") return <CircleAlert size={15} aria-hidden="true" />;
  if (status === "pending") return <CircleDashed size={15} aria-hidden="true" />;
  return <LoaderCircle size={15} aria-hidden="true" />;
}

/** Her steps, as a list that reads top to bottom. A failed step can be tried again once the reply has finished. */
export function StepList({ steps, live, onRetry }: { steps: readonly SylvieStep[]; live: boolean; onRetry?: (title: string) => void }) {
  if (!steps.length) return null;
  const done = steps.filter(step => step.status === "done").length;
  return <ol className={styles.progress} aria-label={`Sylvie’s steps, ${done} of ${steps.length} done`}>
    {steps.map(step => {
      const working = live && !["done", "failed", "pending"].includes(step.status);
      const state = step.status === "failed" ? styles.failed : step.status === "pending" ? styles.waiting : working ? styles.working : "";
      return <li key={step.id} className={styles.progressItem}>
        <div className={`${styles.progressRow} ${state}`}>
          {/* A step still marked as working on a finished reply is shown as stopped, not spinning forever. */}
          {!live && !["done", "failed"].includes(step.status) ? <CircleDashed size={15} aria-hidden="true" /> : <StepIcon status={step.status} />}
          <span className={styles.progressTitle}>{step.title}</span>
          <span className={styles.status}>{!live && !["done", "failed"].includes(step.status) ? "Not finished" : STATUS_WORDS[step.status]}</span>
        </div>
        {(step.note || step.detail) && <p className={styles.progressNote}>{step.note || step.detail}</p>}
        {step.status === "failed" && !live && onRetry && <div className={styles.progressExtra}>
          <button type="button" className={`${styles.button} ${styles.ghost}`} onClick={() => onRetry(step.title)}><RotateCcw size={13} />Try this step again</button>
        </div>}
      </li>;
    })}
  </ol>;
}

/** The pages she found, each as a plain link that opens in a new tab. */
export function SourceList({ sources }: { sources: readonly SylvieSource[] }) {
  const [open, setOpen] = useState(false);
  if (!sources.length) return null;
  const shown = open ? sources : sources.slice(0, 3);
  return <section className={styles.sourcesBox} aria-label="Sources">
    <div className={styles.row}>
      <span className={styles.kind}><Globe size={13} aria-hidden="true" />{sources.length === 1 ? "1 source" : `${sources.length} sources`}</span>
      <span className={styles.spacer} />
      {sources.length > 3 && <button type="button" className={`${styles.button} ${styles.ghost}`} aria-expanded={open} onClick={() => setOpen(now => !now)}>{open ? "Show fewer" : "Show all"}</button>}
    </div>
    <ul className={styles.sources}>
      {shown.map(source => <li key={`${source.step ?? ""}|${source.url}`} className={styles.source}>
        <span className={styles.initial} aria-hidden="true">{(source.site || "?").replace(/^www\./, "").charAt(0).toUpperCase()}</span>
        <div className={styles.sourceText}>
          <a href={source.url} target="_blank" rel="noopener noreferrer nofollow">{source.title || source.site}<ExternalLink size={11} aria-hidden="true" style={{ marginLeft: 4, verticalAlign: "-1px" }} /></a>
          <span>{source.site}{source.read ? " · read" : ""}</span>
        </div>
      </li>)}
    </ul>
  </section>;
}

/** The question she ended on. While it is open, each choice answers it; typing in the composer answers it too. */
export function QuestionCard({ question, open, busy, onAnswer }: { question: SylvieQuestion; open: boolean; busy: boolean; onAnswer?: (choice: string) => void }) {
  return <section className={styles.ask} aria-label="Sylvie’s question">
    <span className={styles.askLabel}><MessageCircleQuestion size={14} aria-hidden="true" />{question.answer ? "You answered" : "Sylvie asks"}</span>
    <p className={styles.askText}>{question.text}</p>
    {question.answer ? <p className={styles.soft} style={{ margin: 0 }}><strong>{question.answer}</strong></p>
      : <>
        {!!question.choices.length && <div className={styles.row}>
          {question.choices.map(choice => <button key={choice} type="button" className={styles.askChoice} disabled={!open || busy || !onAnswer} onClick={() => onAnswer?.(choice)}>{choice}</button>)}
        </div>}
        {open && (question.allowFree || !question.choices.length) && <p className={styles.soft} style={{ margin: 0 }}>{question.choices.length ? "Or answer in your own words below." : "Answer in the message box below."}</p>}
      </>}
  </section>;
}

interface Props {
  content: string; live: boolean; compact?: boolean; busy: boolean;
  /** Steps, question and pages the stream sent while the reply was live; undefined for a stored reply (read from its trailers). */
  steps?: SylvieStep[]; question?: SylvieQuestion | null; sources?: SylvieSource[]; label?: string;
  /** Her question can still be answered: this is the newest reply and nothing has been sent since. */
  questionOpen: boolean;
  onAnswer?: (choice: string) => void; onRetryStep?: (title: string) => void;
}

export const SylvieReply = memo(function SylvieReply({ content, live, compact, busy, steps, question, sources, label, questionOpen, onAnswer, onRetryStep }: Props) {
  const read = useMemo(() => readSylvieTrailers(content), [content]);
  const shownSteps = steps ?? read.steps;
  const shownQuestion = question !== undefined ? question : read.question;
  const shownSources = sources ?? read.sources;
  const duplicateQuestionBody =
    !live &&
    Boolean(shownQuestion) &&
    read.content.trim().toLowerCase() === shownQuestion!.text.trim().toLowerCase();
  const parts = useMemo(
    () => (duplicateQuestionBody ? { segments: [] } : splitCards(read.content, { live })),
    [duplicateQuestionBody, read.content, live]
  );
  return <div className={styles.reply}>
    <StepList steps={shownSteps} live={live} onRetry={busy ? undefined : onRetryStep} />
    {parts.segments.map((segment, index) => segment.kind === "text"
      ? <RichBody key={`t${index}`} text={segment.body} live={live && index === parts.segments.length - 1} compact={compact} />
      : <section key={segment.id} className={styles.card} aria-label={segment.title || "Card"}>
        {(segment.title || segment.branch) && <header className={styles.cardHeader}>
          <h3 className={styles.cardTitle}>{segment.title}</h3>
          {segment.branch && <span className={styles.muted}>{segment.branch}</span>}
        </header>}
        <RichBody text={segment.body} live={live && segment.open} compact />
        {segment.open && live && <span className={styles.liveLabel}><span className={styles.pulse} aria-hidden="true" />Writing…</span>}
      </section>)}
    {live && label && <p className={styles.liveLabel} role="status"><span className={styles.pulse} aria-hidden="true" />{label}</p>}
    <SourceList sources={shownSources} />
    {shownQuestion && !live && <QuestionCard question={shownQuestion} open={questionOpen} busy={busy} onAnswer={onAnswer} />}
  </div>;
});
