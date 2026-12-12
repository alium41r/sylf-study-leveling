import { describe, it, expect } from "vitest";
import { parseQuestionReference as parse, referenceLabel, referenceShortName } from "@/lib/resources/question-reference";

describe("parseQuestionReference", () => {
  it.each([
    ["can you help me solve question 2", 2, []],
    ["help with question 2.", 2, []],
    ["Q2 please", 2, []],
    ["q 3 b ii", 3, ["b", "ii"]],
    ["how do I do 2(b)", 2, ["b"]],
    ["stuck on 4(c)(iii) here", 4, ["c", "iii"]],
    ["number 4?", 4, []],
    ["question 5a", 5, ["a"]],
    ["Question 12 (b)", 12, ["b"]],
    ["explain question 3 and then 4", 3, []],
    ["question 6 a", 6, ["a"]],
    ["question 6 a bit confusing", 6, []],
  ])("reads %j", (message, number, parts) => {
    const ref = parse(message)!;
    expect(ref.number).toBe(number);
    expect(ref.parts).toEqual(parts);
  });

  it("points at what is open for 'this question' and 'part (c)'", () => {
    expect(parse("I don't get this question")).toEqual({ number: null, parts: [], here: true });
    expect(parse("what is this page about")?.here).toBe(true);
    expect(parse("help with part (c)")).toEqual({ number: null, parts: ["c"], here: false });
    expect(parse("part c ii")).toEqual({ number: null, parts: ["c", "ii"], here: false });
  });

  it("names nothing for ordinary messages", () => {
    for (const m of ["explain circular motion", "what's 2.5 times 4", "I got 3 marks", "quiz me", "part of the answer", "a question about forces", ""]) expect(parse(m)).toBeNull();
  });

  it("labels the way the question bank does", () => {
    expect(referenceLabel(parse("q3 b ii")!)).toBe("3(b)(ii)");
    expect(referenceLabel(parse("question 2")!)).toBe("2");
    expect(referenceLabel(parse("this question")!)).toBeNull();
    expect(referenceShortName(parse("2(b)")!)).toBe("Q2(b)");
  });
});
