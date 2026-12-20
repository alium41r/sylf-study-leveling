import { describe, expect, it } from "vitest";
import type { BackendClient } from "./client";
import { createReads, sylvieChoices } from "./reads";

// Stage 6: the student's choices for a turn (how hard she thinks, what to make) go to the server only when chosen, inside the allowlists.
describe("the student's choices sent with a turn", () => {
  const picture = () => ({ uri: "page.png", name: "page.png", mimeType: "image/png", size: 1, blob: new Blob(["x"], { type: "image/png" }) });
  async function sent(options?: Parameters<ReturnType<typeof createReads>["sendToSylvie"]>[4]) {
    const requests: RequestInit[] = [];
    const client = { stream: async (_path: string, init: RequestInit, onChunk: (text: string) => void) => { requests.push(init); onChunk(`event: result\ndata: ${JSON.stringify({ reply: "Done.", sessionId: 4 })}\n\n`); } } as unknown as BackendClient;
    await createReads(client).sendToSylvie("Hi", 4, { onDelta: () => undefined, onReset: () => undefined, onSession: () => undefined }, new AbortController().signal, options);
    return requests[0]!.body;
  }

  it("keep only allowlisted choices, without repeats and at most six skills", () => {
    expect(sylvieChoices(null, null)).toEqual({});
    expect(sylvieChoices("auto", [])).toEqual({});
    expect(sylvieChoices("High", ["essay", 3])).toEqual({});
    expect(sylvieChoices("high", ["diagram", "diagram", "essay", "quiz"])).toEqual({ thinking: "high", skills: ["diagram", "quiz"] });
    expect(sylvieChoices(undefined, ["flashcards", "quiz", "diagram", "table", "chart", "checklist", "steps", "plot"]).skills).toHaveLength(6);
  });

  it("send nothing new when nothing is chosen, on either surface", async () => {
    expect(JSON.parse(String(await sent()))).toEqual({ message: "Hi", sessionId: 4 });
    expect(JSON.parse(String(await sent({ thinking: null, skills: [] })))).toEqual({ message: "Hi", sessionId: 4 });
    expect(JSON.parse(String(await sent({ surface: "canvas", skills: null })))).toEqual({ message: "Hi", sessionId: 4, surface: "canvas" });
  });

  it("send a chosen level and skills in JSON, and as form fields with a picture", async () => {
    expect(JSON.parse(String(await sent({ thinking: "medium", skills: ["diagram", "flashcards"] })))).toEqual({ message: "Hi", sessionId: 4, thinking: "medium", skills: ["diagram", "flashcards"] });
    expect(JSON.parse(String(await sent({ surface: "canvas", thinking: "instant" })))).toEqual({ message: "Hi", sessionId: 4, surface: "canvas", thinking: "instant" });
    const form = await sent({ thinking: "high", skills: ["plot", "steps"], images: [picture()] }) as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get("thinking")).toBe("high");
    expect(form.get("skills")).toBe("plot,steps");
    const plain = await sent({ images: [picture()] }) as FormData;
    expect(plain.get("thinking")).toBeNull();
    expect(plain.get("skills")).toBeNull();
  });
});
