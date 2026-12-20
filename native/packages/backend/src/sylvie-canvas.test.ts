import { BackendError, describeFailure } from "./errors";
import { describe, expect, it } from "vitest";
import { sylvieQuestionSchema, sylvieSourceSchema, sylvieStepEventSchema } from "./contracts";
import type { BackendClient } from "./client";
import { createReads, refusalWords } from "./reads";
import { mergeSource, readSylvieTrailers } from "./sylvie-canvas";

const fence = (name: string, value: unknown) => ["```" + name, typeof value === "string" ? value : JSON.stringify(value), "```"].join("\n");

describe("Sylvie's canvas trailers", () => {
  it("leave a reply without them exactly as it was", () => {
    for (const content of ["Hello.", "```ts\nconst a = 1;\n```", "", ":::card id=x\nBody\n:::"]) expect(readSylvieTrailers(content)).toEqual({ content, steps: [], question: null, sources: [] });
  });

  it("are taken off her words and read back", () => {
    const content = ["Here is the plan.", "", fence("sylf-trail", { steps: [{ id: "topics", title: "Find the topics", status: "done" }, { id: "plan", title: "Make a plan", status: "failed", note: "Not finished" }] }), "", fence("sylf-question", { id: "board", text: "Which exam board?", choices: ["AQA", "OCR"], allowFree: true, answer: "AQA" })].join("\n");
    expect(readSylvieTrailers(content)).toEqual({
      content: "Here is the plan.",
      steps: [{ id: "topics", title: "Find the topics", status: "done" }, { id: "plan", title: "Make a plan", status: "failed", note: "Not finished" }],
      question: { id: "board", text: "Which exam board?", choices: ["AQA", "OCR"], allowFree: true, answer: "AQA" },
      sources: [],
    });
  });

  it("drop what does not check out: unknown statuses, steps past the limit, repeats, a broken question, broken JSON", () => {
    const steps = [{ id: "ok", title: "Fine", status: "done" }, { id: "bad", title: "Odd", status: "exploding" }, { id: "ok", title: "Again", status: "done" }, { id: "Up", title: "Uppercase id", status: "done" }, ...Array.from({ length: 10 }, (_, index) => ({ id: `s${index}`, title: `S${index}`, status: "pending" }))];
    const read = readSylvieTrailers(["Words.", fence("sylf-trail", { steps }), fence("sylf-question", { id: "q", text: "", choices: [], allowFree: true })].join("\n"));
    expect(read.content).toBe("Words.");
    expect(read.steps.map((step) => step.id)).toEqual(["ok", "s0", "s1", "s2", "s3"]);
    expect(read.question).toBeNull();
    expect(readSylvieTrailers(["Words.", fence("sylf-trail", "{not json")].join("\n"))).toEqual({ content: "Words.", steps: [], question: null, sources: [] });
    expect(readSylvieTrailers(fence("sylf-question", { id: "q", text: "Which?", choices: Array.from({ length: 6 }, (_, index) => `c${index}`), allowFree: true })).question).toBeNull();
  });

  it("read the pages she found and read (Stage 5): http(s) links only, read ones marked, every page of a step kept, at most 40 in all", () => {
    const sources = [
      { step: "syllabus", url: "https://cambridgeinternational.org/9231.pdf", site: "cambridgeinternational.org", title: "9231 syllabus", read: true },
      { step: "syllabus", url: "javascript:alert(1)", site: "x", title: "x" },
      { step: "syllabus", url: "https://ok.example/a", site: "ok.example", title: "Two\nlines" },
      { url: "https://loose.example/", site: "loose.example", title: "No step" },
      { step: "syllabus", url: "https://cambridgeinternational.org/9231.pdf", site: "cambridgeinternational.org", title: "9231 syllabus again" },
      ...Array.from({ length: 12 }, (_, index) => ({ step: "papers", url: `https://papers.example/${index}`, site: "papers.example", title: `Paper ${index}` })),
    ];
    const read = readSylvieTrailers(["Here is the plan.", fence("sylf-trail", { steps: [{ id: "syllabus", title: "Syllabus", status: "done" }] }), fence("sylf-sources", { sources })].join("\n\n"));
    expect(read.content).toBe("Here is the plan.");
    expect(read.sources.slice(0, 2)).toEqual([sources[0], sources[3]]);
    expect(read.sources.filter((source) => source.step === "papers")).toHaveLength(12);
    expect(read.sources).toHaveLength(14);
    const many = Array.from({ length: 45 }, (_, index) => ({ step: "papers", url: `https://papers.example/${index}`, site: "papers.example", title: `Paper ${index}` }));
    expect(readSylvieTrailers(["Words.", fence("sylf-sources", { sources: many })].join("\n\n")).sources).toHaveLength(40);
    expect(readSylvieTrailers(["Words.", fence("sylf-sources", { sources: "nope" })].join("\n")).sources).toEqual([]);
    // Found, then read: one source, marked read.
    const found = { step: "a", url: "https://x.example/", site: "x.example", title: "X" };
    expect(mergeSource(mergeSource([], found), { ...found, read: true })).toEqual([{ ...found, read: true }]);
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
    const sources: unknown[] = [];
    let lastAll: unknown[] = [];
    const done = await createReads(client).sendToSylvie("Hi", 4, { onDelta: () => undefined, onReset: () => undefined, onSession: () => undefined, onStep: (step) => steps.push(step), onQuestion: (question) => questions.push(question), onAction: (action) => actions.push(action), onSource: (source, all) => { sources.push(source); lastAll = all; } }, new AbortController().signal, options);
    return { done, steps, questions, actions, sources, all: lastAll, body: JSON.parse(String(sent[0]!.init.body)), timeoutMs: sent[0]!.init.timeoutMs };
  }
  const frame = (event: string, data: unknown) => `event: ${event}\ndata: ${typeof data === "string" ? data : JSON.stringify(data)}\n\n`;
  const result = frame("result", { reply: "Done.", sessionId: 4 });

  it("says a refusal in words, never by its code, and the day's allowance in the student's own time", async () => {
    // Stage 6 live run: the ask bar showed "DAILY_QUOTA_EXHAUSTED".
    // The reset the server sends is the student's own midnight, as an instant: said as "after midnight", or as a time when it is not midnight here.
    const midnight = new Date(2026, 10, 16, 0, 0, 0);
    const refused = await turn([frame("error", { status: 429, error: "DAILY_QUOTA_EXHAUSTED", limit: 10, used: 10, message: "Daily AI limit reached (10/10 prompts). Resets at midnight UTC.", resetsAt: midnight.toISOString() })]).catch((error: unknown) => error as BackendError);
    expect(refused).toBeInstanceOf(BackendError);
    expect((refused as BackendError).kind).toBe("rate-limited");
    expect((refused as BackendError).message).toBe("You've used today's messages to Sylvie (10 a day). More after midnight.");
    expect(refusalWords({ error: "DAILY_QUOTA_EXHAUSTED", limit: 10, resetsAt: new Date(2026, 10, 16, 5, 30, 0).toISOString() })).toMatch(/^You've used today's messages to Sylvie \(10 a day\)\. More at 0?5[:.]30/);
    expect((refused as BackendError).message).not.toMatch(/DAILY_QUOTA|UTC/);
    expect(refusalWords({ error: "DAILY_QUOTA_EXHAUSTED" })).toBe("You've used today's messages to Sylvie. More tomorrow.");
    // Another code falls back to the server's sentence; a sentence in `error` is used as it is; a 5xx never shows server text.
    expect(refusalWords({ error: "SOME_OTHER_CODE", message: "That file is too large." })).toBe("That file is too large.");
    expect(refusalWords({ error: "SOME_OTHER_CODE" })).toBeNull();
    expect(refusalWords({ error: "Attach up to 4 images at a time." })).toBe("Attach up to 4 images at a time.");
    // A refusal written for the student keeps its words and its kind (Stage 6 live run: "Sylf had a problem" for a missing picture).
    const picture = await turn([frame("error", { status: 400, error: "Attach the image you want to discuss. Older uploads can be attached again." })]).catch((error: unknown) => error as BackendError);
    expect((picture as BackendError).kind).toBe("invalid");
    expect(describeFailure(picture as BackendError)).toBe("Attach the image you want to discuss. Older uploads can be attached again.");
    const broken = await turn([frame("error", { status: 503, error: "upstream exploded: stack trace" })]).catch((error: unknown) => error as BackendError);
    expect((broken as BackendError).message).toBe("Sylvie could not answer just now. Try again shortly.");
  });

  it("sends what it always did for an ordinary turn, and waits as long as the server may take", async () => {
    const { body, timeoutMs } = await turn([result]);
    expect(body).toEqual({ message: "Hi", sessionId: 4 });
    expect(timeoutMs).toBe(245_000);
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

  it("passes on checked sources, and drops anything that is not an http(s) link or a short line", async () => {
    const { sources, all } = await turn([
      frame("source", { step: "syllabus", url: "https://cambridgeinternational.org/9231.pdf", site: "cambridgeinternational.org", title: "9231 syllabus" }),
      frame("source", { step: "syllabus", url: "https://cambridgeinternational.org/9231.pdf", site: "cambridgeinternational.org", title: "9231 syllabus", read: true }),
      frame("source", { url: "javascript:alert(document.cookie)", site: "evil", title: "Click" }),
      frame("source", { url: "data:text/html,<script>1</script>", site: "evil", title: "Click" }),
      frame("source", { url: "https://ok.example/", site: "ok.example", title: "x".repeat(121) }),
      frame("source", { url: "https://ok.example/", site: "ok.example", title: "Fine", read: "yes" }),
      frame("source", "{not json"),
      result,
    ], { surface: "canvas" });
    expect(sources).toEqual([
      { step: "syllabus", url: "https://cambridgeinternational.org/9231.pdf", site: "cambridgeinternational.org", title: "9231 syllabus" },
      { step: "syllabus", url: "https://cambridgeinternational.org/9231.pdf", site: "cambridgeinternational.org", title: "9231 syllabus", read: true },
    ]);
    // The turn's pages so far: a page found then read is one, marked read.
    expect(all).toEqual([{ step: "syllabus", url: "https://cambridgeinternational.org/9231.pdf", site: "cambridgeinternational.org", title: "9231 syllabus", read: true }]);
    expect(sylvieSourceSchema.safeParse({ url: "https://a.example/with space", site: "a", title: "A" }).success).toBe(false);
  });
});
