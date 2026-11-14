import { describe, expect, it } from "vitest";
import { PAYLOAD_LIMITS, parseChart, parseFlashcards, parsePayload, parseQuiz } from "./payloads";
import { chartScale, formatValue } from "./blocks/chart-scale";

describe("parseChart", () => {
  it("reads a bar or line chart", () => {
    expect(parseChart(JSON.stringify({ type: "bar", title: "Hours", unit: "h", labels: ["Mon", "Tue"], series: [{ name: "Study", values: [2, 3.5] }] })))
      .toEqual({ type: "bar", title: "Hours", unit: "h", labels: ["Mon", "Tue"], series: [{ name: "Study", values: [2, 3.5] }] });
    expect(parseChart(JSON.stringify({ type: "line", labels: [1, 2], series: [{ values: [0, -4] }] })))
      .toEqual({ type: "line", title: null, unit: null, labels: ["1", "2"], series: [{ name: "Series 1", values: [0, -4] }] });
  });
  it("refuses anything outside the shape", () => {
    const good = { type: "bar", labels: ["a", "b"], series: [{ name: "s", values: [1, 2] }] };
    for (const bad of [
      { ...good, type: "pie" }, { ...good, labels: [] }, { ...good, labels: ["a", { x: 1 }] }, { ...good, series: [] },
      { ...good, series: [{ name: "s", values: [1] }] }, { ...good, series: [{ name: "s", values: [1, "2"] }] }, { ...good, series: [{ name: "s", values: [1, 1e13] }] },
      { ...good, labels: Array.from({ length: PAYLOAD_LIMITS.chart.labels + 1 }, (_, index) => String(index)) },
      { ...good, series: Array.from({ length: PAYLOAD_LIMITS.chart.series + 1 }, () => ({ name: "s", values: [1, 2] })) },
      { ...good, title: "x".repeat(PAYLOAD_LIMITS.chart.title + 1) }, [good],
    ]) expect(parseChart(JSON.stringify(bad)), JSON.stringify(bad).slice(0, 80)).toBeNull();
    expect(parseChart("{ not json")).toBeNull();
    expect(parseChart(`{"type":"bar","labels":["a"],"series":[{"values":[NaN]}]}`)).toBeNull();
    expect(parseChart(" ".repeat(PAYLOAD_LIMITS.json + 1))).toBeNull();
  });
});

describe("parseFlashcards", () => {
  it("reads a list, or a list under cards", () => {
    expect(parseFlashcards(`[{"front":"F = ?","back":"$ma$"}]`)).toEqual([{ front: "F = ?", back: "$ma$" }]);
    expect(parseFlashcards(`{"cards":[{"front":"a","back":"b"}]}`)).toEqual([{ front: "a", back: "b" }]);
  });
  it("refuses empty, oversized or misshapen cards", () => {
    for (const bad of [`[]`, `[{"front":"a"}]`, `[{"front":"","back":"b"}]`, `[{"front":"a","back":{"x":1}}]`, `["a"]`, `{"front":"a","back":"b"}`,
      JSON.stringify([{ front: "a", back: "b".repeat(PAYLOAD_LIMITS.flashcards.back + 1) }]),
      JSON.stringify(Array.from({ length: PAYLOAD_LIMITS.flashcards.cards + 1 }, () => ({ front: "a", back: "b" })))]) expect(parseFlashcards(bad), bad.slice(0, 60)).toBeNull();
  });
});

describe("parseQuiz", () => {
  it("reads choices with the answer as text, index or letter, and free answers", () => {
    const quiz = parseQuiz(JSON.stringify([
      { question: "2 + 2?", choices: ["3", "4"], answer: "4", explain: "Add." },
      { question: "Capital of France?", choices: ["Paris", "Rome", "Oslo"], answer: 0 },
      { question: "Which is a vector?", choices: ["Mass", "Velocity"], answer: "B" },
      { question: "Pick one", choices: ["x", "y", "z"], answer: "c) z" },
      { question: "State Newton's second law.", answer: "$F = ma$", explanation: "Force equals mass times acceleration." },
    ]));
    expect(quiz).toEqual([
      { question: "2 + 2?", choices: ["3", "4"], answer: 1, explain: "Add." },
      { question: "Capital of France?", choices: ["Paris", "Rome", "Oslo"], answer: 0, explain: null },
      { question: "Which is a vector?", choices: ["Mass", "Velocity"], answer: 1, explain: null },
      { question: "Pick one", choices: ["x", "y", "z"], answer: 2, explain: null },
      { question: "State Newton's second law.", choices: null, answer: "$F = ma$", explain: "Force equals mass times acceleration." },
    ]);
  });
  it("asks without choices rather than marking a wrong choice right", () => {
    expect(parseQuiz(`[{"question":"q","choices":["a","b"],"answer":"c"}]`)).toEqual([{ question: "q", choices: null, answer: "c", explain: null }]);
    expect(parseQuiz(`[{"question":"q","choices":["a","b"],"answer":7}]`)).toEqual([{ question: "q", choices: null, answer: "7", explain: null }]);
  });
  it("refuses questions without an answer, too many choices or too many questions", () => {
    for (const bad of [`[{"question":"q"}]`, `[{"answer":"a"}]`, `[{"question":"q","choices":["a"],"answer":"a"}]`, `[{"question":"q","choices":"ab","answer":"a"}]`,
      JSON.stringify([{ question: "q", choices: ["a", "b", "c", "d", "e", "f", "g"], answer: "a" }]),
      JSON.stringify(Array.from({ length: PAYLOAD_LIMITS.quiz.questions + 1 }, () => ({ question: "q", answer: "a" })))]) expect(parseQuiz(bad), bad.slice(0, 60)).toBeNull();
  });
});

describe("parsePayload", () => {
  it("routes each kind and never throws", () => {
    expect(parsePayload("svg", "<svg/>")?.kind).toBe("svg");
    expect(parsePayload("svg", "<script/>")).toBeNull();
    expect(parsePayload("chart", "null")).toBeNull();
    expect(parsePayload("flashcards", "{")).toBeNull();
    expect(parsePayload("quiz", `"just a string"`)).toBeNull();
  });
});

describe("chart arithmetic", () => {
  it("rounds limits to a tidy step and always includes zero", () => {
    expect(chartScale([2, 3.5, 7])).toEqual({ low: 0, high: 8, step: 2 });
    expect(chartScale([-3, 4])).toEqual({ low: -4, high: 4, step: 2 });
    expect(chartScale([0, 0])).toEqual({ low: 0, high: 1, step: 0.25 });
    expect(chartScale([120, 980])).toEqual({ low: 0, high: 1000, step: 250 });
  });
  it("writes values short", () => {
    expect([formatValue(2), formatValue(2.5), formatValue(0.125), formatValue(150), formatValue(12_500), formatValue(3_400_000), formatValue(-2_000_000_000)]).toEqual(["2", "2.5", "0.13", "150", "12.5k", "3.4M", "-2B"]);
  });
});
