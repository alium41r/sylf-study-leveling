import { describe, expect, it } from "vitest";
import { PAYLOAD_LIMITS, latexSafeJson, parseChart, parseFlashcards, parsePayload, parsePlot, parseQuiz, parseSteps, sliderStep } from "@/lib/ai/sylvie/rich/payloads";
import { chartScale, formatValue } from "@/lib/ai/sylvie/rich/chart-scale";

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

describe("LaTeX in her JSON (Stage 6 live run)", () => {
  it("keeps a single backslash before a LaTeX command as a backslash, so a deck with formulas still flips", () => {
    const written = String.raw`[{"front":"Unit vector of $\mathbf{a}$?","back":"$\hat{\mathbf{a}} = \frac{\mathbf{a}}{|\mathbf{a}|}$, angle $\theta$, $\nabla$, $\beta$, $\rho$"}]`;
    expect(parseFlashcards(written)).toEqual([{ front: String.raw`Unit vector of $\mathbf{a}$?`, back: String.raw`$\hat{\mathbf{a}} = \frac{\mathbf{a}}{|\mathbf{a}|}$, angle $\theta$, $\nabla$, $\beta$, $\rho$` }]);
  });
  it("leaves real JSON escapes and double backslashes as JSON reads them", () => {
    expect(JSON.parse(latexSafeJson(String.raw`["a\nB", "tab\t1", "q\"", "\\frac", "é", "a\/b"]`))).toEqual(["a\nB", "tab\t1", 'q"', "\\frac", "é", "a/b"]);
    expect(latexSafeJson(String.raw`{"x": 1} \frac`)).toBe(String.raw`{"x": 1} \frac`);
  });
});

describe("worked steps and graphs (Stage 6)", () => {
  it("reads a worked example, with or without step titles, and its answer", () => {
    expect(parseSteps('{"title":"Find k","steps":[{"title":"Set up","body":"a·b = 0"},"Solve: 2 − 4k = 0"],"answer":"k = 0.5"}')).toEqual({
      title: "Find k", steps: [{ title: "Set up", body: "a·b = 0" }, { title: null, body: "Solve: 2 − 4k = 0" }], answer: "k = 0.5",
    });
    expect(parseSteps('[{"body":"one"}]')).toEqual({ title: null, steps: [{ title: null, body: "one" }], answer: null });
    expect(parseSteps("[]")).toBeNull();
    expect(parseSteps(JSON.stringify({ steps: Array.from({ length: PAYLOAD_LIMITS.steps.steps + 1 }, () => "x") }))).toBeNull();
    expect(parseSteps('{"steps":[{"title":5}]}')).not.toBeNull();
    expect(parseSteps('{"steps":[{}]}')).toBeNull();
  });
  it("reads graphs with sliders and points, and refuses anything it cannot work out safely", () => {
    const plot = parsePlot('{"title":"Parabola","x":[-5,5],"functions":[{"expr":"a*x^2-2","label":"y"}],"params":[{"name":"a","min":-3,"max":3,"value":1}],"points":[{"x":1,"y":-1,"label":"A"}]}')!;
    expect(plot).toMatchObject({ title: "Parabola", x: [-5, 5], y: null, params: [{ name: "a", min: -3, max: 3, value: 1, step: sliderStep(6) }], points: [{ x: 1, y: -1, label: "A" }] });
    expect(plot.functions[0]!.formula).toBeTruthy();
    expect(parsePlot('{"functions":["sin(x)"]}')!.x).toEqual([-10, 10]);
    for (const bad of ['{"functions":["alert(1)"]}', '{"functions":["x"],"params":[{"name":"x","min":0,"max":1}]}', '{"functions":["x"],"x":[5,1]}', '{"functions":[]}', '{"functions":["b*x"]}', "nonsense"]) expect(parsePlot(bad), bad).toBeNull();
    expect(parsePayload("plot", '{"functions":["x^2"]}')?.kind).toBe("plot");
    expect(parsePayload("steps", '["one"]')?.kind).toBe("steps");
  });

  it("reads uppercase physics sliders (M, E), longer labels, y= prefixes, and real captured payloads", () => {
    const focusVrms = '{"title":"v_rms against T for an ideal gas","x":[0,1200],"y":[0,1400],"functions":[{"expr":"sqrt(3*8.314*x/M)","label":"v_rms = sqrt(3RT/M)"}],"params":[{"name":"M","min":0.02,"max":0.2,"value":0.028}],"points":[{"x":300,"y":517,"label":"N2 at 300 K: 517 m/s"}]}';
    const parsedFocus = parsePlot(focusVrms);
    expect(parsedFocus).not.toBeNull();
    expect(parsedFocus!.params[0]).toMatchObject({ name: "M", min: 0.02, max: 0.2, value: 0.028 });
    const systemCrms = '{"title":"Root-mean-square speed against temperature","x":[0,700],"y":[0,3000],"functions":[{"expr":"sqrt(3*8.31*x/M)","label":"c_rms = √(3RT/M)"}],"params":[{"name":"M","min":0.002,"max":0.05,"value":0.028}],"points":[{"x":300,"y":517,"label":"N₂ at 300 K"}]}';
    expect(parsePlot(systemCrms)?.params[0]?.name).toBe("M");
    expect(parsePlot('{"x_label":"Temperature T (K)","y_label":"Root-mean-square speed (m/s)","functions":[{"expr":"y = M*x + m + E"}],"params":[{"name":"M","min":0,"max":5,"default":1},{"name":"m","min":0,"max":5,"value":2},{"name":"E","min":0,"max":5,"value":3}]}')?.xLabel).toBe("Temperature T (K)");
    for (const badParam of ["x", "X", "y", "Y", "e", "ab"]) {
      expect(parsePlot(JSON.stringify({ functions: ["x"], params: [{ name: badParam, min: 0, max: 1 }] })), badParam).toBeNull();
    }
    const longSteps = String.raw`{"title":"A ball is kicked at 25 m/s at 30° to the ground. Find the range, maximum height and flight time (ignore air resistance).","steps":[{"title":"Resolve","body":"$u_x = 25\cos30° = 21.7\\ \\text{m s}^{-1}$."}],"answer":"Range ≈ 55 m"}`;
    expect(parseSteps(longSteps)?.title).toContain("ignore air resistance");
    expect(parseFlashcards('{"flashcards":[{"front":"Line 1\nLine 2","back":"Answer"}]}')).toEqual([{ front: "Line 1\nLine 2", back: "Answer" }]);
    expect(parseQuiz('{"quiz":[{"question":"2+2?","options":["3","4"],"correctIndex":1}]}')).toEqual([{ question: "2+2?", choices: ["3", "4"], answer: 1, explain: null }]);
    expect(parseChart('{"type":"bar","unit":"kg m⁻³ × 10³","labels":["A"],"series":[{"name":"Density","data":[1.2]}]}')?.series[0]?.values).toEqual([1.2]);
    // Trailing commas remain invalid JSON (not silently repaired).
    expect(parseChart('{"type":"bar","labels":["A","B"],"series":[{"values":[1,2,]}]}')).toBeNull();
  });
});

