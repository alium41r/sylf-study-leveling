"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, History, Trash2, X, GitBranch, Search, Ghost, AppWindow } from "lucide-react";
import { useOptionalFocusTools } from "../FocusToolsContext";
import { ToolHeaderActions, useToolHeaderSlot } from "../ToolHeaderSlot";
import ChatComposer from "@/app/components/system/chat/ChatComposer";
import { ImageDropOverlay, useImageDrop } from "@/app/components/system/chat/ImageDrop";
import ChatConversation from "@/app/components/system/chat/ChatConversation";
import { useSylvieChat } from "@/app/components/system/chat/useSylvieChat";
import { useOpenDocumentAttachment } from "./useOpenDocumentAttachment";
import { ChoicesMenu, ComposerStatus } from "@/app/components/system/chat/rich/ChoicesMenu";
import { SylvieIcon } from "@/app/components/icons";
import type { ChatSessionSummary } from "@/lib/ai/sylvie/chat-client";
import styles from "@/app/components/system/chat/Chat.module.css";
import invisibleStyles from "../sylvie/InvisibleSylvie.module.css";

/** Matches the window's own title-bar buttons. */
const HEADER_BUTTON = "p-1.5 rounded-lg transition-colors cursor-pointer hover:bg-bg-abyss hover:text-text-primary data-[active]:text-accent-text-light data-[active]:bg-accent-primary/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-primary";

/** "window" sits in a Focus tool window (or a Workspace card); "invisible" is drawn straight on the Focus background. */
export default function AiAssistantTool({ variant = "window" }: { variant?: "window" | "invisible" }) {
  const focusTools = useOptionalFocusTools();
  const subjectName = focusTools?.subjectName ?? "", openTool = focusTools?.openTool;
  const invisible = variant === "invisible";
  const headerSlot = useToolHeaderSlot();
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false), [historyError, setHistoryError] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  // On the Focus page her window and invisible mode share one conversation, so switching between them keeps it open.
  const setSharedSession = focusTools?.setSylvieSessionId;
  const chat = useSylvieChat({ pageContext: { path: "/focus", subject: subjectName || undefined }, rich: true, sessionId: focusTools ? focusTools.sylvieSessionId : undefined, onSession: value => {
    setSharedSession?.(value.sessionId ?? null);
    if (value.session) setSessions(previous => [value.session!, ...previous.filter(session => session.id !== value.sessionId)]);
  } });
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetch("/api/chats", { signal: controller.signal }), fetch("/api/skills", { signal: controller.signal }).catch(() => null)])
      .then(async ([chats, unlocked]) => {
        const data = chats.ok ? await chats.json() : null, perks = unlocked?.ok ? await unlocked.json() : null;
        if (controller.signal.aborted) return;
        if (Array.isArray(data?.sessions)) setSessions(data.sessions);
        if (Array.isArray(perks?.unlockedSkills)) setSkills(perks.unlockedSkills.map((skill: { nodeKey: string }) => skill.nodeKey));
      }).catch(() => { if (!controller.signal.aborted) setHistoryError("Conversation history is unavailable. Try again later."); });
    return () => controller.abort();
  }, []);
  const { send: sendChat, draft: input, setDraft: setInput } = chat;
  // A paper or worksheet open in Resources: the question the student names is attached as one small picture.
  useOpenDocumentAttachment({ draft: input, images: chat.media.images, addFiles: chat.media.addFiles, remove: chat.media.remove });
  const drop = useImageDrop(chat.media.addFiles, !chat.busy && !chat.loading && !historyOpen);
  const confirm = useCallback((token: string) => { void sendChat("Confirm change", null, token); }, [sendChat]);
  const answer = useCallback((choice: string) => { void sendChat(choice, null, undefined, { asAnswer: true }); }, [sendChat]);
  const retryStep = useCallback((title: string) => { void sendChat(`Retry the step "${title}"`); }, [sendChat]);
  const saveNote = useCallback((text: string) => {
    try {
      const key = `focus_scratchpad_${subjectName ? subjectName.toLowerCase().replace(/\s+/g, "_") : "general"}`;
      localStorage.setItem(key, `${localStorage.getItem(key) || ""}\n\n### AI Note [${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}]\n${text}\n`);
      openTool?.("notes");
    } catch { setHistoryError("This note couldn’t be saved on this device."); }
  }, [subjectName, openTool]);
  const newChat = () => { chat.selectSession(null); setInput(""); setHistoryOpen(false); };
  const title = sessions.find(session => session.id === chat.sessionId)?.title || "New conversation";
  const canGoInvisible = Boolean(focusTools) && !invisible;
  const actions = <>
    {canGoInvisible && <button type="button" className={headerSlot ? HEADER_BUTTON : styles.iconButton} title="Invisible mode: Sylvie on your background" aria-label="Switch to invisible mode" onClick={() => focusTools?.setSylvieInvisible(true)}><Ghost size={headerSlot ? 14 : 16} /></button>}
    <button type="button" className={headerSlot ? HEADER_BUTTON : styles.iconButton} title="New conversation" aria-label="New conversation" onClick={newChat}><Plus size={headerSlot ? 14 : 16} /></button>
    <button type="button" className={headerSlot ? HEADER_BUTTON : styles.iconButton} title="Conversation history" aria-label="Conversation history" aria-expanded={historyOpen} data-active={historyOpen || undefined} onClick={() => setHistoryOpen(open => !open)}><History size={headerSlot ? 14 : 17} /></button>
  </>;
  return <div className={`${styles.surface}${invisible ? ` ${invisibleStyles.surface}` : ""}`} {...drop.dropProps}>
    <ImageDropOverlay visible={drop.dragging} />
    {/* In a Focus window the two buttons sit in the window's own title bar, so the chat gets the space of a second bar. */}
    {invisible ? <header className={invisibleStyles.header}>
      <span className={invisibleStyles.mark}><SylvieIcon size={16} /><span>Sylvie</span>{chat.sessionId && <span className={invisibleStyles.title}>{title}</span>}</span>
      <span className={invisibleStyles.headerActions}>
        {actions}
        <button type="button" className={styles.iconButton} title="Show Sylvie in a window" aria-label="Show Sylvie in a window" onClick={() => focusTools?.setSylvieInvisible(false)}><AppWindow size={16} /></button>
        <button type="button" className={styles.iconButton} title="Close Sylvie" aria-label="Close Sylvie" onClick={() => focusTools?.closeTool("ai")}><X size={16} /></button>
      </span>
    </header> : headerSlot ? <ToolHeaderActions slot={headerSlot}>{actions}</ToolHeaderActions> : <header className={styles.toolbar}>
      <div className={styles.toolbarTitle}><span>Sylvie</span><span className={styles.muted}>{subjectName || "Study assistant"}</span></div>
      <div className={styles.toolbarActions}>{actions}</div>
    </header>}
    {historyOpen ? <section className={`${styles.history}${invisible ? ` ${invisibleStyles.history}` : ""}`} aria-label="Conversation history">
      <div className={styles.toolbar}><strong>Conversation History</strong><button type="button" className={styles.iconButton} aria-label="Close history" onClick={() => setHistoryOpen(false)}><X size={16} /></button></div>
      <button type="button" className={styles.textButton} onClick={newChat}><Plus size={15} />Start Blank Chat Session</button>
      {historyError && <p role="status">{historyError}</p>}
      {!sessions.length && <p className={styles.muted}>Your conversations will appear here.</p>}
      {sessions.map(session => <div key={session.id} className={styles.historyItem} data-active={session.id === chat.sessionId}>
        <button type="button" onClick={() => { chat.selectSession(session.id); setHistoryOpen(false); }}>{session.title}</button>
        <button type="button" className={styles.iconButton} aria-label={`Delete ${session.title}`} onClick={async () => {
          try {
            const result = await fetch(`/api/chats/${session.id}`, { method: "DELETE" });
            if (!result.ok) throw new Error("Delete unavailable");
            setSessions(previous => previous.filter(item => item.id !== session.id));
            if (chat.sessionId === session.id) newChat();
          } catch { setHistoryError("Couldn’t delete this conversation. Try again."); }
        }}><Trash2 size={14} /></button>
      </div>)}
    </section> : <ChatConversation compact={!invisible} variant={invisible ? "bare" : "default"} messages={chat.messages} busy={chat.busy} loading={chat.loading} historyError={chat.historyError} viewKey={chat.viewKey}
      onConfirm={confirm} onReload={chat.reload} onReuse={chat.media.addReference} onSave={saveNote} onAnswer={answer} onRetryStep={retryStep}
      empty={invisible ? <div className={invisibleStyles.empty}><SylvieIcon size={28} /><h2>What are we studying?</h2><p>{subjectName ? `Ask anything about ${subjectName}.` : "Ask anything. I’ll write right here."}</p></div>
        : <div className={styles.empty}><SylvieIcon size={32} /><h2>What can I help you with?</h2></div>} />}
    {skills.includes("analyst-logic-breakdown") && !historyOpen && <div className={styles.suggestions}>
      <button type="button" onClick={() => { void chat.send("Please decompose this problem/theorem into formal step-by-step logic and verify every premise."); }}><GitBranch size={12} /> Decompose Logic</button>
      <button type="button" onClick={() => { void chat.send("Verify the mathematical proof rigorously and check for edge conditions or boundary violations."); }}><Search size={12} /> Verify Proof</button>
    </div>}
    {chat.quotaReached && <p className={styles.notice} role="status">Daily AI message limit reached. Planner requests and confirmations are still available.</p>}
    <ChatComposer key={chat.viewKey} variant={invisible ? "bare" : "default"} resetKey={chat.viewKey} images={chat.media.images} onFilesAdded={chat.media.addFiles} onImageRemove={chat.media.remove} imageError={chat.media.error} uploading={chat.uploading} value={input} onChange={setInput} busy={chat.busy} disabled={chat.loading || historyOpen} onStop={chat.stop}
      placeholder={`Ask Sylvie about ${subjectName || "your studies"}…`} sendTitle="Send Message (Enter)"
      onSend={() => chat.submitDraft()}
      captureControls={<ChoicesMenu choices={chat.choices} disabled={chat.busy || historyOpen} />}
      header={!historyOpen && <ComposerStatus choices={chat.choices} answering={chat.answering} onAnswerFreely={chat.answerFreely} disabled={chat.busy} />}
      footer={invisible ? undefined : <span className="truncate">{title}</span>} />
  </div>;
}
