"use client";

import { useCallback } from "react";
import { SylvieIcon } from "@/app/components/icons";
import type { QuotaInfo } from "@/app/components/system/quota-types";
import type { SystemChatSession } from "./SessionSidebar";
import ChatComposer from "@/app/components/system/chat/ChatComposer";
import { ImageDropOverlay, useImageDrop } from "@/app/components/system/chat/ImageDrop";
import ChatConversation from "@/app/components/system/chat/ChatConversation";
import { useSylvieChat } from "@/app/components/system/chat/useSylvieChat";
import { ChoicesMenu, ComposerStatus } from "@/app/components/system/chat/rich/ChoicesMenu";
import { SimpleSwap, useSuperSimple } from "@/app/components/super-simple";
import type { SylviePlannerHandoff } from "@/lib/ai/sylvie/planner-bridge";
import styles from "@/app/components/system/chat/Chat.module.css";

interface ConversationPanelProps {
  sessionId: number | null; sessionTitle: string; chatQuota: QuotaInfo | null;
  modelPref: "auto" | "deepseek" | "gemini" | "groq"; isDevMode: boolean;
  onSessionCreated: (session: SystemChatSession) => void; onQuotaRefresh: () => void; onOpenPlanner: () => void;
  onPlannerHandoff?: (handoff: SylviePlannerHandoff) => void;
}
const starters = [
  ["Explain a concept", "Help me understand a concept with a clear explanation and an example."],
  ["Plan my week", "Help me make a study plan."],
  ["Quiz me", "Help me practice with an active recall quiz."],
  ["Review my routine", "Help me review my study routine and improve my focus."],
];

export default function ConversationPanel({ sessionId, chatQuota, modelPref, isDevMode, onSessionCreated, onQuotaRefresh, onPlannerHandoff }: ConversationPanelProps) {
  const { simple } = useSuperSimple();
  const chat = useSylvieChat({ sessionId, modelPreference: modelPref, multipart: true, pageContext: { path: "/system" }, onQuotaRefresh, rich: true,
    onPlannerHandoff,
    onSession: value => { if (value.session) onSessionCreated(value.session as SystemChatSession); } });
  const { send: sendChat } = chat;
  const confirm = useCallback((token: string) => { void sendChat("Confirm change", null, token); }, [sendChat]);
  const answer = useCallback((choice: string) => { void sendChat(choice, null, undefined, { asAnswer: true }); }, [sendChat]);
  const retryStep = useCallback((title: string) => { void sendChat(`Retry the step "${title}"`); }, [sendChat]);
  const { draft: input, setDraft: setInput } = chat;
  const exhausted = chat.quotaReached || (chatQuota && !chatQuota.unlimited && chatQuota.remaining === 0);
  const drop = useImageDrop(chat.media.addFiles, !chat.busy && !chat.loading);
  return <div className={styles.surface} {...drop.dropProps}>
    <ImageDropOverlay visible={drop.dragging} />
    <ChatConversation messages={chat.messages} busy={chat.busy} loading={chat.loading} historyError={chat.historyError} viewKey={chat.viewKey}
      onConfirm={confirm} onReload={chat.reload} onReuse={chat.media.addReference} showModels={isDevMode} onAnswer={answer} onRetryStep={retryStep}
      empty={<div className={styles.empty}><SylvieIcon size={38} /><h2><SimpleSwap simple={<>Ask anything</>}>What can I help you with?</SimpleSwap></h2>
        {!simple && <div className={styles.suggestions}>{starters.map(([label, prompt]) => <button key={label} type="button" onClick={() => setInput(prompt)}>{label}</button>)}</div>}
      </div>} />
    {exhausted && <p className={styles.notice} role="status"><strong>Daily AI message limit reached</strong><span>Planner requests and confirmations are still available.</span></p>}
    <ChatComposer key={chat.viewKey} resetKey={chat.viewKey} value={input} onChange={setInput} onSend={() => chat.submitDraft()} onStop={chat.stop} busy={chat.busy} disabled={chat.loading}
      images={chat.media.images} onFilesAdded={chat.media.addFiles} onImageRemove={chat.media.remove} imageError={chat.media.error} uploading={chat.uploading} sendLabel="Send"
      captureControls={<ChoicesMenu choices={chat.choices} disabled={chat.busy} />}
      header={<ComposerStatus choices={chat.choices} answering={chat.answering} onAnswerFreely={chat.answerFreely} disabled={chat.busy} />} footer={chatQuota && <span>{chatQuota.unlimited ? "Unlimited messages" : `${chatQuota.remaining ?? "–"} messages left`}</span>} />
  </div>;
}
