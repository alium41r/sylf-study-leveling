import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MobileRouteOutlet } from "@/mobile/src/components/MobileRouteOutlet";
import { NavigationProvider } from "@/mobile/src/adapters/navigation/NavigationContext";

vi.mock("next/navigation", async () => await import("@/mobile/src/adapters/navigation/next-navigation"));
// The gate asks the server whether this account may use Resources; here it always may.
vi.mock("@/app/resources/components/ResourcesGate", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

const open = (path: string) => {
  window.location.hash = `#${path}`;
  render(<NavigationProvider initialPath={path}><MobileRouteOutlet /></NavigationProvider>);
};

describe("mobile Resources navigation", () => {
  it.each([
    ["/resources", "Resources"],
    ["/resources/past-papers", "Past papers"],
    ["/resources/notes/further-mathematics", "Further Mathematics"],
  ])("renders the shared screen for %s", async (path, heading) => {
    open(path);
    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
  });

  it("does not render a subject outside the catalog", async () => {
    open("/resources/past-papers/marine-science");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("heading", { level: 1, name: /marine/i })).toBeNull();
    expect(screen.queryByRole("list", { name: /subjects/ })).toBeNull();
  });
});
