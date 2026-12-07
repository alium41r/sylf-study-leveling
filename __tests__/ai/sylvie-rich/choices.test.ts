// The composer's choices on the website (`lib/ai/sylvie/rich/choices.ts`).
import { describe, expect, it } from "vitest";
import { DEFAULT_THINKING, SKILL_CHOICES, SKILL_LIMIT, choicesSummary, readThinkingChoice, thinkingForRequest, toggleSkill } from "@/lib/ai/sylvie/rich/choices";
import { parseSylvieSkills } from "@/lib/ai/sylvie/turn-options";
import type { SylvieSkill } from "@/lib/ai/sylvie/turn-options";

describe("thinking", () => {
  it("defaults to Auto, which sends nothing, so the server's router decides as before", () => {
    expect(DEFAULT_THINKING).toBe("auto");
    expect(thinkingForRequest("auto")).toBeNull();
    for (const level of ["low", "medium", "high"] as const) expect(thinkingForRequest(level)).toBe(level);
  });

  it("reads a stored level, and Auto for anything else", () => {
    expect(readThinkingChoice("high")).toBe("high");
    for (const raw of [null, undefined, "", "max", "High", 3]) expect(readThinkingChoice(raw)).toBe("auto");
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
    expect(choicesSummary("auto", [])).toBeNull();
    expect(choicesSummary("high", [])).toBe("High");
    expect(choicesSummary("auto", ["plot"])).toBe("Graph");
    expect(choicesSummary("low", ["plot", "quiz", "table"])).toBe("Graph +2 · Low");
  });
});
