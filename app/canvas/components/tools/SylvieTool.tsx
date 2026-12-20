"use client";
// Sylvie in a Workspace window: the same chat the Focus tool uses (useSylvieChat + ChatConversation + ChatComposer), one conversation per
// window. The session id lives in window.state so a reload reopens the same thread; the window is titled after the thread.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import ChatComposer from "@/app/components/system/chat/ChatComposer";
import { ImageDropOverlay, useImageDrop } from "@/app/components/system/chat/ImageDrop";
import { ChoicesMenu, ComposerStatus } from "@/app/components/system/chat/rich/ChoicesMenu";
import { useSylvieChat } from "@/app/components/system/chat/useSylvieChat";
import { SylvieIcon } from "@/app/components/icons";
import type { ChatReply, ChatSessionSummary } from "@/lib/ai/sylvie/chat-client";
import chatStyles from "@/app/components/system/chat/Chat.module.css";
import { IconButton } from "@/app/canvas/components/ui";
import { isSeen, type ToolProps } from "./contract";
import styles from "./SylvieTool.module.css";

// Markdown, math and rich blocks load on demand; the skeleton holds the place.
const ChatConversation = lazy(() => import("@/app/components/system/chat/ChatConversation"));

const NEW_TITLE = "Sylvie";

function ConversationSkeleton() {
  return <div className={styles.skeleton} aria-busy="true" aria-label="Loading conversation">
    <div className={`${styles.bubble} sylf-shimmer`} /><div className={`${styles.bubble} sylf-shimmer`} /><div className={`${styles.bubble} sylf-shimmer`} />
  </div>;
}

const savedSession = (state: ToolProps["window"]["state"]) => typeof state.sessionId === "number" ? state.sessionId : null;

export default function SylvieTool({ window: win, lifecycle, patch }: ToolProps) {
  const seen = isSeen(lifecycle);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const patchRef = useRef(patch);
  useEffect(() => { patchRef.current = patch; });
  const onSession = useCallback((value: ChatReply) => {
    if (value.session) setSessions(previous => [value.session!, ...previous.filter(item => item.id !== value.sessionId)]);
    patchRef.current({ sessionId: value.sessionId ?? null });
  }, []);
  const chat = useSylvieChat({ sessionId: savedSession(win.state), pageContext: { path: "/canvas" }, rich: true, onSession });

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/chats", { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!controller.signal.aborted && Array.isArray(data?.sessions)) setSessions(data.sessions); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const title = sessions.find(item => item.id === chat.sessionId)?.title;
  useEffect(() => {
    const next = title || NEW_TITLE;
    if (next !== win.state.title) patchRef.current({ title: next });
  }, [title, win.state.title]);

  const { send, draft, setDraft } = chat;
  const drop = useImageDrop(chat.media.addFiles, seen && !chat.busy && !chat.loading);
  const confirm = useCallback((token: string) => { void send("Confirm change", null, token); }, [send]);
  const answer = useCallback((choice: string) => { void send(choice, null, undefined, { asAnswer: true }); }, [send]);
  const retryStep = useCallback((step: string) => { void send(`Retry the step "${step}"`); }, [send]);
  const newChat = () => { chat.selectSession(null); setDraft(""); setMenuOpen(false); };

  return <div className={styles.root} data-lifecycle={lifecycle} data-owns-wheel="scroll" {...drop.dropProps}>
    <ImageDropOverlay visible={drop.dragging} />
    <header className={styles.header}>
      <span className={styles.title}>{title || "New conversation"}</span>
      <IconButton icon="plus" label="New chat" size="small" bare onClick={newChat} />
      <IconButton icon="list" label="Recent chats" size="small" bare active={menuOpen} aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)} />
    </header>
    <div className={styles.body}>
      {menuOpen && <div className={styles.menu} role="menu" aria-label="Recent chats">
        {sessions.length === 0 && <p className={styles.menuEmpty}>Your conversations will appear here.</p>}
        {sessions.slice(0, 30).map(item => <button key={item.id} type="button" role="menuitem" className={styles.menuItem} data-active={item.id === chat.sessionId}
          onClick={() => { chat.selectSession(item.id); setMenuOpen(false); }}>{item.title}</button>)}
      </div>}
      <div className={chatStyles.surface}>
        <Suspense fallback={<ConversationSkeleton />}>
          <ChatConversation compact messages={chat.messages} busy={chat.busy} loading={chat.loading} historyError={chat.historyError} viewKey={chat.viewKey}
            onConfirm={confirm} onReload={chat.reload} onReuse={chat.media.addReference} onAnswer={answer} onRetryStep={retryStep}
            empty={<div className={chatStyles.empty}><SylvieIcon size={32} /><h2>What can I help you with?</h2></div>} />
        </Suspense>
        {chat.quotaReached && <p className={chatStyles.notice} role="status">Daily AI message limit reached. Planner requests and confirmations are still available.</p>}
        <ChatComposer key={chat.viewKey} resetKey={chat.viewKey} images={chat.media.images} onFilesAdded={chat.media.addFiles} onImageRemove={chat.media.remove}
          imageError={chat.media.error} uploading={chat.uploading} value={draft} onChange={setDraft} busy={chat.busy} disabled={chat.loading} onStop={chat.stop}
          placeholder="Ask Sylvie…" sendTitle="Send Message (Enter)" onSend={() => chat.submitDraft()}
          captureControls={<ChoicesMenu choices={chat.choices} disabled={chat.busy} />}
          header={<ComposerStatus choices={chat.choices} answering={chat.answering} onAnswerFreely={chat.answerFreely} disabled={chat.busy} />} />
      </div>
    </div>
  </div>;
}
