import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  unlock: vi.fn(),
  openLocal: vi.fn(),
  cached: vi.fn(),
  replace: vi.fn(),
  params: new URLSearchParams(),
  user: { id: 1, isAdmin: true },
  flush: vi.fn(),
  unregisters: [] as (() => void)[],
}));

vi.mock("@/app/components/AuthProvider", () => ({
  useAuth: () => ({ user: mocks.user, isLoading: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => mocks.params,
}));
vi.mock("@/lib/notes/drive-transport", () => ({ notesRequest: mocks.request }));
vi.mock("@/lib/notes/library", () => ({
  NotesLibrary: {
    bootstrap: async (
      owner: string,
      guard: () => boolean,
      repair: boolean,
      onAccess: (info: unknown) => boolean,
      _onEmptyDevice?: () => boolean,
      options?: { allowLocalFallback?: boolean }
    ) => {
      const info = await (
        await mocks.request("/api/notes/unlock?bootstrap=1")
      ).json();
      if (onAccess(info)) return mocks.unlock(owner, guard, repair);
      if (options?.allowLocalFallback && !info.connection) {
        return mocks.openLocal(owner, guard);
      }
      return undefined;
    },
  },
}));
vi.mock("@/lib/client-data-cache", () => ({ fetchCachedJSON: mocks.cached }));
vi.mock("@/app/notes/components/workspace/DocumentWorkspace", async () => {
  const React = await import("react");
  return {
    default: function Editor(props: {
      registerLeave: (fn: () => Promise<void>) => () => void;
      onBack: () => void;
      onOpenStorage?: () => void;
      storageLabel?: string;
      storageTone?: string;
    }) {
      const { registerLeave } = props;
      React.useEffect(() => {
        const remove = registerLeave(() => mocks.flush());
        mocks.unregisters.push(remove);
        return remove;
      }, [registerLeave]);
      return (
        <div>
          <button onClick={props.onBack}>Back to notes</button>
          {props.onOpenStorage && (
            <button
              type="button"
              data-testid="editor-storage-indicator"
              data-status={props.storageTone}
              aria-label={props.storageLabel}
              title={props.storageLabel}
              onClick={props.onOpenStorage}
            >
              {props.storageLabel}
            </button>
          )}
        </div>
      );
    },
  };
});

import NotesScreen from "@/app/notes/components/NotesScreen";

function createFakeLibrary(
  mode: "local" | "google-drive",
  overrides: Record<string, unknown> = {},
  connectionOverride?: Record<string, unknown> | null
) {
  const snapshot = {
    notes: [],
    folders: [],
    ready: true,
    localReady: true,
    syncing: false,
    transferring: false,
    pending: 0,
    searchIndexed: 0,
    searchTotal: 0,
    storageMode: mode,
    ...overrides,
  };
  const connection =
    mode === "google-drive"
      ? {
          status: "ACTIVE",
          label: "alex.chen@gmail.com",
          descriptor: {
            libraryId: "00000000-0000-4000-8000-000000000001",
          },
          binding: {
            provider: "google-drive",
            accountId: "sub-1",
            rootId: "root-1",
            generation: 1,
            verifiedAt: new Date().toISOString(),
            probeHash: "probe",
          },
          ...connectionOverride,
        }
      : null;
  return {
    storageMode: mode,
    connection,
    session: { ownerId: "1", signal: new AbortController().signal },
    repository: {
      libraryId: "00000000-0000-4000-8000-000000000001",
      pendingAssets: vi.fn().mockResolvedValue([]),
      inspectIntegrity: vi.fn().mockResolvedValue({ issues: [] }),
      recoverLostJournal: vi.fn().mockResolvedValue(undefined),
      rebuildCatalog: vi.fn().mockResolvedValue(undefined),
    },
    subscribe: () => () => {},
    snapshot: () => snapshot,
    dispose: vi.fn().mockResolvedValue(undefined),
    retrySync: vi.fn().mockResolvedValue(undefined),
    retryMemoryRecovery: vi.fn().mockResolvedValue(0),
    flushEditors: vi.fn().mockResolvedValue(undefined),
    disconnectDrive: vi.fn().mockResolvedValue(undefined),
    recoverySnapshots: () => [],
    recoveryUploads: () => [],
    requestCloudSync: vi.fn(),
    refresh: vi.fn().mockResolvedValue(undefined),
  };
}

function setupLocal(
  overrides: Record<string, unknown> = {},
  options: { driveConfigured?: boolean; notesUrl?: string | null } = {}
) {
  const library = createFakeLibrary("local", overrides);
  mocks.request.mockImplementation(() =>
    Promise.resolve(
      Response.json({
        configured: options.driveConfigured ?? true,
        driveConfigured: options.driveConfigured ?? true,
        localAccess: true,
        notesUrl:
          options.notesUrl === undefined
            ? window.location.origin + "/notes"
            : options.notesUrl,
        connection: null,
      })
    )
  );
  mocks.openLocal.mockResolvedValue(library);
  return library;
}

function setupConnected(
  overrides: Record<string, unknown> = {},
  connectionOverride: Record<string, unknown> = {}
) {
  const library = createFakeLibrary(
    "google-drive",
    { verifiedAt: new Date().toISOString(), ...overrides },
    connectionOverride
  );
  mocks.request.mockImplementation(() =>
    Promise.resolve(
      Response.json({
        configured: true,
        driveConfigured: true,
        localAccess: true,
        notesUrl: "https://sylf.test/notes",
        connection: library.connection,
      })
    )
  );
  mocks.unlock.mockResolvedValue(library);
  return library;
}

function syntheticNotes() {
  return [2, 3].map((i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    updatedAt: new Date().toISOString(),
    preview: "",
    searchText: "",
    view: {
      state: "active",
      descriptor: {
        title: "Synthetic " + i,
        kind: "flow",
        pages: [],
        streams: [],
        extensions: {},
      },
    },
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  mocks.cached.mockResolvedValue([]);
  mocks.params = new URLSearchParams();
  mocks.flush.mockResolvedValue(undefined);
  mocks.unregisters = [];
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute("open", "");
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute("open");
    };
  }
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("Notes local-first library and dismissible browser storage notice", () => {
  it("opens the Notes library immediately in local mode without Google Drive connected", async () => {
    setupLocal();
    render(<NotesScreen />);

    expect(await screen.findByRole("button", { name: "New note" })).toBeEnabled();
    expect(screen.queryByText(/Your notes, in your Drive/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Small, calm, dismissible local-storage notice is shown.
    const notice = screen.getByRole("note");
    expect(notice).toHaveTextContent(/saved in this browser/i);
    expect(notice).toHaveTextContent(/Connect Google Drive/i);

    // Unified header Drive / Storage pill reflects local storage with optional Drive connect.
    const accountTrigger = screen.getByTestId("notes-account-trigger");
    expect(accountTrigger).toBeVisible();
    expect(accountTrigger).toHaveAccessibleName(
      /Google Drive & Sync: On this device, Connect Google Drive/i
    );
    // Single-canvas layout: no secondary vertical sidebar toggle and no double Notes + All notes heading.
    expect(
      screen.queryByRole("button", { name: "Open library navigation" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Notes" })
    ).toBeVisible();
    expect(
      screen.queryByRole("heading", { level: 2, name: "All notes" })
    ).not.toBeInTheDocument();
    // Brand-new empty library avoids empty Folders/Unfiled chrome on the open canvas.
    expect(screen.queryByLabelText("Folders")).not.toBeInTheDocument();
  });

  it("navigates cleanly across horizontal tabs, folders, and breadcrumbs without a second sidebar", async () => {
    const folderId = "00000000-0000-4000-8000-0000000000aa";
    const notes = syntheticNotes().map((n, index) => ({
      ...n,
      view: {
        ...n.view,
        descriptor: {
          ...n.view.descriptor,
          folderId: index === 0 ? folderId : undefined,
        },
      },
    }));
    setupLocal({
      notes,
      folders: [{ id: folderId, name: "Physics", parentId: null }],
    });
    render(<NotesScreen />);

    // Horizontal view tabs are rendered directly on the canvas.
    expect(await screen.findByRole("button", { name: /All notes/i })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(screen.getByRole("button", { name: "Recent" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Favorites" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Trash" })).toBeVisible();

    // Compact folder strip displays folder chip, Unfiled chip, and New folder chip.
    const folderStrip = screen.getByLabelText("Folders");
    expect(folderStrip).toHaveTextContent("Physics");
    expect(folderStrip).toHaveTextContent("1 note");
    expect(folderStrip).toHaveTextContent("Unfiled");

    // Drilling into a folder updates the header to a breadcrumb + folder heading and filters notes.
    expect(
      screen.getByRole("button", { name: "Edit folder Physics" })
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Physics.*1 note/i }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Physics" })
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Open Synthetic 2" })).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Open Synthetic 3" })
    ).not.toBeInTheDocument();

    // Clicking the breadcrumb returns smoothly to the root Notes view.
    fireEvent.click(screen.getByRole("button", { name: "Notes" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Notes" })
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Open Synthetic 3" })).toBeVisible();
  });

  it("persists dismissal of the local-storage notice across reloads", async () => {
    setupLocal();
    const first = render(<NotesScreen />);
    await screen.findByRole("note");

    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss storage notice" })
    );
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(
      window.localStorage.getItem("sylf-notes:local-notice-dismissed:1")
    ).toBe("1");

    first.unmount();
    render(<NotesScreen />);
    await screen.findByRole("button", { name: "New note" });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("never shows the local-storage notice over an open note editor", async () => {
    const notes = syntheticNotes();
    setupLocal({ notes });
    mocks.params = new URLSearchParams("document=" + notes[0].id);
    render(<NotesScreen />);

    await screen.findByRole("button", { name: "Back to notes" });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("strips ?drive=failed from the URL and shows a dismissible notice", async () => {
    window.history.replaceState(null, "", "/notes?drive=failed");
    mocks.params = new URLSearchParams("drive=failed");
    setupLocal();
    render(<NotesScreen />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Google Drive setup wasn’t finished/i);
    expect(new URL(window.location.href).searchParams.has("drive")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Dismiss message" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Notes Google Drive account visibility, Account modal, and zero nagging banners", () => {
  it("displays the connected Google Drive email and opens the Account & Sync modal on click", async () => {
    const library = setupConnected();
    render(<NotesScreen />);

    const accountBtn = await screen.findByRole("button", {
      name: /Google Drive & Sync: alex\.chen@gmail\.com, Synced/i,
    });
    expect(accountBtn).toBeVisible();
    // No top-right technical Recovery button and no unrequested banners.
    expect(
      screen.queryByRole("button", { name: "Recovery and storage" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(accountBtn);
    expect(
      await screen.findByRole("heading", { name: "Google Drive & Sync" })
    ).toBeVisible();
    expect(screen.getAllByText("alex.chen@gmail.com").length).toBeGreaterThan(0);

    // Sync now calls retrySync.
    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));
    await waitFor(() => expect(library.retrySync).toHaveBeenCalledTimes(1));

    // Inline disconnect confirmation calls disconnectDrive safely.
    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(
      screen.getByText(/Your notes stay saved in this browser/i)
    ).toBeVisible();
    fireEvent.click(
      screen.getByRole("button", { name: "Disconnect Google Drive" })
    );
    await waitFor(() =>
      expect(library.disconnectDrive).toHaveBeenCalledTimes(1)
    );
  });

  it("shows zero nagging reconnect banners when Drive needs reconnect, surfacing status calmly in the account card and modal", async () => {
    setupConnected(
      { error: "AUTH", errorCode: "AUTH" },
      { status: "RECONNECT", label: "alex.chen@gmail.com" }
    );
    render(<NotesScreen />);

    const accountBtn = await screen.findByRole("button", {
      name: /Google Drive & Sync: alex\.chen@gmail\.com, Reconnect/i,
    });
    expect(accountBtn).toBeVisible();
    // Zero intrusive banners!
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // Notes remain usable.
    expect(screen.getByRole("button", { name: "New note" })).toBeEnabled();

    // Clicking the account card lets the user reconnect intentionally.
    fireEvent.click(accountBtn);
    expect(
      await screen.findByRole("button", { name: "Reconnect Google Drive" })
    ).toBeVisible();
  });

  it("keeps transient offline/network errors completely quiet without banners", async () => {
    setupConnected({ error: "NETWORK", errorCode: "NETWORK" });
    render(<NotesScreen />);
    await screen.findByRole("button", { name: "New note" });
    expect(
      await screen.findByRole("button", {
        name: /Google Drive & Sync: alex\.chen@gmail\.com, Offline/i,
      })
    ).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a recovery alert only when genuine unsaved local memory edits are pending", async () => {
    setupLocal({ memoryPending: 2 });
    render(<NotesScreen />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Unsaved edits are kept in this tab/i);
    expect(screen.getByRole("button", { name: "Retry save" })).toBeVisible();
  });

  it("wires the Editor toolbar calm save indicator to the connected Drive email tooltip and opens Account & Sync on click", async () => {
    const notes = syntheticNotes();
    setupConnected({ notes });
    mocks.params = new URLSearchParams("document=" + notes[0].id);
    render(<NotesScreen />);

    const indicator = await screen.findByTestId("editor-storage-indicator");
    expect(indicator).toHaveAttribute(
      "title",
      "Saved · Synced to alex.chen@gmail.com"
    );
    expect(indicator).toHaveAttribute(
      "aria-label",
      "Saved · Synced to alex.chen@gmail.com"
    );
    expect(indicator).toHaveAttribute("data-status", "saved");

    fireEvent.click(indicator);
    expect(
      await screen.findByRole("heading", { name: "Google Drive & Sync" })
    ).toBeVisible();
    expect(screen.getAllByText("alex.chen@gmail.com").length).toBeGreaterThan(0);
  });

  it("shows calm reconnect status in the Editor toolbar with zero banners and strips stale Drive library param on disconnect", async () => {
    const notes = syntheticNotes();
    const library = setupConnected(
      { notes, error: "AUTH", errorCode: "AUTH" },
      { status: "RECONNECT", label: "alex.chen@gmail.com" }
    );
    mocks.params = new URLSearchParams(
      `library=${library.repository.libraryId}&document=${notes[0].id}`
    );
    render(<NotesScreen />);

    const indicator = await screen.findByTestId("editor-storage-indicator");
    expect(indicator).toHaveAttribute(
      "title",
      "Saved locally · Reconnect alex.chen@gmail.com"
    );
    expect(indicator).toHaveAttribute("data-status", "reconnect");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();

    fireEvent.click(indicator);
    expect(
      await screen.findByRole("button", { name: "Reconnect Google Drive" })
    ).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Disconnect Google Drive" })
    );
    await waitFor(() => expect(mocks.flush).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(library.disconnectDrive).toHaveBeenCalledTimes(1)
    );
    await waitFor(() =>
      expect(mocks.replace).toHaveBeenCalledWith(
        `/notes?document=${notes[0].id}`,
        { scroll: false }
      )
    );
  });
});

describe("Notes deployment alias and navigation integrity", () => {
  it("keeps a same-tab fallback only for untrusted or legacy deployments with an existing Drive binding", async () => {
    mocks.request.mockResolvedValue(
      Response.json({
        configured: true,
        notesUrl: "https://sylf.test/notes",
        connection: { existing: true },
      })
    );
    const location = window.location.href;
    render(<NotesScreen />);
    const link = await screen.findByRole("link", {
      name: "Continue to Sylf",
    });
    expect(link).toHaveAttribute("href", "https://sylf.test/notes");
    expect(link).not.toHaveAttribute("target", "_blank");
    expect(mocks.unlock).not.toHaveBeenCalled();
    expect(mocks.cached).not.toHaveBeenCalled();
    expect(mocks.request).toHaveBeenCalledTimes(1);
    expect(window.location.href).toBe(location);
  });

  it("fails closed on malformed advertised destinations", async () => {
    mocks.request.mockResolvedValue(
      Response.json({
        configured: true,
        notesUrl: "javascript:alert(1)",
        connection: null,
      })
    );
    render(<NotesScreen />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "could not verify its Sylf address"
    );
    expect(
      screen.queryByRole("link", { name: "Continue to Sylf" })
    ).not.toBeInTheDocument();
  });

  it("shows cached notes while organization replays and optional subjects remain pending", async () => {
    const notes = syntheticNotes();
    setupConnected({
      ready: false,
      localReady: true,
      catalogComplete: false,
      notes,
    });
    mocks.cached.mockReturnValue(new Promise(() => {}));
    render(<NotesScreen />);
    expect(
      await screen.findByRole("button", { name: "Open Synthetic 2" })
    ).toBeEnabled();
    expect(screen.queryByText("Opening your library…")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New note" })).toBeDisabled();
  });

  it("does not misreport a deep-linked note as missing while the local catalog is still paging", async () => {
    setupConnected({ ready: false, localReady: true, catalogComplete: false });
    mocks.params = new URLSearchParams(
      "document=00000000-0000-4000-8000-000000000099"
    );
    render(<NotesScreen />);
    expect(await screen.findByText("Opening this note…")).toBeVisible();
    expect(screen.queryByText("Document unavailable")).not.toBeInTheDocument();
  });

  it("ignores stale editor cleanup so the current editor still drains before navigation", async () => {
    const notes = syntheticNotes();
    setupConnected({ notes });
    mocks.params = new URLSearchParams("document=" + notes[0].id);
    const view = render(<NotesScreen />);
    await screen.findByRole("button", { name: "Back to notes" });
    const oldRemove = mocks.unregisters[0];
    mocks.params = new URLSearchParams("document=" + notes[1].id);
    view.rerender(<NotesScreen />);
    await waitFor(() => expect(mocks.unregisters).toHaveLength(2));
    oldRemove();
    fireEvent.click(screen.getByRole("button", { name: "Back to notes" }));
    await waitFor(() => expect(mocks.flush).toHaveBeenCalledTimes(1));
  });

  it("coalesces rapid navigation while an editor drains and never dispatches an older intent afterwards", async () => {
    const notes = syntheticNotes();
    setupConnected({ notes });
    mocks.params = new URLSearchParams("document=" + notes[0].id);
    let finish!: () => void;
    const drain = new Promise<void>((resolve) => {
      finish = resolve;
    });
    mocks.flush.mockReturnValue(drain);
    render(<NotesScreen />);
    const back = await screen.findByRole("button", { name: "Back to notes" });
    fireEvent.click(back);
    fireEvent.click(back);
    expect(mocks.replace).not.toHaveBeenCalled();
    await act(async () => finish());
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledTimes(1));
  });

  it("consumes a one-time consent handoff so a return visit cannot restart Google consent", async () => {
    window.history.replaceState(null, "", "/?connect=drive");
    mocks.params = new URLSearchParams("connect=drive");
    const library = createFakeLibrary("local");
    mocks.openLocal.mockResolvedValue(library);
    mocks.request.mockImplementation(
      async (_path: string, init?: RequestInit) => {
        if (init?.method === "POST")
          throw Error("Synthetic stop before external consent");
        return Response.json({
          configured: true,
          driveConfigured: true,
          notesUrl: window.location.origin + "/notes",
          connection: null,
        });
      }
    );
    const first = render(<NotesScreen />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Synthetic stop before external consent"
    );
    expect(new URL(window.location.href).searchParams.has("connect")).toBe(
      false
    );
    first.unmount();
    mocks.params = new URLSearchParams(window.location.search);
    render(<NotesScreen />);
    await screen.findByRole("button", { name: "New note" });
    expect(
      mocks.request.mock.calls.filter(([, init]) => init?.method === "POST")
    ).toHaveLength(1);
  });
});
