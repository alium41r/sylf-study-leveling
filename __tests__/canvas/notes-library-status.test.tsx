// @vitest-environment jsdom
// The canvas notes library when Google Drive is not connected for this address: Notes shows Connect Drive, and so must the canvas.
import React, { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { LiveLibrary } from "@/app/canvas/components/tools/notes/CanvasNotesLibrary";

const notConnected: Omit<LiveLibrary, "retry"> = { library: undefined, ownsLibrary: false, opening: false, error: "", signedOut: false, locked: false, connect: true };

// The bootstrap finished without a library or an error, which is what useNotesLibraryBootstrap does when Drive is not connected.
vi.mock("@/app/canvas/components/tools/notes/CanvasLibraryBootstrap", () => ({
  default: function Bootstrap({ publish }: { publish: (live: LiveLibrary) => void }) {
    useEffect(() => publish({ ...notConnected, retry: () => {} }), [publish]);
    return null;
  },
}));

import { CONNECT_MESSAGE, CanvasNotesLibraryProvider, useCanvasNotesActions, useCanvasNotesLibrary } from "@/app/canvas/components/tools/notes/CanvasNotesLibrary";

afterEach(cleanup);

describe("canvas notes library without a Drive connection", () => {
  it("reports connect, not locked, to a tool window", async () => {
    function Probe() {
      return <p>{useCanvasNotesLibrary().status}</p>;
    }
    render(<CanvasNotesLibraryProvider><Probe /></CanvasNotesLibraryProvider>);
    expect(await screen.findByText("connect")).toBeTruthy();
  });

  it("rejects ensure() at once with words to show, instead of waiting out its timeout", async () => {
    let ensure: (() => Promise<void>) | undefined;
    function Probe() {
      ensure = useCanvasNotesActions().ensure;
      return null;
    }
    render(<CanvasNotesLibraryProvider><Probe /></CanvasNotesLibraryProvider>);
    let outcome: unknown;
    // Started outside act: awaiting it inside would hold back the very render that publishes the library's state.
    void ensure!().then(() => { outcome = "opened"; }, (error: Error) => { outcome = error.message; });
    await act(async () => {});
    await waitFor(() => expect(outcome).toBe(CONNECT_MESSAGE));
  });
});
