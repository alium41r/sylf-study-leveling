import { readEventStream } from "../sylvie/event-stream";

/** One piece of a streamed tool call, in the OpenAI-compatible format: the first piece of each `index` names it, the rest add argument text. */
interface ToolCallDelta { index?: number; id?: string; type?: string; function?: { name?: string; arguments?: string } }

export interface TextChunk {
  model?: string;
  system_fingerprint?: string|null;
  choices?: { delta?: { content?: string | null; reasoning_content?:string|null; tool_calls?: ToolCallDelta[] }; finish_reason?: string | null }[];
  usage?: unknown;
  x_groq?: { usage?: unknown; error?: string | null };
}

/** Only visible answer text is forwarded. Private reasoning/tool arguments never leave the provider boundary. */
export async function collectTextChunks(chunks: AsyncIterable<TextChunk>, onText: (text: string) => void) {
  let text = "", model: string | undefined, fingerprint:string|null|undefined, usage: Record<string, unknown> | undefined, finish: string | null = null;
  for await (const chunk of chunks) {
    if (chunk.x_groq?.error) throw new Error("Provider stream interrupted");
    model = chunk.model || model;
    if(chunk.system_fingerprint!==undefined)fingerprint=chunk.system_fingerprint;
    if (chunk.usage || chunk.x_groq?.usage) usage = (chunk.usage || chunk.x_groq?.usage) as Record<string, unknown>;
    const choice = chunk.choices?.[0];
    if (choice?.delta?.tool_calls?.length) throw new Error("Unexpected tool call in text stream");
    if (typeof choice?.delta?.content === "string") { text += choice.delta.content; onText(choice.delta.content); }
    finish = choice?.finish_reason || finish;
  }
  if (!finish) throw new Error("Provider stream interrupted");
  return { model, system_fingerprint:fingerprint, usage, choices: [{ message: { content: text, tool_calls: undefined, reasoning_content: undefined }, finish_reason: finish }] };
}

/** The provider reasoning channel is captured only by explicit opt-in callers,
 * never merged into answer text or default telemetry. */
export async function collectHttpTextStream(response: Response, onText: (text: string) => void, signal?: AbortSignal,onReasoning?:(text:string)=>void,idleTimeoutMs?:number) {
  let text = "", model: string | undefined, fingerprint:string|null|undefined, usage: Record<string, unknown> | undefined, finish: string | null = null, completed = false;
  let reasoning="";
  await readEventStream(response, (_event, data) => {
    if (data === "[DONE]") { completed = true; return; }
    const chunk = JSON.parse(data) as TextChunk;
    model = chunk.model || model;
    if(chunk.system_fingerprint!==undefined)fingerprint=chunk.system_fingerprint;
    if (chunk.usage) usage = chunk.usage as Record<string, unknown>;
    const choice = chunk.choices?.[0];
    if (choice?.delta?.tool_calls?.length) throw new Error("Unexpected tool call in text stream");
    if(onReasoning&&typeof choice?.delta?.reasoning_content==="string"){reasoning+=choice.delta.reasoning_content;onReasoning(choice.delta.reasoning_content);}
    if (typeof choice?.delta?.content === "string") { text += choice.delta.content; onText(choice.delta.content); }
    finish = choice?.finish_reason || finish;
  }, signal, idleTimeoutMs);
  if (!completed || !finish) throw new Error("Provider stream interrupted");
  return { model, system_fingerprint:fingerprint, usage, choices: [{ message: { content: text, tool_calls: undefined, reasoning_content:onReasoning&&reasoning.length>0?reasoning:undefined }, finish_reason: finish }] };
}

/**
 * A streamed turn that may end in tool calls (opt-in, for Sylvie's canvas surface): visible text is forwarded as it arrives, while tool calls
 * and DeepSeek's reasoning channel are collected whole and never forwarded, so tool arguments and private reasoning still never leave the
 * provider boundary. Returns the same shape as a non-streamed response, so the adapter's normal parsing (and tool continuity) applies.
 */
export async function collectHttpChatStream(response: Response, onText: (text: string) => void, signal?: AbortSignal, idleTimeoutMs?: number) {
  let text = "", reasoning = "", model: string | undefined, fingerprint: string | null | undefined, usage: Record<string, unknown> | undefined, finish: string | null = null, completed = false;
  const calls: { id?: string; type: string; function: { name: string; arguments: string } }[] = [];
  await readEventStream(response, (_event, data) => {
    if (data === "[DONE]") { completed = true; return; }
    const chunk = JSON.parse(data) as TextChunk;
    model = chunk.model || model;
    if (chunk.system_fingerprint !== undefined) fingerprint = chunk.system_fingerprint;
    if (chunk.usage) usage = chunk.usage as Record<string, unknown>;
    const choice = chunk.choices?.[0];
    for (const piece of choice?.delta?.tool_calls ?? []) {
      const index = typeof piece.index === "number" && piece.index >= 0 && piece.index < 64
        ? piece.index
        : (!piece.id && !piece.function?.name && calls.length > 0 ? calls.length - 1 : calls.length);
      const call = calls[index] ??= { type: "function", function: { name: "", arguments: "" } };
      if (piece.id) call.id = piece.id;
      if (piece.function?.name) call.function.name += piece.function.name;
      if (typeof piece.function?.arguments === "string") call.function.arguments += piece.function.arguments;
    }
    if (typeof choice?.delta?.reasoning_content === "string") reasoning += choice.delta.reasoning_content;
    if (typeof choice?.delta?.content === "string") { text += choice.delta.content; onText(choice.delta.content); }
    finish = choice?.finish_reason || finish;
  }, signal, idleTimeoutMs);
  if (!completed || !finish) throw new Error("Provider stream interrupted");
  const toolCalls = calls.filter((call) => call && call.function.name);
  return { model, system_fingerprint: fingerprint, usage, choices: [{ message: { content: text, tool_calls: toolCalls.length ? toolCalls : undefined, reasoning_content: reasoning || undefined }, finish_reason: finish }] };
}
