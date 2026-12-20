// The composer's choices on the website (`lib/ai/sylvie/rich/choices.ts`).
import { describe, expect, it } from "vitest";
import { DEFAULT_THINKING, SKILL_CHOICES, SKILL_LIMIT, THINKING_CHOICES, choicesSummary, readThinkingChoice, storedThinking, toggleSkill } from "@/lib/ai/sylvie/rich/choices";
import { parseSylvieSkills, parseSylvieThinking } from "@/lib/ai/sylvie/turn-options";
import type { SylvieSkill } from "@/lib/ai/sylvie/turn-options";

describe("thinking", () => {
  it("defaults to Instant, listed first, and offers only levels the server reads", () => {
    expect(DEFAULT_THINKING).toBe("instant");
    expect(THINKING_CHOICES.map((choice) => choice.value)).toEqual(["instant", "auto", "low", "medium", "high"]);
    for (const { value } of THINKING_CHOICES) expect(parseSylvieThinking(value)).toBe(value === "auto" ? null : value);
  });

  it("reads a stored level, and Instant for anything else", () => {
    expect(readThinkingChoice("high")).toBe("high");
    for (const raw of [null, undefined, "", "max", "High", 3]) expect(readThinkingChoice(raw)).toBe("instant");
  });

  it("starts an old Low or Auto on Instant, and keeps an old Medium or High", () => {
    const stored = (values: Record<string, string>) => storedThinking((key) => values[key]);
    for (const old of ["low", "auto", "max"]) expect(stored({ "sylf.sylvie.thinking.v1": old })).toBe("instant");
    for (const old of ["medium", "high"]) expect(stored({ "sylf.sylvie.thinking.v1": old })).toBe(old);
    expect(stored({ "sylf.sylvie.thinking.v1": "high", "sylf.sylvie.thinking.v2": "low" })).toBe("low");
  });
});

describe("what to include", () => {
  it("offers only names the server accepts", () => {
    const names = SKILL_CHOICES.map((choice) => choice.value);
    expect(parseSylvieSkills(names.slice(0, SKILL_LIMIT))).toEqual(names.slice(0, SKILL_LIMIT));
  });

  it("turns one on and off, and stops at the limit", () => {
    let skills: SylvieSkill[] = [];
    for (const choice of SKILL_CHOICES) skills = toggleSkill(skills, choice.value);
    expect(skills).toHaveLength(SKILL_LIMIT);
    expect(toggleSkill(skills, skills[0]!)).toHaveLength(SKILL_LIMIT - 1);
    expect(toggleSkill([], "essay" as SylvieSkill)).toEqual([]);
  });

  it("summarises the choices for the button", () => {
    expect(choicesSummary("instant", [])).toBeNull();
    expect(choicesSummary("high", [])).toBe("High");
    expect(choicesSummary("instant", ["plot"])).toBe("Graph");
    expect(choicesSummary("low", ["plot", "quiz", "table"])).toBe("Graph +2 · Low");
  });
});
