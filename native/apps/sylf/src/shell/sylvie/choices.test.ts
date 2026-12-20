import { describe, expect, it, vi } from "vitest";

vi.mock("@sylf/native-platform", () => ({ nativePreferences: () => undefined }));
const { SKILL_LIMIT, THINKING_CHOICES, choicesSummary, createSkillChoices, createThinkingPreference } = await import("./choices");

const memory = (initial: Record<string, string> = {}) => {
  const values = new Map(Object.entries(initial));
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
};

describe("how hard Sylvie thinks, as a device preference", () => {
  it("starts on Instant, sends it with every message, and remembers a choice on the device", () => {
    const storage = memory();
    const preference = createThinkingPreference(storage);
    expect(preference.get()).toBe("instant");
    expect(preference.level()).toBe("instant");
    const heard = vi.fn();
    preference.subscribe(heard);
    preference.set("high");
    expect(preference.level()).toBe("high");
    expect(heard).toHaveBeenCalledTimes(1);
    expect(createThinkingPreference(storage).get()).toBe("high");
    preference.set("low");
    expect(createThinkingPreference(storage).level()).toBe("low");
  });

  it("starts an old Low, which did not think, on Instant, and keeps an old Medium or High", () => {
    expect(createThinkingPreference(memory({ "sylf.sylvie.thinking.v1": "low" })).get()).toBe("instant");
    for (const old of ["medium", "high"]) expect(createThinkingPreference(memory({ "sylf.sylvie.thinking.v1": old })).get()).toBe(old);
  });

  it("offers Instant, Low, Medium and High, with no Auto", () => {
    expect(THINKING_CHOICES.map((choice) => choice.value)).toEqual(["instant", "low", "medium", "high"]);
  });

  it("reads anything unknown, an old Auto, or a store that fails, as Instant", () => {
    expect(createThinkingPreference(memory({ "sylf.sylvie.thinking.v2": "max" })).get()).toBe("instant");
    expect(createThinkingPreference(memory({ "sylf.sylvie.thinking.v1": "auto" })).get()).toBe("instant");
    expect(createThinkingPreference({ getItem: () => { throw new Error("locked"); }, setItem: () => { throw new Error("locked"); } }).get()).toBe("instant");
    expect(createThinkingPreference(null).get()).toBe("instant");
    const preference = createThinkingPreference({ getItem: () => null, setItem: () => { throw new Error("full"); } });
    preference.set("medium");
    expect(preference.get()).toBe("medium");
    preference.set("extreme" as never);
    expect(preference.get()).toBe("medium");
  });
});

describe("what she should make, per conversation window", () => {
  it("stays on per window until cleared, toggles, and stops at the limit", () => {
    const skills = createSkillChoices();
    const empty = skills.get("w1");
    expect(empty).toEqual([]);
    expect(skills.get("w1")).toBe(empty);
    skills.toggle("w1", "diagram");
    skills.toggle("w1", "flashcards");
    expect(skills.get("w1")).toEqual(["diagram", "flashcards"]);
    expect(skills.get("w2")).toEqual([]);
    skills.toggle("w1", "diagram");
    expect(skills.get("w1")).toEqual(["flashcards"]);
    for (const skill of ["quiz", "table", "chart", "plot", "steps", "checklist"] as const) skills.toggle("w1", skill);
    expect(skills.get("w1")).toHaveLength(SKILL_LIMIT);
    skills.toggle("w1", "essay" as never);
    expect(skills.get("w1")).not.toContain("essay");
    skills.clear("w1");
    expect(skills.get("w1")).toEqual([]);
    expect(skills.get(null)).toEqual([]);
  });

  it("are summed up in a few words for the button", () => {
    expect(choicesSummary("instant", [])).toBeNull();
    expect(choicesSummary("high", [])).toBe("High");
    expect(choicesSummary("instant", ["diagram"])).toBe("Diagram");
    expect(choicesSummary("medium", ["plot", "quiz", "table"])).toBe("Graph +2 · Medium");
  });
});
