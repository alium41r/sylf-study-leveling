import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReaderToolbar from "@/app/components/pdf-reader/ReaderToolbar";
import { READER_START } from "@/app/components/pdf-reader/ink-tool-store";

afterEach(cleanup);
const base = { title: "Paper", tool: READER_START, onTool: vi.fn(), mode: "write" as const, onMode: vi.fn(), canUndo: false, canRedo: false, onUndo: vi.fn(), onRedo: vi.fn(), page: 2, pages: 12, zoom: 1, status: "saved" as const, selection: null };

describe("ReaderToolbar", () => {
  it("lets the page number be cleared and retyped, jumping on Enter", () => {
    const onPage = vi.fn();
    render(<ReaderToolbar {...base} onPage={onPage} />);
    const input = screen.getByLabelText("Page, of 12") as HTMLInputElement;
    expect(input.value).toBe("3");
    fireEvent.change(input, { target: { value: "" } });
    expect(input.value).toBe("");
    fireEvent.change(input, { target: { value: "11" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPage).toHaveBeenCalledWith(10);
  });

  it("ignores a page that does not exist and returns to the current one", () => {
    const onPage = vi.fn();
    render(<ReaderToolbar {...base} onPage={onPage} />);
    const input = screen.getByLabelText("Page, of 12") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "99" } });
    fireEvent.blur(input);
    expect(onPage).not.toHaveBeenCalled();
    expect(input.value).toBe("3");
  });

  it("marks the tool in hand as pressed, as buttons any keyboard can use", () => {
    render(<ReaderToolbar {...base} onPage={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Highlighter" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Pen" }).getAttribute("aria-pressed")).toBe("false");
  });
});
