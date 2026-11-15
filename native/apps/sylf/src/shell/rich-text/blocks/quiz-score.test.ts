import { describe, expect, it } from "vitest";
import { quizScore } from "./quiz-score";

describe("the quiz's score line", () => {
  it("says how many questions are left, not how many there are", () => {
    expect(quizScore(0, 2, 3)).toBe("0 of 2 right so far (1 to answer)");
    expect(quizScore(1, 1, 5)).toBe("1 of 1 right so far (4 to answer)");
    expect(quizScore(2, 3, 3)).toBe("2 of 3 right");
  });
});
