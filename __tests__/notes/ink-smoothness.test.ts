// @vitest-environment jsdom
import "fake-indexeddb/auto";
import Dexie from "dexie";
import * as Y from "yjs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InkModel, type InkBrush } from "@/lib/notes/ink";
import { NotesLibrary } from "@/lib/notes/library";
import { IndexedDbNotesRepository } from "@/lib/notes/repository";
import { NotesSession } from "@/lib/notes/session";
import { recoverUnacknowledged } from "@/lib/notes/engine";
import { createNotesVault } from "@/lib/notes/vault";
import { digest } from "@/lib/notes/bytes";
import { newId } from "@/lib/notes/contracts";

const penBrush: InkBrush = {
  tool: "pen",
  color: "#242830",
  width: 3,
  opacity: 0.45,
  input: "pen",
  brush: "perfect-freehand/1.2.3:sylf-1",
};

const cleanups: (() => void | Promise<unknown>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function setupLibrary(
  fault?: NonNullable<ConstructorParameters<typeof IndexedDbNotesRepository>[0]["fault"]>
) {
  const adapter = await import("@/lib/notes/blocknote-adapter");
  const seedDoc = new Y.Doc();
  const seedBytes = Y.encodeStateAsUpdate(seedDoc);
  seedDoc.destroy();
  vi.spyOn(adapter, "initialRichTextUpdate").mockResolvedValue(seedBytes);
  const files = new Map<
    string,
    { id: string; hash: string; version: string; bytes: Uint8Array }
  >();
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const url = new URL(input, "https://synthetic.test");
    const json = (value: unknown) =>
      new Response(JSON.stringify(value), {
        headers: { "content-type": "application/json" },
      });
    if (url.searchParams.get("action") === "upload") {
      const bytes = new Uint8Array(init.body as ArrayBuffer);
      const file = { id: newId(), hash: await digest(bytes), version: "1", bytes };
      files.set(file.id, file);
      return json({
        file: { id: file.id, hash: file.hash, version: file.version },
      });
    }
    const body = JSON.parse(init.body as string);
    if (body.action === "list")
      return json({
        files: [...files.values()].map(({ id, hash, version }) => ({
          id,
          hash,
          version,
        })),
      });
    if (body.action === "read")
      return new Response(files.get(body.fileId)!.bytes.slice().buffer);
    throw new Error("Unexpected synthetic operation");
  });
  const libraryId = newId();
  const session = new NotesSession("1", () => "1");
  const name = `notes-smoothness-${newId()}`;
  const key = crypto.getRandomValues(new Uint8Array(32));
  const cipher = await createNotesVault(
    key.slice(),
    JSON.stringify(["1", libraryId]),
    session
  );
  const repo = new IndexedDbNotesRepository({
    session,
    libraryId,
    bindingGeneration: 1,
    databaseName: name,
    cipher,
    fault,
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
      provider: "google-drive",
      accountId: "synthetic",
      rootId: "root",
      generation: 1,
      verifiedAt: new Date().toISOString(),
      probeHash: "0".repeat(64),
    }
  );
  const identity = await repo.library();
  const library = await NotesLibrary.fromRepository(
    { ...identity, label: "synthetic", status: "ACTIVE" },
    repo
  );
  cleanups.push(async () => {
    library.close();
    session.close();
    repo.close();
    await Dexie.delete(name);
  });
  return { library, repo };
}

// Pointer handling (coalesced samples, palm rejection, pinch, pan) is tested on the shared InkCanvas in
// __tests__/app/pdf-reader/ink-canvas.test.tsx; this file keeps the saving invariant under live strokes.
describe("Sylf Notes handwriting smoothness & zero-interruption invariants", () => {
  it("keeps memoryPending at 0 during healthy saving writes while surfacing failed journal writes and retained capsules", async () => {
    let failWrites = false;
    const { library, repo } = await setupLibrary((point) => {
      if (failWrites && point === "before-write") {
        throw new Error("QuotaExceededError: synthetic disk full");
      }
    });
    const docId = await library.create("Physics Lecture", "notebook", null, "ink");
    const layers = await library.ensurePageLayers(docId);
    const inkLease = await library.open(docId, layers.page.pageId, "ink");
    const ink = new InkModel(inkLease.stream.doc);

    // Normal in-flight stroke writes enter "saving" with pending updates,
    // which must NOT trigger unacknowledged recovery banners (memoryPending === 0).
    ink.begin(penBrush);
    ink.append(
      Array.from({ length: 80 }, (_, i) => [
        40 + i * 2,
        100 + Math.sin(i / 4) * 10,
        0.5,
        i * 8,
        0,
        0,
        0,
        0,
      ])
    );
    expect(inkLease.stream.status().pending).toBeGreaterThan(0);
    expect(library.snapshot().memoryPending).toBe(0);
    // Explicit recovery snapshot export still captures in-flight open streams.
    expect(library.recoverySnapshots().length).toBeGreaterThan(0);

    ink.finish();
    await inkLease.stream.flush();
    expect(library.snapshot().memoryPending).toBe(0);

    // Genuine storage/quota write failure MUST surface memoryPending > 0, and clear on retry.
    failWrites = true;
    ink.begin(penBrush);
    ink.append(
      Array.from({ length: 80 }, (_, i) => [
        50 + i * 2,
        220,
        0.6,
        i * 8,
        0,
        0,
        0,
        0,
      ])
    );
    ink.finish();
    await expect(inkLease.stream.flush()).rejects.toThrow(
      /Device persistence failed/
    );
    expect(inkLease.stream.status().state).toBe("failed");
    expect(library.snapshot().memoryPending).toBeGreaterThan(0);

    failWrites = false;
    await inkLease.stream.retry();
    expect(inkLease.stream.status().state).toBe("local-durable");
    expect(library.snapshot().memoryPending).toBe(0);

    // Releasing an unflushed stream retains a capsule (memoryPending > 0) until recovered.
    ink.begin(penBrush);
    ink.append(
      Array.from({ length: 80 }, (_, i) => [
        60 + i * 2,
        320,
        0.6,
        i * 8,
        0,
        0,
        0,
        0,
      ])
    );
    ink.close();
    inkLease.release();
    expect(library.snapshot().memoryPending).toBeGreaterThan(0);
    await recoverUnacknowledged(repo);
    await library.refresh();
    expect(library.snapshot().memoryPending).toBe(0);
  });
});
