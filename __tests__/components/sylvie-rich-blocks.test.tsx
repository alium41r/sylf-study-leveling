// Sylvie's interactive blocks on the website: flashcards, quizzes, graphs, diagrams and a whole reply with its steps, sources and question.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Flashcards } from "@/app/components/system/chat/rich/Flashcards";
import { Quiz } from "@/app/components/system/chat/rich/Quiz";
import { PlotBlock } from "@/app/components/system/chat/rich/PlotBlock";
import { SvgBlock } from "@/app/components/system/chat/rich/SvgBlock";
import { SylvieReply } from "@/app/components/system/chat/rich/SylvieReply";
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
});
