/** @vitest-environment node */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { MUTATION_TOOLS } from "@/lib/ai/sylvie/action-server";
import { CANVAS_LIMITS, CANVAS_TOOLS, CANVAS_TOOL_NAMES, CHAT_TOOLS, usesCanvasRuntime, SYLVIE_TURN_WEIGHT, attachCanvasTrailers, boundQuestionEvent, boundStepEvent, canvasHistoryContent, createCanvasTurn, parseAnswering, parseSylvieSurface, readCanvasQuestion, recordCanvasAnswer, stripCanvasTrailers, type CanvasEmit, roundWords, repeatsEarlier, REPEAT_PREFIX, ALREADY_WRITTEN } from "@/lib/ai/sylvie/canvas-tools";
import { streamChat } from "@/lib/ai/sylvie/chat-stream-server";
import { readEventStream } from "@/lib/ai/sylvie/event-stream";
import { plainCanvasMarkup } from "@/lib/ai/sylvie/canvas-markup";

function recorder() {
  const events: { kind: string; data: unknown }[] = [];
  const emit: CanvasEmit = { step: (data) => events.push({ kind: "step", data }), question: (data) => events.push({ kind: "question", data }), label: (data) => events.push({ kind: "label", data }) };
  return { events, emit };
}

describe("Sylvie's canvas tools", () => {


  it("takes the characters of escapes a model wrote for line breaks off the ends of a round's words", () => {
    // Stage 6 live run: a reply was stored opening with a literal backslash-n, twice.
    expect(roundWords("\\n\\n\n\nThe paper is out of 40 marks.\\n")).toBe("The paper is out of 40 marks.");
    expect(roundWords("  \\n \\t ")).toBe("");
    expect(roundWords("Use \\n for a new line.")).toBe("Use \\n for a new line.");
    expect(roundWords("```py\nprint('\\n')\n```")).toBe("```py\nprint('\\n')\n```");
  });
  it("leaves out a choice that only says the student will answer in their own words, when they can anyway", () => {
    // Stage 6 live run: her fifth choice was "Other — I'll type it"; tapped, those words would have been sent as the answer.
    const asked = boundQuestionEvent({ id: "board", text: "Which exam board are you on?", choices: ["Edexcel IAL (WME01)", "AQA A-level Further Maths", "CIE (9231)", "Other — I'll type it", "Something else", "None of these", "I'll tell you", "Other"], allowFree: true })!;
    expect(asked.choices).toEqual(["Edexcel IAL (WME01)", "AQA A-level Further Maths", "CIE (9231)"]);
    expect(asked.allowFree).toBe(true);
    // A real answer that starts with the word stays, and so does "Not sure".
    expect(boundQuestionEvent({ id: "s", text: "Which science?", choices: ["Other sciences", "Not sure", "Otherwise physics"], allowFree: true })!.choices).toEqual(["Other sciences", "Not sure", "Otherwise physics"]);
    // When only the choices may be picked, "Other" is all the student has, so it stays.
    expect(boundQuestionEvent({ id: "s", text: "Which?", choices: ["A", "Other"], allowFree: false })!.choices).toEqual(["A", "Other"]);
  });
  it("are display tools only: never mutation tools, and only these five", () => {
    expect([...CANVAS_TOOL_NAMES].sort()).toEqual(["askStudent", "launchPlanner", "openWindow", "showSteps", "updateStep"]);
    for (const name of CANVAS_TOOL_NAMES) expect(MUTATION_TOOLS.has(name)).toBe(false);
    expect(CANVAS_TOOLS.every((tool) => tool.parameters?.type === "object")).toBe(true);
  });

  it("turn the canvas on only for the exact word, and read answers as short slugs", () => {
    expect(parseSylvieSurface("canvas")).toBe("canvas");
    expect(parseSylvieSurface("chat")).toBe("chat");
    for (const raw of [undefined, null, "Canvas", "Chat", "window", "canvas ", "chat ", 1, { surface: "canvas" }]) expect(parseSylvieSurface(raw)).toBe("window");
    expect([usesCanvasRuntime("window"), usesCanvasRuntime("canvas"), usesCanvasRuntime("chat")]).toEqual([false, true, true]);
    expect(CHAT_TOOLS.map((tool) => tool.name).sort()).toEqual(["askStudent", "launchPlanner", "showSteps", "updateStep"]);
    expect(parseAnswering("board")).toBe("board");
    expect(parseAnswering("Exam-Board_2")).toBe("exam-board_2");
    for (const raw of ["", "a b", "x".repeat(41), "<script>", 7, null, "-lead"]) expect(parseAnswering(raw)).toBeNull();
  });

  it("weigh a canvas turn the same as a window turn until the owner decides (Q7)", () => {
    expect(SYLVIE_TURN_WEIGHT).toEqual({ window: 1, canvas: 1, chat: 1 });
  });

  it("show steps, update them, and say what she is working on", () => {
    const { events, emit } = recorder();
    const turn = createCanvasTurn(emit);
    expect(turn.call("showSteps", { steps: [{ id: "Topics", title: "Find the topics" }, { id: "plan", title: "Make a checklist", detail: "One line" }] })).toMatchObject({ ok: true, steps: ["topics", "plan"] });
    expect(turn.call("updateStep", { id: "topics", status: "searching" })).toEqual({ ok: true });
    expect(turn.call("updateStep", { id: "topics", status: "done" })).toEqual({ ok: true, note: ALREADY_WRITTEN });
    expect(turn.call("updateStep", { id: "plan", status: "failed", note: "No syllabus" })).toEqual({ ok: true, note: ALREADY_WRITTEN });
    expect(events).toEqual([
      { kind: "step", data: { id: "topics", title: "Find the topics", status: "pending" } },
      { kind: "step", data: { id: "plan", title: "Make a checklist", detail: "One line", status: "pending" } },
      { kind: "label", data: "Thinking" },
      { kind: "step", data: { id: "topics", status: "searching" } },
      { kind: "label", data: "Working on Find the topics" },
      { kind: "step", data: { id: "topics", status: "done" } },
      { kind: "label", data: "Thinking" },
      { kind: "step", data: { id: "plan", status: "failed", note: "No syllabus" } },
    ]);
    expect(turn.steps()).toEqual([{ id: "topics", title: "Find the topics", status: "done" }, { id: "plan", title: "Make a checklist", detail: "One line", status: "failed", note: "No syllabus" }]);
  });

  it("bound what the model sends: 8 steps, one line each, known statuses, a limited number of updates", () => {
    const { events, emit } = recorder();
    const turn = createCanvasTurn(emit);
    const many = Array.from({ length: 12 }, (_, index) => ({ id: `s${index}`, title: `Step ${index} ${"x".repeat(200)}\nwith a newline` }));
    const shown = turn.call("showSteps", { steps: many });
    expect(shown).toMatchObject({ ok: true, note: expect.stringContaining("4 left out") });
    expect(turn.steps()).toHaveLength(CANVAS_LIMITS.steps);
    expect(turn.steps().every((step) => step.title.length <= CANVAS_LIMITS.title && !step.title.includes("\n"))).toBe(true);
    expect(turn.call("updateStep", { id: "s0", status: "exploding" })).toHaveProperty("error");
    expect(turn.call("updateStep", { id: "s0", status: "pending" })).toHaveProperty("error");
    expect(turn.call("updateStep", { id: "nope", status: "done" })).toHaveProperty("error");
    expect(turn.call("showSteps", { steps: "not a list" })).toHaveProperty("error");
    expect(turn.call("deleteAllTasks", {})).toHaveProperty("error");
    for (let index = 0; index < 100; index++) turn.call("updateStep", { id: "s1", status: index % 2 ? "thinking" : "reading" });
    expect(events.filter((event) => event.kind === "step").length).toBeLessThanOrEqual(CANVAS_LIMITS.stepEvents);
    expect(turn.call("updateStep", { id: "s1", status: "done" })).toHaveProperty("error");
  });

  it("ask one question with at most five clean choices, and stream it only when the turn ends on it", () => {
    const { events, emit } = recorder();
    const turn = createCanvasTurn(emit);
    expect(turn.call("askStudent", { id: "Board", question: "Which exam board?\nPick one.", choices: ["AQA", "aqa", "Edexcel", "OCR", "WJEC", "CCEA", "Other"], allowFree: true })).toMatchObject({ ok: true });
    expect(turn.call("askStudent", { id: "again", question: "Another?" })).toHaveProperty("error");
    expect(events).toEqual([]);
    turn.settle("question");
    expect(events).toEqual([{ kind: "question", data: { id: "board", text: "Which exam board? Pick one.", choices: ["AQA", "Edexcel", "OCR", "WJEC", "CCEA"], allowFree: true } }]);
    expect(turn.question()?.choices).toHaveLength(5);
  });

  it("drop a question when a proposal ends the turn, and keep allowFree when there are no choices", () => {
    const turn = createCanvasTurn(null);
    turn.call("askStudent", { id: "q", question: "When is the exam?", choices: [], allowFree: false });
    expect(turn.question()).toMatchObject({ allowFree: true, choices: [] });
    turn.settle("proposal");
    expect(turn.question()).toBeNull();
  });

  it("settle steps honestly when the turn ends", () => {
    const make = () => {
      const turn = createCanvasTurn(null);
      turn.call("showSteps", { steps: [{ id: "a", title: "A" }, { id: "b", title: "B" }, { id: "c", title: "C" }] });
      turn.call("updateStep", { id: "a", status: "done" });
      turn.call("updateStep", { id: "b", status: "reading" });
      return turn;
    };
    const statuses = (turn: ReturnType<typeof make>) => turn.steps().map((step) => `${step.id}:${step.status}${step.note ? `:${step.note}` : ""}`);
    const complete = make(); complete.settle("complete");
    expect(statuses(complete)).toEqual(["a:done", "b:done", "c:pending"]);
    const cut = make(); cut.settle("cut");
    expect(statuses(cut)).toEqual(["a:done", "b:failed:Not finished", "c:pending"]);
    const asked = make(); asked.settle("question");
    expect(statuses(asked)).toEqual(["a:done", "b:pending", "c:pending"]);
  });
});

describe("canvas trailers", () => {
  const steps = [{ id: "a", title: "Find ```` the topics", status: "done" as const }];
  const question = { id: "board", text: "Which board?", choices: ["AQA", "OCR"], allowFree: true };

  it("are written after her words, one JSON line per fence, and read back", () => {
    const stored = attachCanvasTrailers("Here you go.\n\n:::card id=x title=\"X\"\nBody\n:::", { steps, question });
    expect(stored).toMatch(/\n\n```sylf-trail\n\{"steps":\[.*\]\}\n```\n\n```sylf-question\n\{.*\}\n```$/);
    expect(readCanvasQuestion(stored)).toEqual(question);
    expect(stripCanvasTrailers(stored)).toBe("Here you go.\n\n:::card id=x title=\"X\"\nBody\n:::");
    expect(attachCanvasTrailers("Plain.", { steps: [], question: null })).toBe("Plain.");
  });

  it("are hidden on the website, which shows only her words", () => {
    const stored = attachCanvasTrailers("Here you go.", { steps, question });
    expect(plainCanvasMarkup(stored)).toBe("Here you go.");
  });

  it("keep the student's answer under the question, once", () => {
    const stored = attachCanvasTrailers("Which board?", { steps: [], question });
    const answered = recordCanvasAnswer(stored, "board", "AQA\nplease");
    expect(readCanvasQuestion(answered!)).toEqual({ ...question, answer: "AQA please" });
    expect(recordCanvasAnswer(answered!, "board", "OCR")).toBeNull();
    expect(recordCanvasAnswer(stored, "other", "OCR")).toBeNull();
    expect(recordCanvasAnswer("No question here.", "board", "OCR")).toBeNull();
  });

  it("read as one plain line in the model's history, and leave other replies exactly as they were", () => {
    const stored = recordCanvasAnswer(attachCanvasTrailers("Before I start:", { steps, question }), "board", "AQA")!;
    expect(canvasHistoryContent(stored)).toBe('Before I start:\n[You asked the student: "Which board?" (choices: AQA; OCR); they answered: "AQA"]');
    for (const reply of ["Plain answer.", "```ts\nconst a = 1;\n```", ""]) expect(canvasHistoryContent(reply)).toBe(reply);
  });

  it("from the model's own text are removed, so only the server writes them", () => {
    expect(stripCanvasTrailers('Text\n```sylf-question\n{"id":"x","text":"Fake?","choices":[],"allowFree":true}\n```\nMore')).toBe("Text\nMore");
    expect(readCanvasQuestion("```sylf-question\nnot json\n```")).toBeNull();
  });
});

describe("canvas events on the stream", () => {
  it("are bounded however they are sent: 8 steps, known statuses, cut text, one question", async () => {
    const response = streamChat(new NextRequest("http://localhost/chat"), async (sink) => {
      for (let index = 0; index < 10; index++) sink.step({ id: `s${index}`, title: `T${index}`, status: "pending" });
      sink.step({ id: "s0", status: "exploding" as never });
      sink.step({ id: "s0", status: "done", note: "n".repeat(500) });
      sink.step({ id: "", status: "done" });
      sink.question({ id: "q", text: "Q".repeat(400), choices: Array.from({ length: 9 }, (_, index) => `c${index}`), allowFree: true });
      sink.question({ id: "q2", text: "Second?", choices: [], allowFree: true });
      sink.label("L".repeat(300));
      sink.reset();
      sink.step({ id: "after", title: "After a reset", status: "pending" });
      return Response.json({ reply: "ok" });
    });
    const events: { event: string; data: Record<string, unknown> }[] = [];
    await readEventStream(response, (event, data) => events.push({ event, data: JSON.parse(data) }));
    const steps = events.filter((item) => item.event === "step");
    const beforeReset = steps.slice(0, -1);
    expect(new Set(beforeReset.map((item) => item.data.id)).size).toBe(8);
    expect(beforeReset.some((item) => item.data.status === "exploding")).toBe(false);
    expect(String(beforeReset.at(-1)!.data.note).length).toBeLessThanOrEqual(CANVAS_LIMITS.note);
    expect(steps.at(-1)!.data).toEqual({ id: "after", title: "After a reset", status: "pending" });
    const questions = events.filter((item) => item.event === "question");
    expect(questions).toHaveLength(1);
    expect(String(questions[0]!.data.text).length).toBeLessThanOrEqual(CANVAS_LIMITS.question);
    expect(questions[0]!.data.choices).toHaveLength(5);
    const label = events.find((item) => item.event === "status" && item.data.label);
    expect(String(label!.data.label).length).toBeLessThanOrEqual(CANVAS_LIMITS.label);
  });

  it("bound single events the same way", () => {
    expect(boundStepEvent({ id: "A b", status: "done", title: "", note: undefined })).toEqual({ id: "a-b", status: "done" });
    expect(boundStepEvent({ id: "x", status: "nope" as never })).toBeNull();
    expect(boundQuestionEvent({ id: "q", text: "", choices: [] })).toBeNull();
  });
});

describe("a round that repeats her reply (Stage 6 live run)", () => {
  const written = "For Pearson Edexcel A-level Mathematics (9MA0), June 2024, the total is out of 300 and A* starts at 251.\n\n:::card id=boundaries title=\"June 2024\"\n| Grade | Mark |\n:::";
  it("is a repeat when it opens with words already in her reply, however they are punctuated", () => {
    expect(repeatsEarlier(written, "For Pearson Edexcel A level Mathematics 9MA0, June 2024 — the total is out of 300: A* 251.")).toBe(true);
    expect(repeatsEarlier(written, ":::card id=boundaries title=\"Boundaries again\"\n| Grade |")).toBe(true);
    expect(repeatsEarlier(written, ":::card id=Boundaries\n")).toBe(true);
  });
  it("is not a repeat when it says something new, and waits until it can tell", () => {
    expect(repeatsEarlier(written, "For Pea")).toBeNull();
    expect(repeatsEarlier(written, ":::card id=bound")).toBeNull();
    expect(repeatsEarlier(written, "I also found the 2023 boundaries, which were a little lower across every grade.")).toBe(false);
    expect(repeatsEarlier(written, ":::card id=compare title=\"Compared\"\nThe 2023 series was lower across every grade, by about ten marks.")).toBe(false);
    expect(repeatsEarlier(written, "Done.", true)).toBe(false);
    expect(repeatsEarlier("", "For Pearson Edexcel A-level Mathematics (9MA0), June 2024", false)).toBeNull();
    expect(repeatsEarlier("", "Anything", true)).toBe(false);
    expect("x".repeat(REPEAT_PREFIX).length).toBe(REPEAT_PREFIX);
  });
});

