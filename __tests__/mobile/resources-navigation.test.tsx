import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MobileRouteOutlet } from "@/mobile/src/components/MobileRouteOutlet";
import { NavigationProvider } from "@/mobile/src/adapters/navigation/NavigationContext";

vi.mock("next/navigation", async () => await import("@/mobile/src/adapters/navigation/next-navigation"));
// The gate asks the server whether this account may use Resources; here it always may.
vi.mock("@/app/resources/components/ResourcesGate", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
// The reader itself needs pdf.js and the file route; here it only has to receive the right document.
vi.mock("@/app/resources/components/ResourceReaderScreen", () => ({ default: ({ documentId }: { documentId: string }) => <p>Reader for {documentId}</p> }));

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
    ["/resources/past-papers/further-mathematics/paper-3", "Paper 3: Further Mechanics"],
  ])("renders the shared screen for %s", async (path, heading) => {
    open(path);
    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
  });

  it("opens a library document in the reader by its id", async () => {
    open("/resources/read/0b18b7cf-d180-49a6-819b-df768f43d4e3");
    expect(await screen.findByText("Reader for 0b18b7cf-d180-49a6-819b-df768f43d4e3")).toBeInTheDocument();
  });

  it("does not treat a malformed document id as a document", async () => {
    open("/resources/read/not-a-document");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText(/Reader for/)).toBeNull();
  });

  it("does not render a subject outside the catalog", async () => {
    open("/resources/past-papers/marine-science");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole("heading", { level: 1, name: /marine/i })).toBeNull();
    expect(screen.queryByRole("list", { name: /subjects/ })).toBeNull();
  });
});
