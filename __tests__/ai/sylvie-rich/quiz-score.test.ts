import { describe, expect, it } from "vitest";
import { choiceOrder, quizScore } from "@/lib/ai/sylvie/rich/quiz-score";

describe("the quiz's score line", () => {
  it("says how many questions are left, not how many there are", () => {
    expect(quizScore(0, 2, 3)).toBe("0 of 2 right so far (1 to answer)");
    expect(quizScore(1, 1, 5)).toBe("1 of 1 right so far (4 to answer)");
    expect(quizScore(2, 3, 3)).toBe("2 of 3 right");
  });
});

describe("the order of a question's choices", () => {
  it("shuffles them the same way every time, keeping every choice once", () => {
    const choices = ["13", "19", "169", "11"];
    const order = choiceOrder("Find |3i - 4j + 12k|.", choices);
    expect([...order].sort()).toEqual([0, 1, 2, 3]);
    expect(choiceOrder("Find |3i - 4j + 12k|.", choices)).toEqual(order);
    expect(choiceOrder("Only one", ["x"])).toEqual([0]);
  });
  it("does not leave the first choice first for most questions", () => {
    const firsts = Array.from({ length: 200 }, (_, index) => choiceOrder(`Question ${index}`, ["right", "b", "c", "d"])[0] === 0).filter(Boolean).length;
    expect(firsts).toBeGreaterThan(20);
    expect(firsts).toBeLessThan(90);
  });
});

