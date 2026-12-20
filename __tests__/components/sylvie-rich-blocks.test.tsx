// Sylvie's interactive blocks on the website: flashcards, quizzes, graphs, diagrams and a whole reply with its steps, sources and question.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Flashcards } from "@/app/components/system/chat/rich/Flashcards";
import { Quiz } from "@/app/components/system/chat/rich/Quiz";
import { PlotBlock } from "@/app/components/system/chat/rich/PlotBlock";
import { SvgBlock } from "@/app/components/system/chat/rich/SvgBlock";
import { SylvieReply } from "@/app/components/system/chat/rich/SylvieReply";
import { ChoicesMenu } from "@/app/components/system/chat/rich/ChoicesMenu";
import { parseFlashcards, parsePlot, parseQuiz } from "@/lib/ai/sylvie/rich/payloads";
import { sanitizeSvg } from "@/lib/ai/sylvie/rich/svg-sanitize";
import { attachCanvasTrailers } from "@/lib/ai/sylvie/canvas-tools";

beforeEach(() => {
  // jsdom lays nothing out: give every element a size so the graph draws.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 600, bottom: 320, width: 600, height: 320, toJSON: () => ({}) } as DOMRect);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Flashcards", () => {
  const cards = parseFlashcards('[{"front":"Unit of force","back":"The newton"},{"front":"Unit of energy","back":"The joule"}]')!;

  it("flips, requeues a card marked Again, and ends on a summary with the missed ones to study again", async () => {
    render(<Flashcards cards={cards} />);
    const card = () => screen.getAllByRole("button").find(button => button.getAttribute("tabindex") === "0" && button.className.includes("flashcard"))!;
    expect(await within(card()).findByText("Unit of force")).toBeInTheDocument();
    expect(screen.getByText("Card 1 of 2")).toBeInTheDocument();

    fireEvent.keyDown(card(), { key: " " });
    expect(card().className).toMatch(/flipped/);
    expect(screen.getByText("Showing the answer.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Again/ }));
    // The missed card goes to the end; the next one comes up unflipped.
    expect(card().className).not.toMatch(/flipped/);
    expect(await within(card()).findByText("Unit of energy")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show answer" }));
    fireEvent.click(screen.getByRole("button", { name: /Got it/ }));
    expect(screen.getByText("1 / 2 learned")).toBeInTheDocument();
    expect(await within(card()).findByText("Unit of force")).toBeInTheDocument();
    fireEvent.keyDown(card(), { key: "Enter" });
    fireEvent.keyDown(card(), { key: "2" });

    expect(screen.getByText("All 2 learned")).toBeInTheDocument();
    expect(screen.getByText("1 of 2 right first time · 1 needed another go.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Study the 1 missed" }));
    expect(screen.getByText("Card 1 of 1")).toBeInTheDocument();
    expect(await within(card()).findByText("Unit of force")).toBeInTheDocument();
  });

  it("moves with the arrows and lists the whole deck", async () => {
    render(<Flashcards cards={cards} />);
    const card = screen.getAllByRole("button").find(button => button.className.includes("flashcard"))!;
    fireEvent.keyDown(card, { key: "ArrowRight" });
    expect(screen.getByText("Card 2 of 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "See every card" }));
    expect(await screen.findByText("The joule")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});

describe("Quiz", () => {
  it("marks an answer, explains it and keeps the score", async () => {
    const questions = parseQuiz('[{"question":"2 + 2?","choices":["3","4"],"answer":1,"explain":"Two and two make four."},{"question":"3 + 3?","choices":["6","7"],"answer":0}]')!;
    render(<Quiz questions={questions} />);
    const first = screen.getByRole("group", { name: "Choices for question 1" });
    const right = (await within(first).findByText("4")).closest("button")!;
    fireEvent.click(right);
    expect(screen.getByText("Right.")).toBeInTheDocument();
    expect(await screen.findByText("Two and two make four.")).toBeInTheDocument();
    expect(within(first).getAllByRole("button").every(button => (button as HTMLButtonElement).disabled)).toBe(true);
    expect(screen.getByText("1 of 1 right so far (1 to answer)")).toBeInTheDocument();
    const second = screen.getByRole("group", { name: "Choices for question 2" });
    fireEvent.click((await within(second).findByText("7")).closest("button")!);
    expect(screen.getByText(/^Not quite\. The answer is [AB]\.$/)).toBeInTheDocument();
    expect(screen.getByText("1 of 2 right")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(screen.queryByText("Right.")).not.toBeInTheDocument();
  });

  it("gives separate quiz blocks unique verdict element IDs", async () => {
    const questions = parseQuiz('[{"question":"1 + 1?","choices":["2","3"],"answer":0}]')!;
    const { container } = render(<><Quiz questions={questions} /><Quiz questions={questions} /></>);
    const buttons = await screen.findAllByRole("button", { name: /2/ });
    fireEvent.click(buttons[0]!);
    fireEvent.click(buttons[1]!);
    const ids = [...container.querySelectorAll("p[role='status']")].map(el => el.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });
});

describe("PlotBlock", () => {
  const plot = parsePlot('{"title":"Parabola","x":[-4,4],"functions":[{"expr":"a*x^2-2","label":"f"}],"params":[{"name":"a","min":-2,"max":2,"value":1}],"points":[{"x":0,"y":-2,"label":"V"}]}')!;
  const range = () => /Showing x from (\S+) to (\S+),/.exec(screen.getByRole("img").getAttribute("aria-label")!)!.slice(1, 3).map(Number);

  it("draws its curves, zooms with the buttons, moves with the keyboard and resets", () => {
    const { container } = render(<PlotBlock plot={plot} />);
    expect(container.querySelectorAll("polyline").length).toBeGreaterThan(0);
    expect(screen.getByText("V")).toBeInTheDocument();
    const reset = screen.getByRole("button", { name: "Reset the view" });
    expect(reset).toBeDisabled();
    expect(range()).toEqual([-4, 4]);

    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    const [x0, x1] = range();
    expect(x1! - x0!).toBeCloseTo(6.4, 5);
    expect(reset).toBeEnabled();

    const graph = screen.getByLabelText(/Interactive graph/);
    fireEvent.keyDown(graph, { key: "ArrowRight" });
    expect(range()[0]).toBeCloseTo(x0! + 0.64, 5);
    fireEvent.keyDown(graph, { key: "0" });
    expect(range()).toEqual([-4, 4]);
    expect(reset).toBeDisabled();
  });

  it("changes the curve with its slider, and opens a large view that closes with Escape", () => {
    const { container } = render(<PlotBlock plot={plot} />);
    const before = container.querySelector("polyline")!.getAttribute("points");
    fireEvent.change(screen.getByRole("slider", { name: "Slider a" }), { target: { value: "2" } });
    expect(container.querySelector("polyline")!.getAttribute("points")).not.toBe(before);
    expect(screen.getByRole("slider", { name: "Slider a" }).getAttribute("aria-valuetext")).toMatch(/^a = 2(\.0+)?$/);

    const expand = screen.getByRole("button", { name: "Expand the graph" });
    act(() => { expand.focus(); fireEvent.click(expand); });
    const dialog = screen.getByRole("dialog", { name: "Graph: Parabola" });
    expect(within(dialog).getByRole("slider", { name: "Slider a" })).toBeInTheDocument();
    expect(screen.getAllByRole("slider")).toHaveLength(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(expand);
  });
});

describe("SvgBlock", () => {
  it("draws only the sanitized tree: no script, no handlers, ids kept to the drawing", () => {
    const svg = sanitizeSvg('<svg viewBox="0 0 100 50"><script>alert(1)</script><defs><marker id="arrow"><path d="M0 0 L5 5"/></marker></defs><rect width="10" height="10" fill="#fde68a" onclick="alert(1)"/><line x1="0" y1="0" x2="10" y2="10" stroke="navy" marker-end="url(#arrow)"/><text x="5" y="20">Force</text></svg>')!;
    const { container } = render(<SvgBlock svg={svg} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("[onclick]")).toBeNull();
    expect(container.innerHTML).not.toContain("alert");
    const marker = container.querySelector("marker")!;
    expect(marker.id).toMatch(/-arrow$/);
    expect(container.querySelector("line")!.getAttribute("marker-end")).toBe(`url(#${marker.id})`);
    expect(screen.getByRole("img", { name: "Diagram: Force" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand the diagram" })).toBeInTheDocument();
  });
});

describe("SylvieReply", () => {
  it("shows a stored reply's steps, sources and question, without its trailers, and answers with a choice", async () => {
    const content = attachCanvasTrailers("Here is what I found.", {
      steps: [{ id: "find", title: "Find the specification", status: "done" }],
      question: { id: "board", text: "Which exam board?", choices: ["AQA", "OCR"], allowFree: true },
      sources: [{ step: "find", url: "https://example.org/spec", site: "example.org", title: "The specification", read: true }],
    });
    const onAnswer = vi.fn();
    const { container } = render(<SylvieReply content={content} live={false} busy={false} questionOpen onAnswer={onAnswer} />);
    expect(screen.getByText("Find the specification")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /The specification/ })).toHaveAttribute("href", "https://example.org/spec");
    expect(screen.getByText("Which exam board?")).toBeInTheDocument();
    expect(await screen.findByText("Here is what I found.")).toBeInTheDocument();
    expect(container.textContent).not.toContain("sylf-");
    fireEvent.click(screen.getByRole("button", { name: "AQA" }));
    expect(onAnswer).toHaveBeenCalledWith("AQA");
  });

  it("shows an answered question as answered, with its choices gone", () => {
    const content = attachCanvasTrailers("Sure.", { steps: [], question: { id: "q", text: "Which?", choices: ["A", "B"], allowFree: false, answer: "B" }, sources: [] });
    render(<SylvieReply content={content} live={false} busy={false} questionOpen={false} />);
    expect(screen.getByText("You answered")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "A" })).not.toBeInTheDocument();
  });

  it("renders a real v_rms vs T plot fence with uppercase M slider as an interactive graph instead of raw code", () => {
    const content = 'Here it is.\n\n```plot\n{"title":"v_rms against T for an ideal gas","x":[0,1200],"y":[0,1400],"functions":[{"expr":"sqrt(3*8.314*x/M)","label":"v_rms = sqrt(3RT/M)"}],"params":[{"name":"M","min":0.02,"max":0.2,"value":0.028}],"points":[{"x":300,"y":517,"label":"N2 at 300 K: 517 m/s"}]}\n```';
    const { container } = render(<SylvieReply content={content} live={false} busy={false} questionOpen={false} />);
    expect(container.querySelector("pre")).toBeNull();
    expect(screen.getByText("v_rms against T for an ideal gas")).toBeInTheDocument();
    expect(screen.getByText("N2 at 300 K: 517 m/s")).toBeInTheDocument();
    const slider = screen.getByRole("slider", { name: "Slider M" });
    const before = container.querySelector("polyline")!.getAttribute("points");
    fireEvent.change(slider, { target: { value: "0.1" } });
    expect(container.querySelector("polyline")!.getAttribute("points")).not.toBe(before);
  });
});

describe("ChoicesMenu", () => {
  it("opens, clamps inside a narrow clipping ancestor, toggles skills/thinking, and closes on Escape", () => {
    const setThinking = vi.fn();
    const toggleSkill = vi.fn();
    const clearSkills = vi.fn();
    const { container } = render(
      <div style={{ overflowX: "hidden" }} data-testid="clip">
        <ChoicesMenu choices={{ thinking: "instant", setThinking, skills: ["plot"], toggleSkill, clearSkills }} />
      </div>
    );
    const clip = container.querySelector('[data-testid="clip"]') as HTMLElement;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this === clip) return { x: 100, y: 0, left: 100, top: 0, right: 420, bottom: 500, width: 320, height: 500, toJSON: () => ({}) } as DOMRect;
      if (this.getAttribute("role") === "dialog") return { x: 220, y: 200, left: 220, top: 200, right: 484, bottom: 380, width: 264, height: 180, toJSON: () => ({}) } as DOMRect;
      return { x: 0, y: 0, left: 0, top: 0, right: 600, bottom: 320, width: 600, height: 320, toJSON: () => ({}) } as DOMRect;
    });
    const trigger = screen.getByRole("button", { name: "Graph" });
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Sylvie options" });
    expect(dialog).toBeInTheDocument();
    // Panel right edge (484) exceeds clip right - 8 (412) by 72px, so it shifts left inside the window.
    expect(dialog.style.transform).toBe("translateX(-72px)");
    expect(screen.getByRole("radio", { name: "Instant" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("radio", { name: "Medium" }));
    expect(setThinking).toHaveBeenCalledWith("medium");
    fireEvent.click(screen.getByRole("button", { name: "Flashcards" }));
    expect(toggleSkill).toHaveBeenCalledWith("flashcards");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(clearSkills).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Sylvie options" })).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });
});
