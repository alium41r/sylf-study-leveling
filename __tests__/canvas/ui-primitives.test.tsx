// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { GLYPH_NAMES, Icon, IconButton, Text } from "@/app/canvas/components/ui";

describe("canvas ui primitives", () => {
  it("renders every glyph with the 20 grid viewBox", () => {
    expect(GLYPH_NAMES.length).toBeGreaterThan(100);
    for (const name of GLYPH_NAMES) {
      const { container, unmount } = render(<Icon name={name} />);
      const svg = container.querySelector("svg");
      expect(svg?.getAttribute("viewBox")).toBe("0 0 20 20");
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
      unmount();
    }
  });

  it("exposes a title when given and lights the mark when active", () => {
    const { container } = render(<Icon name="notes" title="Notes" active />);
    expect(screen.getByRole("img", { name: "Notes" })).toBeTruthy();
    expect(container.querySelector("rect")?.getAttribute("fill")).toContain("--aloft-accent-mote");
  });

  it("IconButton has an aria-label and fires onClick", () => {
    const onClick = vi.fn();
    render(<IconButton icon="close" label="Close window" onClick={onClick} />);
    const button = screen.getByRole("button", { name: "Close window" });
    expect(button.getAttribute("title")).toBe("Close window");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("Text maps variants and tones to distinct classes", () => {
    const { container } = render(<><Text variant="title">a</Text><Text variant="micro" tone="soft">b</Text></>);
    const [a, b] = Array.from(container.querySelectorAll("span"));
    expect(a.className).not.toBe(b.className);
    expect(a.className).toMatch(/vtitle/);
    expect(b.className).toMatch(/vmicro/);
    expect(b.className).toMatch(/tSoft/);
  });
});
