// The web chat's messages as the canvas reads a thread. Pure; no React.
import type { ChatMessage } from "@/app/components/system/chat/useSylvieChat";
import type { ChatImage } from "@/lib/ai/sylvie/image-contract";
import { readSylvieTrailers } from "@/lib/ai/sylvie/rich/trailers";
import type { LiveTurn, ThreadMessage } from "./turns";

/** The web chat's messages as the canvas reads a thread: saved messages, and the reply still arriving as a live turn. */
export function toThread(messages: readonly ChatMessage[]): { saved: ThreadMessage[]; live: LiveTurn | null } {
  const last = messages[messages.length - 1];
  const arriving = !!last && last.role === "assistant" && (last.status === "pending" || last.status === "streaming");
  const settled = arriving ? messages.slice(0, -1) : messages;
  const asked = arriving ? settled[settled.length - 1] : undefined;
  const kept = asked && asked.role === "user" ? settled.slice(0, -1) : settled;
  const saved: ThreadMessage[] = [];
  for (const message of kept) {
    if (message.role === "user") { saved.push({ id: message.id, type: "USER", content: message.content, ...(message.attachments?.length ? { attachments: message.attachments as ChatImage[] } : {}) }); continue; }
    const trailers = readSylvieTrailers(message.content);
    const steps = message.steps ?? trailers.steps;
    const question = message.question !== undefined ? message.question : trailers.question;
    const sources = message.sources ?? trailers.sources;
    if (!trailers.content.trim() && !steps.length && !question) continue;
    saved.push({ id: message.id, type: "AI", content: trailers.content, ...(steps.length ? { steps } : {}), ...(question ? { question } : {}), ...(sources.length ? { sources } : {}) });
  }
  if (!arriving || !last) return { saved, live: null };
  const live: LiveTurn = { asked: asked && asked.role === "user" ? asked.content : "", text: readSylvieTrailers(last.content).content, working: true, status: last.label ?? null, steps: last.steps, question: last.question ?? null, sources: last.sources };
  return { saved, live };
}
