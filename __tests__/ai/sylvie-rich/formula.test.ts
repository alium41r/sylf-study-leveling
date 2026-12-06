import { describe, expect, it } from "vitest";
import { FORMULA_LIMITS, evaluateFormula, parseFormula } from "@/lib/ai/sylvie/rich/formula";

const value = (source: string, scope: Record<string, number> = {}, names?: string[]) => {
  const formula = parseFormula(source, names ?? ["x", ...Object.keys(scope).filter((name) => name !== "x")]);
  if (!formula) throw new Error(`refused: ${source}`);
  return evaluateFormula(formula, scope);
};

describe("a plot's formula", () => {
  it("works out + - * / ^ and brackets in the usual order", () => {
    expect(value("1 + 2 * 3")).toBe(7);
    expect(value("(1 + 2) * 3")).toBe(9);
    expect(value("2 ^ 3 ^ 2")).toBe(512);
    expect(value("-x^2", { x: 3 })).toBe(-9);
    expect(value("2^-1")).toBe(0.5);
    expect(value("10 / 4 - 1")).toBe(1.5);
    expect(value("x**2 − 1", { x: 2 })).toBe(3);
    expect(value("3 × 2 ÷ 4")).toBe(1.5);
  });

  it("knows x, pi, e, its sliders and a short list of functions", () => {
    expect(value("sin(pi/2)")).toBeCloseTo(1);
    expect(value("cos(0) + tan(0)")).toBe(1);
    expect(value("sqrt(16) + abs(-2)")).toBe(6);
    expect(value("log(1000) + ln(e) + exp(0)")).toBe(5);
    expect(value("π")).toBeCloseTo(Math.PI);
    expect(value("a*x^2 + b", { x: 2, a: 3, b: 1 })).toBe(13);
    expect(value("Sin(X)", { x: 0 })).toBe(0);
    expect(value("sqrt(3*8.314*x/M)", { x: 300, M: 0.028 })).toBeCloseTo(516.95, 1);
    expect(value("√(3*8.31*x/M)", { x: 300, M: 0.028 })).toBeCloseTo(516.82, 1);
    expect(value("M*x + m", { x: 2, M: 10, m: 3 })).toBe(23);
    expect(value("E*x", { x: 4, E: 2.5 })).toBe(10);
    expect(value("E^x", { x: 1 })).toBeCloseTo(Math.E);
    expect(value("M*x", { x: 3, m: 4 }, ["x", "m"])).toBe(12);
  });

  it("reads multiplication written without a sign", () => {
    expect(value("2x", { x: 4 })).toBe(8);
    expect(value("3sin(x)", { x: 0 })).toBe(0);
    expect(value("2(x+1)", { x: 1 })).toBe(4);
    expect(value("(x+1)(x-1)", { x: 3 })).toBe(8);
    expect(value("ax", { x: 2, a: 5 })).toBe(10);
    expect(value("2 -3")).toBe(-1);
    // An exponent is read as one, and e on its own is the constant.
    expect(value("1e5")).toBe(100_000);
    expect(value("2e")).toBeCloseTo(2 * Math.E);
    expect(value("2e^x", { x: 0 })).toBe(2);
  });

  it("refuses anything it does not know, and never runs the text", () => {
    for (const source of ["", "   ", "alert(1)", "x.constructor", "constructor", "__proto__", "x; 1", "Math.sin(x)", "y + 1", "sin x", "2 +", "(x", "x)", "x = 2", "`x`", "x > 1", "[1]", "x,1", "sinh(x)", "abc"]) {
      expect(parseFormula(source, ["x"])).toBeNull();
    }
    // A slider's name is known only when the plot declares it.
    expect(parseFormula("a*x", ["x"])).toBeNull();
    expect(parseFormula("a*x", ["x", "a"])).not.toBeNull();
  });

  it("refuses a formula that is too long, too big or too deep", () => {
    expect(parseFormula("x+".repeat(80) + "x")).toBeNull();
    expect(parseFormula("1+".repeat(70) + "1")).toBeNull();
    expect(parseFormula("(".repeat(20) + "x" + ")".repeat(20))).toBeNull();
    expect(parseFormula("(".repeat(5) + "x" + ")".repeat(5))).not.toBeNull();
    expect(parseFormula("x".padEnd(FORMULA_LIMITS.chars + 1, " "))).toBeNull();
  });

  it("gives undefined maths as not a number, for the plot to leave a gap", () => {
    expect(value("1/x", { x: 0 })).toBe(Infinity);
    expect(value("sqrt(x)", { x: -1 })).toBeNaN();
    expect(value("ln(x)", { x: -1 })).toBeNaN();
    expect(evaluateFormula(parseFormula("a + x", ["x", "a"])!, { x: 1 })).toBeNaN();
  });
});
