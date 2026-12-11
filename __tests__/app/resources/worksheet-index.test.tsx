import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorksheetIndex from "@/app/resources/components/WorksheetIndex";
import type { WorksheetIndexChapter } from "@/lib/resources/worksheets/views";

const index: WorksheetIndexChapter[] = [
  {
    name: "Matrices",
    page: 1,
    questions: [
      { number: "1", source: "9231/21/O/N/24 Q8(b) · 4 marks", page: 1, scheme: 4 },
      { number: "2", source: "9231/11/M/J/21 Q3 · 6 marks", page: 2, scheme: 5 },
    ],
  },
  { name: "Vectors", page: 3, questions: [{ number: "3", source: "9231/12/M/J/22 Q5 · 7 marks", page: 3, scheme: 6 }] },
];

afterEach(cleanup);

describe("Worksheet index drawer", () => {
  it("is shut until the handle is pressed, then opens with focus inside and closes on Escape with focus back on the handle", async () => {
    render(<WorksheetIndex index={index} page={0} goTo={() => undefined} />);
    const handle = screen.getByRole("button", { name: "Index" });
    expect(handle.getAttribute("aria-expanded")).toBe("false");
    const nav = document.getElementById(handle.getAttribute("aria-controls")!)!;
    expect(nav.hasAttribute("inert")).toBe(true);

    await act(async () => fireEvent.click(handle));
    expect(handle.getAttribute("aria-expanded")).toBe("true");
    expect(nav.hasAttribute("inert")).toBe(false);
    expect(nav.contains(document.activeElement)).toBe(true);

    await act(async () => fireEvent.keyDown(window, { key: "Escape" }));
    expect(handle.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(handle);
  });

  it("lists chapters with their questions and jumps to the page a question or its mark scheme starts on", async () => {
    const goTo = vi.fn();
    render(<WorksheetIndex index={index} page={0} goTo={goTo} />);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Index" })));
    expect(screen.getByRole("button", { name: "Vectors" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Question 2,/ }));
    expect(goTo).toHaveBeenLastCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "Mark scheme, question 3" }));
    expect(goTo).toHaveBeenLastCalledWith(5);
    fireEvent.click(screen.getByRole("button", { name: "Vectors" }));
    expect(goTo).toHaveBeenLastCalledWith(2);
  });

  it("marks the question in view, or the mark scheme when that is in view", () => {
    const { rerender } = render(<WorksheetIndex index={index} page={1} goTo={() => undefined} />);
    const current = () => Array.from(document.querySelectorAll("[aria-current]")).map((el) => el.getAttribute("aria-label"));
    expect(current()).toEqual([`Question 2, ${index[0].questions[1].source}`]);
    rerender(<WorksheetIndex index={index} page={4} goTo={() => undefined} />);
    expect(current()).toEqual(["Mark scheme, question 2"]);
    // Past the last heading, the last one stays marked.
    rerender(<WorksheetIndex index={index} page={8} goTo={() => undefined} />);
    expect(current()).toEqual(["Mark scheme, question 3"]);
  });
});
