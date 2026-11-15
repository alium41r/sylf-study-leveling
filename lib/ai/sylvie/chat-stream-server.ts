import "server-only";
import type { NextRequest } from "next/server";
import { CANVAS_LIMITS, boundActionEvent, boundQuestionEvent, boundSourceEvent, boundStepEvent, oneLine, type ActionEvent, type QuestionEvent, type SourceEvent, type StepEvent } from "./canvas-tools";

export interface ChatStreamSink {
  signal: AbortSignal;
  delta: (text: string) => void;
  reset: () => void;
  session: (value: unknown) => void;
  status: (phase: "uploading" | "thinking") => void;
  /** Canvas surface only: a step she showed or updated. Bounded here again, whatever the caller sent. */
  step: (event: StepEvent) => void;
  /** Canvas surface only: the question her turn ended on. */
  question: (event: QuestionEvent) => void;
  /** Canvas surface only: what she is working on, in words ("Working on Find the topics"). Sent as a `status` event with a `label`. */
  label: (text: string) => void;
  /** Canvas surface only: a window she asked the app to bring forward (`openWindow`). Display only; the app checks it again. */
  action: (event: ActionEvent) => void;
  /** Canvas surface only: a page she found or read on the web (Stage 5). Display only; bounded here again, at most `sourceEvents` a stream. */
  source: (event: SourceEvent) => void;
}

/** Final result follows persistence AND telemetry settlement. JSON remains the default API contract. */
export function streamChat(request: NextRequest, run: (sink: ChatStreamSink) => Promise<Response>): Response {
  const cancelled = new AbortController();
  const signal = AbortSignal.any([request.signal, cancelled.signal]);
  const encoder = new TextEncoder();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: string, data: unknown) => {
        if (signal.aborted) return;
        try { controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { cancelled.abort(); }
      };
      // Canvas events are bounded per stream as well as per payload: at most 8 steps and a fixed number of step events, one question.
      const stepIds = new Set<string>();
      let stepEvents = 0;
      let asked = false;
      const step = (raw: StepEvent) => {
        const event = boundStepEvent(raw);
        if (!event || stepEvents >= CANVAS_LIMITS.stepEvents + CANVAS_LIMITS.steps) return;
        if (!stepIds.has(event.id)) {
          if (stepIds.size >= CANVAS_LIMITS.steps) return;
          stepIds.add(event.id);
        }
        stepEvents++;
        emit("step", event);
      };
      const question = (raw: QuestionEvent) => {
        const event = boundQuestionEvent({ id: raw?.id, text: raw?.text, choices: raw?.choices, allowFree: raw?.allowFree });
        if (!event || asked) return;
        asked = true;
        emit("question", event);
      };
      const label = (text: string) => { const words = oneLine(text, CANVAS_LIMITS.label); if (words) emit("status", { label: words }); };
      let actions = 0;
      const action = (raw: ActionEvent) => {
        const event = boundActionEvent(raw);
        if (!event || actions >= CANVAS_LIMITS.actions) return;
        actions++;
        emit("action", event);
      };
      let sources = 0;
      const source = (raw: SourceEvent) => {
        const event = boundSourceEvent(raw);
        if (!event || sources >= CANVAS_LIMITS.sourceEvents) return;
        sources++;
        emit("source", event);
      };
      // A fallback attempt starts the reply again: its steps, sources and question start again too. A window it already brought forward stays.
      const reset = () => { stepIds.clear(); stepEvents = 0; sources = 0; asked = false; emit("reset", {}); };
      emit("status", { message: "Thinking" });
      heartbeat = setInterval(() => emit("ping", {}), 15000);
      try {
        const response = await run({ signal, delta: text => emit("delta", { text }), reset, session: value => emit("session", value), status: phase => emit("status", { phase }), step, question, label, action, source });
        const data = await response.json();
        emit(response.ok ? "result" : "error", response.ok ? data : { status: response.status, ...data });
      } catch {
        emit("error", { status: 503, error: "Sylvie is temporarily unavailable. Please try again." });
      } finally { clearInterval(heartbeat); try { controller.close(); } catch {} }
    },
    cancel() { clearInterval(heartbeat); cancelled.abort(); },
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" } });
}
