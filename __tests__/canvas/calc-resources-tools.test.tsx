// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { ToolProps } from "@/app/canvas/components/tools/contract";

let resources: string | undefined = "off";
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: 1, resources } }) }));
const calc = vi.hoisted(() => ({ acceptKey: undefined as undefined | ((event: KeyboardEvent) => boolean) }));
vi.mock("@/app/focus/components/tools/CalculatorTool", () => ({
  default: ({ acceptKey }: { acceptKey?: (event: KeyboardEvent) => boolean }) => {
    calc.acceptKey = acceptKey;
    return <div>calc-body</div>;
  },
}));
vi.mock("@/app/focus/components/tools/ResourcesTool", () => ({ default: () => <div>resources-body</div> }));

import CalculatorTool from "@/app/canvas/components/tools/CalculatorTool";
import ResourcesTool from "@/app/canvas/components/tools/ResourcesTool";

const props: ToolProps = {
  window: { id: "w", tool: "calculator", x: 0, y: 0, w: 320, h: 480, z: 1, minimized: false, state: {} } as unknown as ToolProps["window"],
  lifecycle: "active",
  patch: vi.fn(),
};

beforeEach(() => { resources = "off"; });

describe("canvas calculator and resources tools", () => {
  it("lazy-loads the calculator without a FocusToolsProvider", async () => {
    render(<CalculatorTool {...props} />);
    expect(await screen.findByText("calc-body")).toBeTruthy();
  });

  it("takes keys only while its window is active, and never with a modifier held (Alt+4 opens Sylvie, not a 4)", async () => {
    const { rerender } = render(<CalculatorTool {...props} />);
    await screen.findByText("calc-body");
    const key = (init: KeyboardEventInit) => calc.acceptKey!(new KeyboardEvent("keydown", init));
    expect(key({ key: "4" })).toBe(true);
    expect(key({ key: "4", altKey: true })).toBe(false);
    expect(key({ key: "1", ctrlKey: true })).toBe(false);
    expect(key({ key: "c", metaKey: true })).toBe(false);
    rerender(<CalculatorTool {...props} lifecycle="visible" />);
    expect(key({ key: "4" })).toBe(false);
  });

  it("shows the access empty state for non-approved users", () => {
    render(<ResourcesTool {...props} />);
    expect(screen.queryByText("resources-body")).toBeNull();
    expect(screen.getByRole("link", { name: "Resources access" }).getAttribute("href")).toBe("/settings/resources-access");
  });

  it("explains a pending request", () => {
    resources = "pending";
    render(<ResourcesTool {...props} />);
    expect(screen.getByText(/waiting for approval/)).toBeTruthy();
  });

  it("embeds the shelf for approved users", async () => {
    resources = "approved";
    render(<ResourcesTool {...props} />);
    await waitFor(() => expect(screen.getByText("resources-body")).toBeTruthy());
  });
});
