import { describe, expect, it } from "vitest";
import { isPlanningRequest, preparePlannerHandoff, prepareStructuredPlannerHandoff, SylviePlannerHandoffSchema } from "@/lib/ai/sylvie/planner-bridge";
import { CHAT_TOOLS, createCanvasTurn, rescueLeakedQuestion } from "@/lib/ai/sylvie/canvas-tools";
import { readSylvieTrailers } from "@/lib/ai/sylvie/rich/trailers";

describe("Sylvie's Planner handoff", () => {
  it.each([
    "Create a study plan for my physics exam next week",
    "Help me prepare for finals",
    "How should I prepare for my exam?",
    "Make a roadmap for the whole chemistry course",
    "Rebalance my existing study plan",
    "Create three study tasks for tomorrow",
  ])("recognizes a planning request: %s", (message) => {
    expect(isPlanningRequest(message)).toBe(true);
  });

  it.each([
    "What is the Planner?",
    "How does exam planning work?",
    "Give me a very short introduction to Sylf",
    "What is my schedule today?",
    "Move my calculus quest to tomorrow",
    "Complete my physics task",
    "Explain photosynthesis",
    "Hello",
  ])("keeps ordinary conversations and single actions in chat: %s", (message) => {
    expect(isPlanningRequest(message)).toBe(false);
  });

  it("uses relevant user statements, excludes assistant claims and inferred preferences", () => {
    const handoff = preparePlannerHandoff({
      id: "handoff-test-123",
      message: "Please make the study plan",
      preferences: [
        { key: "study_time", value: "I have 4 hours a week", source: "user_stated" },
        { key: "study_time_inferred", value: "I have 30 hours a week", source: "inferred" },
        { key: "favorite_food", value: "I prefer noodles", source: "user_stated" },
      ],
      history: [
        { role: "user", content: "I cannot log in" },
        { role: "user", content: "My physics exam is next month" },
        { role: "assistant", content: "You are weak at all physics topics and need 30 hours a week" },
        { role: "user", content: "I cannot study Sundays" },
      ],
    });
    expect(handoff.mode).toBe("EXAM");
    expect(handoff.recent).toEqual([
      { role: "STUDENT", text: "I have 4 hours a week" },
      { role: "STUDENT", text: "My physics exam is next month" },
      { role: "STUDENT", text: "I cannot study Sundays" },
    ]);
    expect(handoff.request).toBe("Please make the study plan");
    expect(handoff).not.toHaveProperty("planId");
  });

  it("keeps follow-up planning context and does not invent an existing plan", () => {
    const history = [{ role: "user", content: "Make a study plan for my physics exam" }];
    expect(isPlanningRequest("Make it lighter", history)).toBe(true);
    const handoff = preparePlannerHandoff({ id: "handoff-test-234", message: "Make it lighter", history });
    expect(handoff.kind).toBe("REPLAN");
    expect(handoff.mode).toBe("EXAM");
    expect(handoff).not.toHaveProperty("planId");
  });

  it("keeps a morning or weekend preference with the exam facts stated before it", () => {
    const handoff = preparePlannerHandoff({ id: "morning-plan-123", message: "Make me a study plan", history: [
      { role: "user", content: "My maths exam is in two weeks" },
      { role: "user", content: "Only mornings work for me" },
    ] });
    expect(handoff.recent.map((turn) => turn.text)).toEqual(["My maths exam is in two weeks", "Only mornings work for me"]);
    expect(handoff.mode).toBe("EXAM");
  });

  it("bounds the transfer to the existing Planner context limits", () => {
    const handoff = preparePlannerHandoff({
      id: "handoff-test-345",
      message: "Make a study plan. ".repeat(200),
      history: Array.from({ length: 30 }, (_, index) => ({ role: "user", content: `Study chapter ${index}: ${"word ".repeat(100)}` })),
    });
    expect(handoff.request.length).toBe(600);
    expect(handoff.recent).toHaveLength(8);
    expect(handoff.recent.every((turn) => turn.text.length <= 300)).toBe(true);
    expect(handoff.recent.map((turn) => turn.text).join("").length).toBeLessThanOrEqual(2400);
    expect(SylviePlannerHandoffSchema.safeParse({ ...handoff, planId: "invented" }).success).toBe(false);
  });

  it("builds a validated structured handoff and exposes launchPlanner on the chat surface", () => {
    expect(CHAT_TOOLS.some((t) => t.name === "launchPlanner")).toBe(true);
    const turn = createCanvasTurn(null);
    const result = turn.call("launchPlanner", {
      title: "CIE A-Level Maths — first 3 chapters",
      preset: "course",
      due: "2027-01-20",
      minutesPerDay: 90,
      topics: "First 3 chapters",
      weak: "Functions",
      level: "CAIE A-Level 9709",
    });
    expect(result).toMatchObject({ ok: true });
    const launched = turn.plannerLaunch();
    expect(launched).toEqual({
      title: "CIE A-Level Maths — first 3 chapters",
      preset: "course",
      due: "2027-01-20",
      minutesPerDay: 90,
      topics: "First 3 chapters",
      weak: "Functions",
      level: "CAIE A-Level 9709",
      notes: null,
    });

    const handoff = prepareStructuredPlannerHandoff(launched!, { id: "chat-plan-001" });
    expect(handoff.autoGenerate).toBe(true);
    expect(handoff.mode).toBe("ROADMAP");
    expect(handoff.fields).toEqual(launched);
    expect(SylviePlannerHandoffSchema.safeParse(handoff).success).toBe(true);
  });

  it("rescues leaked [You asked the student: ...] plain text into an interactive question card", () => {
    const leaked =
      'When is your exam?\n[You asked the student: "When is your exam?" (choices: In 1 week, In 2 weeks, In 3 weeks, In a month, In 2 months)]';
    const rescued = rescueLeakedQuestion(leaked);
    expect(rescued.text).toBe("When is your exam?");
    expect(rescued.question).toEqual({
      id: "when-is-your",
      text: "When is your exam?",
      choices: ["In 1 week", "In 2 weeks", "In 3 weeks", "In a month", "In 2 months"],
      allowFree: true,
    });

    const trailers = readSylvieTrailers(leaked);
    expect(trailers.content).toBe("When is your exam?");
    expect(trailers.question?.choices).toEqual([
      "In 1 week",
      "In 2 weeks",
      "In 3 weeks",
      "In a month",
      "In 2 months",
    ]);
  });
});
