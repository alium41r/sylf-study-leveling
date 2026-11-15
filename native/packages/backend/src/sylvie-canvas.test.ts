import { describe, expect, it } from "vitest";
import { sylvieQuestionSchema, sylvieStepEventSchema } from "./contracts";
import type { BackendClient } from "./client";
import { createReads } from "./reads";
import { readSylvieTrailers } from "./sylvie-canvas";

const fence = (name: string, value: unknown) => ["```" + name, typeof value === "string" ? value : JSON.stringify(value), "```"].join("\n");

describe("Sylvie's canvas trailers", () => {
  it("leave a reply without them exactly as it was", () => {
    for (const content of ["Hello.", "```ts\nconst a = 1;\n```", "", ":::card id=x\nBody\n:::"]) expect(readSylvieTrailers(content)).toEqual({ content, steps: [], question: null });
  });

  it("are taken off her words and read back", () => {
    const content = ["Here is the plan.", "", fence("sylf-trail", { steps: [{ id: "topics", title: "Find the topics", status: "done" }, { id: "plan", title: "Make a plan", status: "failed", note: "Not finished" }] }), "", fence("sylf-question", { id: "board", text: "Which exam board?", choices: ["AQA", "OCR"], allowFree: true, answer: "AQA" })].join("\n");
    expect(readSylvieTrailers(content)).toEqual({
      content: "Here is the plan.",
      steps: [{ id: "topics", title: "Find the topics", status: "done" }, { id: "plan", title: "Make a plan", status: "failed", note: "Not finished" }],
      question: { id: "board", text: "Which exam board?", choices: ["AQA", "OCR"], allowFree: true, answer: "AQA" },
    });
  });

  it("drop what does not check out: unknown statuses, steps past the limit, repeats, a broken question, broken JSON", () => {
    const steps = [{ id: "ok", title: "Fine", status: "done" }, { id: "bad", title: "Odd", status: "exploding" }, { id: "ok", title: "Again", status: "done" }, { id: "Up", title: "Uppercase id", status: "done" }, ...Array.from({ length: 10 }, (_, index) => ({ id: `s${index}`, title: `S${index}`, status: "pending" }))];
    const read = readSylvieTrailers(["Words.", fence("sylf-trail", { steps }), fence("sylf-question", { id: "q", text: "", choices: [], allowFree: true })].join("\n"));
    expect(read.content).toBe("Words.");
    expect(read.steps.map((step) => step.id)).toEqual(["ok", "s0", "s1", "s2", "s3"]);
    expect(read.question).toBeNull();
    expect(readSylvieTrailers(["Words.", fence("sylf-trail", "{not json")].join("\n"))).toEqual({ content: "Words.", steps: [], question: null });
    expect(readSylvieTrailers(fence("sylf-question", { id: "q", text: "Which?", choices: Array.from({ length: 6 }, (_, index) => `c${index}`), allowFree: true })).question).toBeNull();
  });

  it("check live events the same way", () => {
    expect(sylvieStepEventSchema.safeParse({ id: "topics", status: "searching" }).success).toBe(true);
    expect(sylvieStepEventSchema.safeParse({ id: "topics", status: "sleeping" }).success).toBe(false);
    expect(sylvieStepEventSchema.safeParse({ id: "topics", title: "x".repeat(81), status: "pending" }).success).toBe(false);
    expect(sylvieStepEventSchema.safeParse({ id: "topics", title: "two\nlines", status: "pending" }).success).toBe(false);
    expect(sylvieQuestionSchema.safeParse({ id: "q", text: "Which?", choices: ["a"], allowFree: "yes" }).success).toBe(false);
  });
});

describe("a turn sent to Sylvie", () => {
  async function turn(frames: string[], options?: Parameters<ReturnType<typeof createReads>["sendToSylvie"]>[4]) {
    const sent: { init: RequestInit & { timeoutMs?: number } }[] = [];
    const client = { stream: async (_path: string, init: RequestInit & { timeoutMs?: number }, onChunk: (text: string) => void) => { sent.push({ init }); for (const frame of frames) onChunk(frame); } } as unknown as BackendClient;
    const steps: unknown[] = [];
    const questions: unknown[] = [];
    const actions: unknown[] = [];
    const done = await createReads(client).sendToSylvie("Hi", 4, { onDelta: () => undefined, onReset: () => undefined, onSession: () => undefined, onStep: (step) => steps.push(step), onQuestion: (question) => questions.push(question), onAction: (action) => actions.push(action) }, new AbortController().signal, options);
    return { done, steps, questions, actions, body: JSON.parse(String(sent[0]!.init.body)), timeoutMs: sent[0]!.init.timeoutMs };
  }
  const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`;
  const result = frame("result", { reply: "Done.", sessionId: 4 });

  it("sends what it always did for an ordinary turn", async () => {
    const { body, timeoutMs } = await turn([result]);
    expect(body).toEqual({ message: "Hi", sessionId: 4 });
    expect(timeoutMs).toBeUndefined();
  });

  it("says it is on the canvas, and which question it answers, and waits as long as the server may take", async () => {
    const { body, timeoutMs } = await turn([result], { surface: "canvas", answering: "board" });
    expect(body).toEqual({ message: "Hi", sessionId: 4, surface: "canvas", answering: "board" });
    expect(timeoutMs).toBe(245_000);
  });

  it("passes on checked steps and questions, and drops the rest", async () => {
    const { steps, questions, done } = await turn([
      frame("step", { id: "topics", title: "Find the topics", status: "pending" }),
      frame("step", { id: "topics", status: "searching" }),
      frame("step", { id: "topics", status: "exploding" }),
      frame("step", { id: "BAD ID", status: "done" }),
      frame("step", "{not json"),
      frame("question", { id: "board", text: "Which board?", choices: ["AQA"], allowFree: true }),
      frame("question", { id: "board", text: "Which board?", choices: Array.from({ length: 6 }, (_, index) => `c${index}`), allowFree: true }),
      result,
    ], { surface: "canvas" });
    expect(steps).toEqual([{ id: "topics", title: "Find the topics", status: "pending" }, { id: "topics", status: "searching" }]);
    expect(questions).toEqual([{ id: "board", text: "Which board?", choices: ["AQA"], allowFree: true }]);
    expect(done.reply).toBe("Done.");
  });

  const workspace = { focused: "w2", windows: [{ id: "w2", tool: "pdfs" as const, title: "Paper 1", excerpt: "3 (a) A particle…", page: 4, documentId: "doc-pdf" }] };
  it("sends the student's windows only on a canvas turn, and only when there are some", async () => {
    expect((await turn([result], { workspace })).body).toEqual({ message: "Hi", sessionId: 4 });
    expect((await turn([result], { surface: "canvas", workspace: { focused: null, windows: [] } })).body).toEqual({ message: "Hi", sessionId: 4, surface: "canvas" });
    expect((await turn([result], { surface: "canvas", workspace })).body).toEqual({ message: "Hi", sessionId: 4, surface: "canvas", workspace });
  });

  it("passes on a checked window to bring forward, and drops anything else", async () => {
    const { actions } = await turn([
      frame("action", { kind: "openWindow", tool: "calculator", reason: "To check the arithmetic" }),
      frame("action", { kind: "openWindow", tool: "pdfs", documentId: "doc-pdf" }),
      frame("action", { kind: "openWindow", tool: "pdfs" }),
      frame("action", { kind: "openWindow", tool: "calculator", documentId: "doc-pdf" }),
      frame("action", { kind: "openWindow", tool: "sylvie" }),
      frame("action", { kind: "deleteNote", tool: "notes", documentId: "doc-pdf" }),
      frame("action", { kind: "openWindow", tool: "notes", documentId: "../../etc" }),
      result,
    ], { surface: "canvas" });
    expect(actions).toEqual([{ kind: "openWindow", tool: "calculator", reason: "To check the arithmetic" }, { kind: "openWindow", tool: "pdfs", documentId: "doc-pdf" }]);
  });
});
