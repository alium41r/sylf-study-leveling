import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReaderToolbar, { ReaderDock } from "@/app/components/pdf-reader/ReaderToolbar";
import { READER_START } from "@/app/components/pdf-reader/ink-tool-store";

afterEach(cleanup);
const base = { title: "Paper", tool: READER_START, onTool: vi.fn(), mode: "write" as const, onMode: vi.fn(), canUndo: false, canRedo: false, onUndo: vi.fn(), onRedo: vi.fn(), status: "saved" as const, selection: null };
const dock = { page: 2, pages: 12, zoom: 1 };

describe("ReaderDock", () => {
  it("lets the page number be cleared and retyped, jumping on Enter", () => {
    const onPage = vi.fn();
    render(<ReaderDock {...dock} onPage={onPage} />);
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
    render(<ReaderDock {...dock} onPage={onPage} />);
    const input = screen.getByLabelText("Page, of 12") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "99" } });
    fireEvent.blur(input);
    expect(onPage).not.toHaveBeenCalled();
    expect(input.value).toBe("3");
  });

  it("zooms with icons and fits width from the percentage", () => {
    const onZoomIn = vi.fn(), onFit = vi.fn();
    render(<ReaderDock {...dock} zoom={1.5} onPage={vi.fn()} onZoomIn={onZoomIn} onFit={onFit} />);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom 150%, fit width" }));
    expect(onZoomIn).toHaveBeenCalled();
    expect(onFit).toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Zoom out" }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("ReaderToolbar", () => {
  it("marks the tool in hand as pressed, as buttons any keyboard can use", () => {
    render(<ReaderToolbar {...base} />);
    expect(screen.getByRole("button", { name: "Highlighter" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Pen" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("shows no words on the bar: the title and save state are labels, not text", () => {
    const { container } = render(<ReaderToolbar {...base} onClose={vi.fn()} />);
    const header = container.querySelector("header")!;
    const visible = [...header.childNodes].filter((n) => !(n instanceof HTMLElement && n.classList.contains("sr-only")));
    expect(visible.map((n) => n.textContent).join("").trim()).toBe("");
    expect(screen.getByRole("status", { name: "Saved" })).toBeTruthy();
  });

  it("reads with the hand and goes back to writing when a tool is picked", () => {
    const onMode = vi.fn();
    const { rerender } = render(<ReaderToolbar {...base} onMode={onMode} />);
    fireEvent.click(screen.getByRole("button", { name: "Read" }));
    expect(onMode).toHaveBeenLastCalledWith("read");
    rerender(<ReaderToolbar {...base} mode="read" onMode={onMode} />);
    expect(screen.getByRole("button", { name: "Highlighter" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Pen" }));
    expect(onMode).toHaveBeenLastCalledWith("write");
  });

  it("keeps colour and width behind one dot", () => {
    const onTool = vi.fn();
    render(<ReaderToolbar {...base} onTool={onTool} />);
    expect(screen.queryByRole("button", { name: "Broad" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Colour and width" }));
    fireEvent.click(screen.getByRole("button", { name: "Broad" }));
    expect(onTool).toHaveBeenCalledWith(expect.objectContaining({ width: expect.any(Number) }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("button", { name: "Broad" })).toBeNull();
  });
});
