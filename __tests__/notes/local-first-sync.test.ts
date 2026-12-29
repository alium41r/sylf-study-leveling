// @vitest-environment node
import "fake-indexeddb/auto";
import Dexie from "dexie";
import * as Y from "yjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NotesLibrary,
  localNotesDatabaseName,
  type NotesAccessInfo,
} from "@/lib/notes/library";
import {
  IndexedDbNotesRepository,
  hasIndexedDbDatabase,
} from "@/lib/notes/repository";
import { NotesSession, prepareNotesLogout } from "@/lib/notes/session";
import { createNotesVault } from "@/lib/notes/vault";
import {
  NotesStream,
  STREAM_SAVE_DEBOUNCE_MS,
  STREAM_SAVE_MAX_WAIT_MS,
} from "@/lib/notes/engine";
import { digest } from "@/lib/notes/bytes";
import { newId, type DocumentDescriptor } from "@/lib/notes/contracts";

const cleanup: (() => unknown | Promise<unknown>)[] = [];

afterEach(async () => {
  vi.useRealTimers();
  for (const remove of cleanup.splice(0).reverse()) await remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function stubBrowserGlobals() {
  const values = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => values.set(k, v),
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal("document", {
    visibilityState: "visible",
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  vi.stubGlobal("navigator", {
    onLine: true,
    storage: { persist: async () => false },
  });
}

async function seedNote(
  repo: IndexedDbNotesRepository,
  title: string,
  bodyText: string,
  folderId: string | null = null
) {
  const documentId = newId();
  const streamId = newId();
  const descriptor: DocumentDescriptor = {
    format: "sylf-notes",
    formatVersion: 1,
    minimumReaderVersion: 1,
    libraryId: repo.libraryId,
    documentId,
    kind: "flow",
    title,
    schemaVersion: 1,
    folderId,
    subjectId: null,
    streams: [
      {
        streamId,
        epoch: 1,
        codec: "yjs13-update-v1",
        adapter: "plain-text-test",
        schemaVersion: 1,
        projection: { root: "text", type: "text" },
      },
    ],
    pages: [],
    assets: [],
    requiredFeatures: [],
    extensions: { sylfTitleSet: true },
  };
  const doc = new Y.Doc();
  doc.getText("text").insert(0, bodyText);
  try {
    await repo.save({
      operationId: newId(),
      documentId,
      parents: [],
      kind: "create",
      descriptor,
      updates: [{ streamId, epoch: 1, bytes: Y.encodeStateAsUpdate(doc) }],
    });
  } finally {
    doc.destroy();
  }
  return { documentId, streamId };
}

describe("local-first Notes mode, adoption, reconnect safety, and engine debouncing", () => {
  it("opens seamlessly in local browser storage without Google Drive configured or connected", async () => {
    stubBrowserGlobals();
    const ownerId = "local-owner-" + newId().slice(0, 8);
    cleanup.push(() => Dexie.delete(localNotesDatabaseName(ownerId)));

    const fetcher = vi.fn(async () =>
      Response.json({
        access: {
          configured: false,
          driveConfigured: false,
          notesUrl: null,
          localAccess: false,
          connection: null,
        },
      })
    );
    vi.stubGlobal("fetch", fetcher);

    const observedAccess: NotesAccessInfo[] = [];
    const library = await NotesLibrary.bootstrap(
      ownerId,
      () => true,
      false,
      (info) => {
        observedAccess.push(info);
        return !!info.connection;
      },
      undefined,
      { allowLocalFallback: true }
    );
    expect(library).toBeDefined();
    cleanup.push(() => library!.close());

    expect(library!.storageMode).toBe("local");
    expect(library!.connection).toBeNull();
    expect(observedAccess[0]?.driveConfigured).toBe(false);
    expect(library!.snapshot()).toMatchObject({
      ready: true,
      localReady: true,
      restorePending: false,
      syncing: false,
      transferring: false,
      pending: 0,
      storageMode: "local",
    });

    // Create a folder and a note locally
    const folderId = await library!.folder("Biology", null);
    const { documentId } = await seedNote(
      library!.repository,
      "Mitosis",
      "Prophase, metaphase, anaphase, telophase",
      folderId
    );
    await library!.refresh();
    expect(library!.snapshot().notes).toHaveLength(1);
    expect(library!.snapshot().notes[0].view.descriptor.title).toBe("Mitosis");
    expect(library!.snapshot().folders).toHaveLength(1);
    expect(library!.snapshot().folders[0].name).toBe("Biology");
    expect(library!.snapshot().pending).toBe(0);

    // Calling requestCloudSync or synchronize in local mode never hits Drive
    library!.requestCloudSync();
    await library!.synchronize();
    expect(fetcher).toHaveBeenCalledTimes(1); // only the single bootstrap request

    // Logout flush still works cleanly on local library
    await prepareNotesLogout(ownerId);
    await library!.dispose();

    // Reopen and verify persistence in local IndexedDB
    const reopened = await NotesLibrary.openLocal(ownerId, () => true);
    cleanup.push(() => reopened.close());
    expect(reopened.storageMode).toBe("local");
    expect(reopened.snapshot().notes.map((n) => n.id)).toEqual([documentId]);
    expect(reopened.snapshot().folders.map((f) => f.name)).toEqual(["Biology"]);
  });

  it("adopts local browser notes and folders seamlessly when Google Drive is later connected, then cleans up local DB", async () => {
    stubBrowserGlobals();
    const ownerId = "adopt-owner-" + newId().slice(0, 8);
    const driveLibraryId = newId();
    const vaultDbName = `sylf-notes-vault-v1:${ownerId}:${driveLibraryId}`;
    const localDbName = localNotesDatabaseName(ownerId);
    cleanup.push(() => Dexie.delete(localDbName));
    cleanup.push(() => Dexie.delete(vaultDbName));

    // Step 1: User creates notes and a folder in local-only mode
    const localLib = await NotesLibrary.openLocal(ownerId, () => true);
    const folderId = await localLib.folder("Physics", null);
    const { documentId, streamId } = await seedNote(
      localLib.repository,
      "Kinematics",
      "v = u + at",
      folderId
    );
    const asset = await localLib.repository.stageAsset(
      new Uint8Array([9, 8, 7, 6]),
      "image/png",
      "diagram.png"
    );
    await localLib.dispose();
    expect(await hasIndexedDbDatabase(localDbName)).toBe(true);

    // Step 2: User connects Google Drive
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const descriptor = {
      format: "sylf-notes" as const,
      formatVersion: 1 as const,
      minimumReaderVersion: 1,
      libraryId: driveLibraryId,
      ownerRef: ownerId,
      bindingGeneration: 1,
      extensions: {},
    };
    const binding = {
      provider: "google-drive" as const,
      accountId: "google-sub-1",
      rootId: "drive-root-1",
      generation: 1,
      verifiedAt: new Date().toISOString(),
      probeHash: "a".repeat(64),
    };
    const uploadedPacks = new Map<string, { id: string; hash: string; version: string; bytes: Uint8Array }>();

    const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url.startsWith("/api/notes/unlock")) {
        return Response.json({
          descriptor,
          binding,
          label: "student@gmail.com",
          status: "ACTIVE",
          vaultKey: Buffer.from(secret).toString("base64"),
          access: {
            configured: true,
            driveConfigured: true,
            localAccess: true,
            connection: {
              descriptor,
              binding,
              label: "student@gmail.com",
              status: "ACTIVE",
            },
          },
        });
      }
      if (url.startsWith("/api/notes/drive?action=upload")) {
        const bytes = new Uint8Array(init.body as ArrayBuffer);
        const hash = await digest(bytes);
        const id = "pack-" + uploadedPacks.size;
        const file = { id, hash, version: "1", bytes };
        uploadedPacks.set(id, file);
        return Response.json({ file: { id, hash, version: "1" } });
      }
      const body = JSON.parse(String(init.body));
      if (body.action === "list") {
        return Response.json({
          files: [...uploadedPacks.values()].map(({ id, hash, version }) => ({
            id,
            hash,
            version,
          })),
        });
      }
      if (body.action === "read") {
        const file = uploadedPacks.get(body.fileId)!;
        return new Response(file.bytes.slice().buffer);
      }
      return Response.json({});
    });
    vi.stubGlobal("fetch", fetcher);

    const driveLib = await NotesLibrary.bootstrap(
      ownerId,
      () => true,
      false,
      (info) => !!info.connection,
      undefined,
      { allowLocalFallback: true }
    );
    expect(driveLib).toBeDefined();
    cleanup.push(() => driveLib!.close());

    expect(driveLib!.storageMode).toBe("google-drive");
    expect(driveLib!.connection?.label).toBe("student@gmail.com");

    // Wait for initial sync + adoption + upload to complete
    await vi.waitFor(() => {
      expect(driveLib!.snapshot().ready).toBe(true);
      expect(driveLib!.snapshot().syncing).toBe(false);
      expect(driveLib!.snapshot().notes).toHaveLength(1);
    });

    expect(driveLib!.snapshot().notes[0].id).toBe(documentId);
    expect(driveLib!.snapshot().notes[0].view.descriptor.title).toBe(
      "Kinematics"
    );
    expect(driveLib!.snapshot().folders.map((f) => f.name)).toEqual([
      "Physics",
    ]);
    expect(driveLib!.snapshot().lastSyncedAt).toBeTruthy();

    // Verify note text and staged asset survived adoption intact
    const loaded = await driveLib!.repository.loadStream(
      documentId,
      streamId,
      1
    );
    expect(loaded.doc.getText("text").toString()).toBe("v = u + at");
    loaded.doc.destroy();
    const pendingAssets = await driveLib!.repository.pendingAssets();
    expect(pendingAssets.map((a) => a.assetId)).toContain(asset.assetId);

    // Local DB was cleaned up after durable adoption
    expect(await hasIndexedDbDatabase(localDbName)).toBe(false);

    // Silent no-op poll should NOT set transferring = true
    let sawTransferringDuringNoop = false;
    const unsub = driveLib!.subscribe(() => {
      if (driveLib!.snapshot().transferring) sawTransferringDuringNoop = true;
    });
    await driveLib!.synchronize();
    unsub();
    expect(sawTransferringDuringNoop).toBe(false);

    // Step 3: Safe disconnectDrive copies notes back into local DB before calling server disconnect
    const disconnectCalls: unknown[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      if (url === "/api/notes/connection") {
        disconnectCalls.push(JSON.parse(String(init.body)));
        return Response.json({ disconnected: true });
      }
      return fetcher(url, init);
    });
    await driveLib!.disconnectDrive();
    expect(disconnectCalls).toEqual([{ action: "disconnect" }]);
    expect(await hasIndexedDbDatabase(localDbName)).toBe(true);
    await driveLib!.dispose();

    const afterDisconnect = await NotesLibrary.openLocal(ownerId, () => true);
    cleanup.push(() => afterDisconnect.close());
    expect(afterDisconnect.snapshot().notes.map((n) => n.id)).toEqual([
      documentId,
    ]);
    expect(afterDisconnect.snapshot().folders.map((f) => f.name)).toEqual([
      "Physics",
    ]);
  });

  it("does not fire doomed Drive sync requests or loop when connection status is RECONNECT", async () => {
    stubBrowserGlobals();
    const ownerId = "reconnect-owner-" + newId().slice(0, 8);
    const driveLibraryId = newId();
    const vaultDbName = `sylf-notes-vault-v1:${ownerId}:${driveLibraryId}`;
    cleanup.push(() => Dexie.delete(vaultDbName));

    const secret = crypto.getRandomValues(new Uint8Array(32));
    const descriptor = {
      format: "sylf-notes" as const,
      formatVersion: 1 as const,
      minimumReaderVersion: 1,
      libraryId: driveLibraryId,
      ownerRef: ownerId,
      bindingGeneration: 1,
      extensions: {},
    };
    const binding = {
      provider: "google-drive" as const,
      accountId: "google-sub-2",
      rootId: "drive-root-2",
      generation: 1,
      verifiedAt: new Date().toISOString(),
      probeHash: "b".repeat(64),
    };

    // Seed an existing local vault with a catalog & note
    const setupSession = new NotesSession(ownerId, () => ownerId);
    const setupRepo = new IndexedDbNotesRepository({
      session: setupSession,
      libraryId: driveLibraryId,
      bindingGeneration: 1,
      databaseName: vaultDbName,
      cipher: await createNotesVault(
        secret.slice(),
        JSON.stringify([ownerId, driveLibraryId]),
        setupSession
      ),
    });
    await setupRepo.registerLibrary(descriptor, binding);
    await seedNote(setupRepo, "Offline Safe Note", "Still editable");
    setupRepo.close();
    setupSession.close();

    const driveCalls = vi.fn();
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.startsWith("/api/notes/unlock")) {
        return Response.json({
          descriptor,
          binding,
          label: "reconnect-me@gmail.com",
          status: "RECONNECT",
          vaultKey: Buffer.from(secret).toString("base64"),
          access: {
            configured: true,
            driveConfigured: true,
            localAccess: true,
            connection: {
              descriptor,
              binding,
              label: "reconnect-me@gmail.com",
              status: "RECONNECT",
            },
          },
        });
      }
      driveCalls(url);
      return Response.json({ code: "AUTH" }, { status: 409 });
    });

    const library = await NotesLibrary.bootstrap(
      ownerId,
      () => true,
      false,
      (info) => !!info.connection,
      undefined,
      { allowLocalFallback: true }
    );
    expect(library).toBeDefined();
    cleanup.push(() => library!.close());

    expect(library!.connection?.label).toBe("reconnect-me@gmail.com");
    expect(library!.connection?.status).toBe("RECONNECT");
    expect(library!.snapshot().errorCode).toBe("AUTH");
    expect(library!.snapshot().notes).toHaveLength(1);

    // Calling requestCloudSync must be a no-op while needsReconnect is true
    library!.requestCloudSync();
    await library!.synchronize();
    expect(driveCalls).not.toHaveBeenCalled();
  });

  it("debounces NotesStream writes (400ms / 2000ms maxWait) and deduplicates consecutive identical states", async () => {
    const dbName = "engine-debounce-" + newId();
    const session = new NotesSession("1", () => "1");
    const libraryId = newId();
    const repo = new IndexedDbNotesRepository({
      session,
      libraryId,
      bindingGeneration: 1,
      databaseName: dbName,
    });
    cleanup.push(async () => {
      vi.useRealTimers();
      session.close();
      repo.close();
      await Dexie.delete(dbName);
    });
    await repo.registerLibrary(
      {
        format: "sylf-notes",
        formatVersion: 1,
        minimumReaderVersion: 1,
        libraryId,
        ownerRef: "1",
        bindingGeneration: 1,
        extensions: {},
      },
      {
        provider: "local",
        accountId: "local",
        rootId: "local",
        generation: 1,
        verifiedAt: new Date(0).toISOString(),
        probeHash: "0".repeat(64),
      }
    );

    const { documentId, streamId } = await seedNote(repo, "Debounce", "a");
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
    });
    const stream = await NotesStream.open(repo, documentId, streamId, 1);
    cleanup.push(() => stream.close());

    const states: string[] = [];
    stream.subscribe((state) => states.push(state));

    // Rapid burst of 5 keystrokes spaced 50ms apart
    for (let i = 0; i < 5; i++) {
      stream.doc.getText("text").insert(stream.doc.getText("text").length, "x");
      await vi.advanceTimersByTimeAsync(50);
    }
    // Should have emitted "saving" ONLY ONCE (deduped!) and NOT committed yet
    expect(states).toEqual(["saving"]);
    expect((await repo.listRevisions(documentId)).length).toBe(1);

    // Advance past 400ms trailing debounce -> coalesces into ONE single commit
    await vi.advanceTimersByTimeAsync(STREAM_SAVE_DEBOUNCE_MS + 50);
    await vi.waitFor(async () => {
      expect((await repo.listRevisions(documentId)).length).toBe(2);
    });
    expect(states).toEqual(["saving", "local-durable"]);

    // Continuous edits every 250ms (shorter than 400ms debounce) must still flush by maxWait (2000ms)
    const revisionsBefore = (await repo.listRevisions(documentId)).length;
    for (
      let elapsed = 0;
      elapsed < STREAM_SAVE_MAX_WAIT_MS + 250;
      elapsed += 250
    ) {
      stream.doc.getText("text").insert(stream.doc.getText("text").length, "y");
      await vi.advanceTimersByTimeAsync(250);
    }
    await vi.waitFor(async () => {
      expect((await repo.listRevisions(documentId)).length).toBeGreaterThan(
        revisionsBefore
      );
    });
  });
});
