/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buy, clearBackup, finishJob, loadHistory, loadWorld, readBackup, reconcile, restoreHistory, saveWorld, writeBackup } from "@/lib/world/client";
import { defaultDoc } from "@/lib/world/doc";

const doc = defaultDoc("Home");
const edited = { ...doc, name: "Changed" };
const fetchMock = vi.fn();
const answer = (status: number, body: unknown) => fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("reconcile", () => {
  const found = { ...doc, echoes: ["b", "a"] };
  it.each([
    ["no device copy", { doc, revision: 2 }, null, { use: "server", drop: false }],
    ["device copy already on the server", { doc: edited, revision: 3 }, { doc: edited, revision: 2 }, { use: "server", drop: true }],
    ["same island with finds in another order", { doc: found, revision: 3 }, { doc: { ...found, echoes: ["a", "b"] }, revision: 2 }, { use: "server", drop: true }],
    ["unsynced work on an unmoved server", { doc, revision: 2 }, { doc: edited, revision: 2 }, { use: "device", doc: edited }],
    ["work never saved anywhere", { doc: null, revision: 0 }, { doc: edited, revision: 0 }, { use: "device", doc: edited }],
    ["server row gone", { doc: null, revision: 0 }, { doc: edited, revision: 4 }, { use: "device", doc: edited }],
    ["both changed", { doc, revision: 3 }, { doc: edited, revision: 2 }, { use: "choose", device: edited }],
    ["server went backwards", { doc, revision: 1 }, { doc: edited, revision: 2 }, { use: "choose", device: edited }],
  ])("%s", (_name, server, backup, expected) => {
    expect(reconcile(server, backup)).toEqual(expected);
  });
});

describe("world client", () => {
  it("backs up before saving and clears only once the server confirms", async () => {
    fetchMock.mockImplementationOnce(async () => {
      expect(readBackup("7")).toEqual({ doc: edited, revision: 1 });
      return new Response(JSON.stringify({ revision: 2 }));
    });
    expect(await saveWorld("7", edited, 1)).toEqual({ status: "saved", revision: 2 });
    expect(readBackup("7")).toBeNull();
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "PUT", body: JSON.stringify({ doc: edited, revision: 1 }) });
  });

  it("keeps newer work written while a save was out", async () => {
    fetchMock.mockImplementationOnce(async () => {
      writeBackup("7", { ...edited, name: "Newer" }, 1);
      return new Response(JSON.stringify({ revision: 2 }));
    });
    await saveWorld("7", edited, 1);
    expect(readBackup("7")).toEqual({ doc: { ...edited, name: "Newer" }, revision: 2 });
  });

  it.each([
    [409, { code: "revision-conflict", doc, revision: 5 }, { status: "conflict", doc, revision: 5 }],
    [422, { code: "over-budget", missing: { stone: 4 } }, { status: "over-budget", missing: { stone: 4 } }],
    [401, {}, { status: "unauthorised" }],
    [503, { code: "world-unavailable" }, { status: "unavailable" }],
    [500, {}, { status: "offline" }],
    [429, {}, { status: "offline" }],
    [413, {}, { status: "unavailable" }],
  ])("keeps the device copy after a %i", async (status, body, expected) => {
    answer(status, body);
    expect(await saveWorld("7", edited, 1)).toEqual(expected);
    expect(readBackup("7")).not.toBeNull();
  });

  it("reports a lost connection, and saves even when storage is blocked", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    expect(await saveWorld("7", edited, 1)).toEqual({ status: "offline" });
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    answer(200, { revision: 1 });
    expect(await saveWorld("9", edited, 0)).toEqual({ status: "saved", revision: 1 });
    blocked.mockRestore();
  });

  it("ignores a device copy that cannot be read, and keeps accounts apart", () => {
    localStorage.setItem("sylf:world:7", "{nope");
    expect(readBackup("7")).toBeNull();
    writeBackup("7", edited, 1);
    expect(readBackup("8")).toBeNull();
    clearBackup("7");
    expect(readBackup("7")).toBeNull();
  });

  it("loads, including the player when saving is not available yet", async () => {
    const load = { doc: null, revision: 0, player: { name: "A", level: 1, rank: "E", studyMinutes: 0 }, allowance: { earth: 1, timber: 1, stone: 1, lumen: 1 } };
    answer(200, load);
    expect(await loadWorld()).toEqual({ status: "loaded", load });
    answer(503, { code: "world-unavailable", player: load.player, allowance: load.allowance });
    expect(await loadWorld()).toEqual({ status: "unavailable", load });
    answer(401, {});
    expect(await loadWorld()).toEqual({ status: "unauthorised" });
  });

  it("lists and restores earlier copies", async () => {
    answer(200, { versions: [] });
    expect(await loadHistory()).toEqual({ status: "loaded", versions: [] });
    answer(200, { revision: 4, doc });
    expect(await restoreHistory("v1", 3)).toEqual({ status: "saved", revision: 4, doc });
    answer(409, { doc, revision: 6 });
    expect(await restoreHistory("v1", 3)).toEqual({ status: "conflict", doc, revision: 6 });
    answer(404, {});
    expect(await restoreHistory("v1", 3)).toEqual({ status: "unavailable" });
  });
});

describe("buying and jobs", () => {
  const sent = () => fetchMock.mock.calls.map((call) => JSON.parse((call[1] as RequestInit).body as string));
  const done = { progress: { chapter: 1 }, allowance: { earth: 1, timber: 1, stone: 1, lumen: 1 } };

  it("asks again with the same request id until there is an answer", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    answer(500, {});
    answer(200, done);
    answer(200, done);
    expect(await buy("material:earth", 2)).toEqual({ status: "offline" });
    expect(await buy("material:earth", 2)).toEqual({ status: "offline" });
    expect(await buy("material:earth", 2)).toEqual({ status: "ok", ...done });
    await buy("material:earth", 2);
    const ids = sent().map((body) => body.requestId);
    expect(new Set(ids.slice(0, 3)).size).toBe(1);
    expect(ids[3]).not.toBe(ids[0]);
    expect(sent()[0]).toEqual({ sku: "material:earth", quantity: 2, requestId: ids[0] });
  });

  it("passes on why something was refused", async () => {
    const missing = [{ id: "days", have: 1, need: 3 }];
    answer(409, { code: "not-ready", error: "Not yet.", missing });
    expect(await finishJob("lamplighter")).toEqual({ status: "refused", code: "not-ready", message: "Not yet.", missing });
    answer(503, { code: "world-unavailable" });
    expect(await finishJob("lamplighter")).toEqual({ status: "unavailable" });
    answer(422, { code: "not-owned", items: ["prop:sofa"] });
    expect(await saveWorld("7", edited, 1)).toEqual({ status: "not-owned", items: ["prop:sofa"] });
  });
});
