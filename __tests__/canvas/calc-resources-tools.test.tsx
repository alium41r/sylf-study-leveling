// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { ToolProps } from "@/app/canvas/components/tools/contract";

let resources: string | undefined = "off";
vi.mock("@/app/components/AuthProvider", () => ({ useAuth: () => ({ user: { id: 1, resources } }) }));
vi.mock("@/app/focus/components/tools/CalculatorTool", () => ({ default: () => <div>calc-body</div> }));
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
