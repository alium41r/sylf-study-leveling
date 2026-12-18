import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CanvasSkeleton from "@/app/canvas/components/CanvasSkeleton";
import { destinationForPath, spaceForPath } from "@/lib/spaces-navigation";

describe("canvas route", () => {
  it("renders an accessible loading skeleton", () => {
    render(<CanvasSkeleton />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Opening Canvas")).toHaveClass("sr-only");
  });

  it("renders a still skeleton without entrance animations", () => {
    const { container } = render(<CanvasSkeleton still />);
    expect(container.firstElementChild?.className).toMatch(/still/);
  });

  it("belongs to the workspace space", () => {
    expect(spaceForPath("/canvas")).toBe("workspace");
    expect(destinationForPath("/canvas")?.id).toBe("canvas");
  });
});
