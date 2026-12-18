"use client";

import { memo, useCallback, useLayoutEffect, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, Check, Copy, FileText, RefreshCw } from "lucide-react";
import ChatText from "./ChatText";
import ChatImages from "./ChatImages";
import type { ChatImage } from "@/lib/ai/sylvie/image-contract";
import { SylvieIcon } from "@/app/components/icons";
import SylvieResponseActions from "../SylvieResponseActions";
import { openQuestion, type ChatMessage } from "./useSylvieChat";
import { SylvieReply, StepList } from "./rich/SylvieReply";
import styles from "./Chat.module.css";
import bareStyles from "./ChatBare.module.css";
import { resolveApiUrl } from "@/lib/api-transport";
import { OUTPUT_LIMIT_NOTICE } from "@/lib/ai/sylvie/completion";
import { plainCanvasMarkup } from "@/lib/ai/sylvie/canvas-markup";

const Message = memo(function Message({ message, latest, busy, onConfirm, onSave, showModel, onReuse, questionOpen, onAnswer, onRetryStep, bare }: {
  bare?: boolean;
  message: ChatMessage; latest: boolean; busy: boolean; onConfirm: (token: string) => void;
  onSave?: (text: string) => void;
  showModel?: boolean;
  onReuse?: (image: ChatImage) => void;
  questionOpen: boolean;
  onAnswer?: (choice: string) => void; onRetryStep?: (title: string) => void;
}) {
  const [copied, setCopied] = useState(false), [copyError, setCopyError] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const assistant = message.role === "assistant", pending = message.status === "pending" && !message.content;
  const incomplete = message.status === "streaming" || message.status === "stopped" || message.status === "error" || message.status === "incomplete";
  const live = message.status === "pending" || message.status === "streaming";
  // What is copied or saved is her words as plain Markdown: no trailers, card lines read as titles.
  const words = assistant ? plainCanvasMarkup(message.content) : message.content;
  return <article className={`${styles.message} ${assistant ? styles.assistant : styles.user}${bare ? ` ${bareStyles.message} ${assistant ? bareStyles.assistant : bareStyles.user}` : ""}`} data-message-id={message.id} data-status={message.status}>
    <div className={`${styles.messageMeta}${bare ? ` ${bareStyles.meta}` : ""}`}>
      <span>{assistant && <SylvieIcon size={15} />}{assistant ? "Sylvie" : "You"}</span>
      {message.createdAt && <time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>}
    </div>
    {message.attachments?.length ? <ChatImages images={message.attachments} onReuse={onReuse} disabled={busy} /> : message.attachmentUrl ? <a className={styles.attachment} href={message.attachmentUrl.startsWith("/api/") ? resolveApiUrl(message.attachmentUrl) : message.attachmentUrl} target="_blank" rel="noreferrer">
      {/\.(?:png|jpe?g|webp|gif)$/i.test(message.attachmentUrl) ?
        // Native uploaded images work in the shared web and Capacitor surface.
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.attachmentImage} src={message.attachmentUrl.startsWith("/api/") ? resolveApiUrl(message.attachmentUrl) : message.attachmentUrl} alt={message.attachmentName || "Attached image"} loading="lazy" /> : <><FileText size={16} />{message.attachmentName || "View attachment"}</>}
    </a>
      : message.attachmentName && <span className={styles.attachment}><FileText size={16} />{message.attachmentName}</span>}
    {pending ? <>
      {!!message.steps?.length && <StepList steps={message.steps} live />}
      <div className={styles.thinking} role="status">{message.label || "Thinking"}<span aria-hidden="true">•••</span></div>
    </>
      : assistant ? <SylvieReply content={message.content} live={live} busy={busy} steps={message.steps} question={message.question} sources={message.sources}
        label={message.label} questionOpen={questionOpen} onAnswer={onAnswer} onRetryStep={latest ? onRetryStep : undefined} />
      : <ChatText content={message.content} />}
    {message.status === "streaming" && message.content && <span className={styles.streamIndicator} aria-label="Receiving reply" />}
    {message.error && <p className={styles.error} role="alert">{message.error}</p>}
    {message.status === "incomplete" && <p className={styles.notice} role="status">{OUTPUT_LIMIT_NOTICE}</p>}
    {assistant && message.modelUsed?.includes("Gemini unavailable") && <p className={styles.mediaStatus}>Gemini was unavailable. DeepSeek answered this image instead.</p>}
    {assistant && !incomplete && <SylvieResponseActions pendingAction={latest ? message.pendingAction : undefined} plannerHandoff={message.plannerHandoff} busy={busy} onConfirm={onConfirm} />}
    {assistant && message.content && (!incomplete || message.status === "incomplete") && <div className={`${styles.messageActions}${bare ? ` ${bareStyles.actions}` : ""}`}>
      <button type="button" className={styles.iconButton} aria-label={copied ? "Reply copied" : "Copy reply"} title="Copy reply" onClick={async () => {
        try { await navigator.clipboard.writeText(words); setCopied(true); setCopyError(false); clearTimeout(timer.current); timer.current = setTimeout(() => setCopied(false), 1800); }
        catch { setCopyError(true); }
      }}>{copied ? <Check size={14} /> : <Copy size={14} />}</button>
      {onSave && <button type="button" className={styles.textButton} onClick={() => onSave(words)} title="Save to Scratchpad"><FileText size={14} />Save to Notes</button>}
      {showModel && message.modelUsed && <span className={styles.model}>{message.modelUsed}</span>}
      {copyError && <span className={styles.muted} role="status">Select the text to copy it.</span>}
    </div>}
  </article>;
});

interface Props {
  messages: ChatMessage[]; busy: boolean; loading: boolean; historyError?: string; viewKey: number;
  onConfirm: (token: string) => void; onReload: () => void; onSave?: (text: string) => void;
  empty: ReactNode; compact?: boolean; showModels?: boolean;
  onReuse?: (image: ChatImage) => void;
  /** Answers her open question with one of the choices she offered. */
  onAnswer?: (choice: string) => void;
  /** Asks her to try a step of her newest reply again. */
  onRetryStep?: (title: string) => void;
  /** "bare" draws the transcript with no boxes, straight on what is behind it (Invisible Sylvie). */
  variant?: "default" | "bare";
}
export default memo(function ChatConversation({ messages, busy, loading, historyError, viewKey, onConfirm, onReload, onSave, empty, compact, showModels, onReuse, onAnswer, onRetryStep, variant = "default" }: Props) {
  const bare = variant === "bare";
  const viewport = useRef<HTMLDivElement>(null), content = useRef<HTMLDivElement>(null);
  const pinned = useRef(true), [showLatest, setShowLatest] = useState(false);
  const previousCount = useRef(0), frame = useRef<number | null>(null);
  const bottom = useCallback(() => {
    const element = viewport.current;
    if (element) { element.scrollTop = element.scrollHeight; pinned.current = true; setShowLatest(false); }
  }, []);
  useLayoutEffect(() => { pinned.current = true; previousCount.current = 0; bottom(); }, [viewKey, bottom]);
  useLayoutEffect(() => {
    // Sending is an intentional move to the current turn. Incoming chunks only
    // follow while already near the bottom; reading earlier messages stays stable.
    if (messages.length > previousCount.current && messages.at(-2)?.role === "user" && messages.at(-1)?.status === "pending") pinned.current = true;
    previousCount.current = messages.length;
    if (pinned.current) bottom(); else setShowLatest(true);
  }, [messages, loading, bottom]);
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (frame.current !== null) return;
      frame.current = requestAnimationFrame(() => { frame.current = null; if (pinned.current) bottom(); });
    });
    if (content.current) observer.observe(content.current);
    return () => { observer.disconnect(); if (frame.current !== null) cancelAnimationFrame(frame.current); };
  }, [bottom]);
  const latest = messages.findLast(message => message.role === "assistant")?.id;
  const asking = openQuestion(messages)?.messageId;
  return <div className={`${styles.conversation} ${compact ? styles.compact : ""}${bare ? ` ${bareStyles.conversation}` : ""}`} data-variant={variant}>
    <div ref={viewport} className={`${styles.transcript}${bare ? ` ${bareStyles.transcript}` : ""}`} role="log" aria-label="Conversation" aria-live="off" onScroll={() => {
      const element = viewport.current;
      if (element) { pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 64; if (pinned.current) setShowLatest(false); }
    }}>
      <div ref={content} className={`${styles.flow}${bare ? ` ${bareStyles.flow}` : ""}`}>
        {loading ? <p className={styles.loading} role="status">Loading conversation…</p>
          : historyError ? <div className={styles.loading} role="alert"><p>{historyError}</p><button className={styles.textButton} type="button" onClick={onReload}>Try again</button></div>
          : messages.length ? messages.map(message => <Message key={message.id} message={message} showModel={showModels} latest={message.id === latest} busy={busy} onReuse={onReuse} onConfirm={onConfirm} onSave={onSave}
            questionOpen={message.id === asking} onAnswer={onAnswer} onRetryStep={onRetryStep} bare={bare} />) : empty}
        {messages.some(message => message.status === "error" || message.status === "stopped") && <button type="button" className={styles.textButton} onClick={onReload} disabled={busy}><RefreshCw size={14} />Refresh conversation</button>}
      </div>
    </div>
    {showLatest && <button type="button" className={styles.latest} onClick={bottom}><ArrowDown size={14} />Latest reply</button>}
    <span className={styles.srOnly} aria-live="polite">{busy ? "Sylvie is responding" : ""}</span>
  </div>;
});
