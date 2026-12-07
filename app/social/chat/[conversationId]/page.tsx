"use client";

import { use } from "react";
import { ChatThreadPanel } from "../../components/ChatThreadPanel";

export default function ModernChatPage({
  params,
}: {
  params: Promise<{ conversationId: string }>;
}) {
  const { conversationId } = use(params);
  return <ChatThreadPanel conversationId={conversationId} embedded={false} />;
}
