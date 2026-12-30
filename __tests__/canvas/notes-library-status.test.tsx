// @vitest-environment jsdom
// The canvas notes library works immediately in local browser storage even when Google Drive is not connected.
import React, { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { LiveLibrary } from "@/app/canvas/components/tools/notes/CanvasNotesLibrary";

const state = vi.hoisted(() => ({
  live: null as Omit<LiveLibrary, "retry"> | null,
}));

vi.mock("@/app/canvas/components/tools/notes/CanvasLibraryBootstrap", () => ({
  default: function Bootstrap({
    publish,
  }: {
    publish: (live: LiveLibrary) => void;
  }) {
    useEffect(() => {
      if (state.live) publish({ ...state.live, retry: () => {} });
    }, [publish]);
    return null;
  },
}));

import {
  CanvasNotesLibraryProvider,
  useCanvasNotesActions,
  useCanvasNotesLibrary,
} from "@/app/canvas/components/tools/notes/CanvasNotesLibrary";

afterEach(() => {
  cleanup();
  state.live = null;
});

function createLocalFakeLibrary() {
  const snap = {
    notes: [],
    folders: [],
    ready: true,
    syncing: false,
    pending: 0,
    searchIndexed: 0,
    searchTotal: 0,
  };
  return {
    storageMode: "local" as const,
    subscribe: () => () => {},
    snapshot: () => snap,
  } as never;
}

describe("canvas notes library local-first behavior", () => {
  it("reports ready with local storageMode when Google Drive is not connected", async () => {
    const fakeLibrary = createLocalFakeLibrary();
    state.live = {
      library: fakeLibrary,
      storageMode: "local",
      ownsLibrary: true,
      opening: false,
      error: "",
      signedOut: false,
      locked: false,
    };

    function Probe() {
      const lib = useCanvasNotesLibrary();
      return (
        <p>
          {lib.status}:{lib.storageMode}
        </p>
      );
    }
    render(
      <CanvasNotesLibraryProvider>
        <Probe />
      </CanvasNotesLibraryProvider>
    );
    expect(await screen.findByText("ready:local")).toBeTruthy();
  });

  it("resolves ensure() immediately in local-first mode without requiring Drive", async () => {
    const fakeLibrary = createLocalFakeLibrary();
    state.live = {
      library: fakeLibrary,
      storageMode: "local",
      ownsLibrary: true,
      opening: false,
      error: "",
      signedOut: false,
      locked: false,
    };

    let ensure: (() => Promise<void>) | undefined;
    function Probe() {
      ensure = useCanvasNotesActions().ensure;
      return null;
    }
    render(
      <CanvasNotesLibraryProvider>
        <Probe />
      </CanvasNotesLibraryProvider>
    );
    let outcome: unknown;
    void ensure!().then(
      () => {
        outcome = "opened";
      },
      (error: Error) => {
        outcome = error.message;
      }
    );
    await act(async () => {});
    await waitFor(() => expect(outcome).toBe("opened"));
  });

  it("rejects ensure() cleanly when bootstrap reports an error instead of waiting out its timeout", async () => {
    state.live = {
      library: undefined,
      storageMode: "local",
      ownsLibrary: false,
      opening: false,
      error: "Browser storage is unavailable.",
      signedOut: false,
      locked: false,
    };

    let ensure: (() => Promise<void>) | undefined;
    function Probe() {
      ensure = useCanvasNotesActions().ensure;
      return null;
    }
    render(
      <CanvasNotesLibraryProvider>
        <Probe />
      </CanvasNotesLibraryProvider>
    );
    let outcome: unknown;
    void ensure!().then(
      () => {
        outcome = "opened";
      },
      (error: Error) => {
        outcome = error.message;
      }
    );
    await act(async () => {});
    await waitFor(() => expect(outcome).toBe("Browser storage is unavailable."));
  });
});
