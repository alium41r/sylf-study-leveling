import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { createBackendClient, type Transport } from "./client";
import { createBackend } from "./compose";
import { BackendError } from "./errors";
import {
  createPerfCollector,
  isPerfEnvEnabled,
  normalizePerfResourceKey,
  normalizePerfRoute,
  normalizePerfTags,
  utf8ByteLength,
} from "./perf";
import { createResourceStore } from "./resources";

const schema = z.object({ ok: z.boolean(), note: z.string().optional() });
const settle = () => new Promise((done) => setTimeout(done, 0));

describe("perf collector enablement & no-op when disabled", () => {
  const prevExpo = process.env.EXPO_PUBLIC_SYLF_PERF;
  const prevSylf = process.env.SYLF_PERF;

  afterEach(() => {
    if (prevExpo === undefined) delete process.env.EXPO_PUBLIC_SYLF_PERF;
    else process.env.EXPO_PUBLIC_SYLF_PERF = prevExpo;
    if (prevSylf === undefined) delete process.env.SYLF_PERF;
    else process.env.SYLF_PERF = prevSylf;
  });

  it("is off by default when env flags are unset", () => {
    delete process.env.EXPO_PUBLIC_SYLF_PERF;
    delete process.env.SYLF_PERF;
    expect(isPerfEnvEnabled()).toBe(false);
    const perf = createPerfCollector();
    expect(perf.enabled).toBe(false);
  });

  it("enables from EXPO_PUBLIC_SYLF_PERF=1 or SYLF_PERF=1", () => {
    delete process.env.SYLF_PERF;
    process.env.EXPO_PUBLIC_SYLF_PERF = "1";
    expect(isPerfEnvEnabled()).toBe(true);
    expect(createPerfCollector().enabled).toBe(true);

    delete process.env.EXPO_PUBLIC_SYLF_PERF;
    process.env.SYLF_PERF = "1";
    expect(isPerfEnvEnabled()).toBe(true);
    expect(createPerfCollector().enabled).toBe(true);
  });

  it("is a strict no-op when disabled and never calls the clock from client/resources", async () => {
    const clock = vi.fn(() => 100);
    const perf = createPerfCollector({ enabled: false, now: clock });
    const listener = vi.fn();
    perf.subscribe(listener);

    const api = createBackendClient({
      transport: async () => Response.json({ ok: true }),
      perf,
    });
    const store = createResourceStore({ perf });
    const res = store.resource({ key: "user-stats", load: async () => api.get("/api/user/stats", schema) });
    res.subscribe(() => undefined);
    await settle();

    perf.recordRequest({
      route: "/api/user/stats",
      method: "GET",
      startMs: 1,
      ttfbMs: 1,
      totalMs: 2,
      payloadBytes: 10,
      status: 200,
      outcome: "ok",
      deduped: false,
      attempts: 1,
      retries: 0,
    });
    perf.recordResource({
      key: "user-stats",
      tags: ["progress"],
      startMs: 1,
      subscribeToFirstDataMs: 2,
      cacheHit: "none",
      staleServe: false,
      networkRefreshMs: 2,
      fromStatus: "idle",
      toStatus: "ready",
    });

    expect(clock).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
    const snap = perf.snapshot();
    expect(snap.enabled).toBe(false);
    expect(snap.requests).toHaveLength(0);
    expect(snap.resources).toHaveLength(0);
    expect(snap.dropped).toEqual({ requests: 0, resources: 0 });
  });

  it("supports runtime toggle via setEnabled", async () => {
    let t = 0;
    const perf = createPerfCollector({ enabled: false, now: () => (t += 5) });
    const api = createBackendClient({ transport: async () => Response.json({ ok: true }), perf });

    await api.get("/api/user/stats", schema);
    expect(perf.snapshot().requests).toHaveLength(0);

    perf.setEnabled(true);
    await api.get("/api/user/stats", schema);
    expect(perf.snapshot().requests).toHaveLength(1);

    perf.setEnabled(false);
    await api.get("/api/user/stats", schema);
    expect(perf.snapshot().requests).toHaveLength(1);
  });
});

describe("PII-free route, key, and tag normalization", () => {
  it("strips numeric IDs, UUIDs, tokens, emails, and usernames while preserving route shape", () => {
    expect(normalizePerfRoute("/api/quests/42")).toBe("/api/quests/:id");
    expect(normalizePerfRoute("/api/conversations/17/messages/987")).toBe("/api/conversations/:id/messages/:id");
    expect(normalizePerfRoute("/api/sessions/3f2b1c9e-8a7d-4e6f-9b0a-1c2d3e4f5a6b")).toBe("/api/sessions/:uuid");
    expect(normalizePerfRoute("/api/profile/alice_quill")).toBe("/api/profile/:username");
    expect(normalizePerfRoute("/api/profile/customization")).toBe("/api/profile/customization");
    expect(normalizePerfRoute("/api/user/connections/google")).toBe("/api/user/connections/:provider");
    expect(normalizePerfRoute("/api/users/search?q=alice@example.com")).toBe("/api/users/search");
    expect(normalizePerfRoute("/api/users/alice@example.com")).toBe("/api/users/:id");
    expect(normalizePerfRoute("https://sylf.example/api/quests/99?token=eyJhbGciOiJIUzI1NiJ9.abc.def#frag")).toBe("/api/quests/:id");
    expect(normalizePerfRoute("/api/sessions/eyJhbGciOiJIUzI1NiJ9.payload12345.sig")).toBe("/api/sessions/:id");
    // Planner & focus-background short non-UUID/non-CUID IDs redacted while static sub-routes stay readable.
    expect(normalizePerfRoute("/api/planner/plan_abc/documents")).toBe("/api/planner/:id/documents");
    expect(normalizePerfRoute("/api/planner/plan_abc/operations/op_xyz")).toBe("/api/planner/:id/operations/:id");
    expect(normalizePerfRoute("/api/planner/plan_abc/commit")).toBe("/api/planner/:id/commit");
    expect(normalizePerfRoute("/api/planner/capabilities")).toBe("/api/planner/capabilities");
    expect(normalizePerfRoute("/api/planner/workspace")).toBe("/api/planner/workspace");
    expect(normalizePerfRoute("/api/planner/studio")).toBe("/api/planner/studio");
    expect(normalizePerfRoute("/api/focus-backgrounds/bg_abc/image")).toBe("/api/focus-backgrounds/:id/image");
    expect(normalizePerfRoute("/api/user/focus-backgrounds/bg_abc")).toBe("/api/user/focus-backgrounds/:id");
    expect(normalizePerfRoute("/api/focus-backgrounds/preference")).toBe("/api/focus-backgrounds/preference");
  });

  it("keeps allowlisted safe query flags and drops or redacts everything else", () => {
    expect(normalizePerfRoute("/api/user/detailed-stats?summary=true")).toBe("/api/user/detailed-stats?summary=true");
    expect(normalizePerfRoute("/api/subjects?totals=1")).toBe("/api/subjects?totals=1");
    expect(normalizePerfRoute("/api/quests?all=true&limit=50&cursor=901")).toBe("/api/quests?all=true&cursor=*&limit=50");
    expect(normalizePerfRoute("/api/calendar/personal?start=2026-11-01&end=2026-11-02")).toBe("/api/calendar/personal?end=*&start=*");
    expect(normalizePerfRoute("/api/system-messages?type=DAILY_BRIEFING&global=true&limit=1&unreadOnly=true")).toBe(
      "/api/system-messages?global=true&limit=1&type=DAILY_BRIEFING&unreadOnly=true",
    );
    expect(normalizePerfRoute("/api/system-messages?sessionId=88&limit=50")).toBe("/api/system-messages?limit=50&sessionId=*");
    expect(normalizePerfRoute("/api/auth/check-username?username=secret_person")).toBe("/api/auth/check-username");
    expect(normalizePerfRoute("/api/auth/native/oauth/start?provider=google&challenge=abc123&redirect=sylf://cb")).toBe(
      "/api/auth/native/oauth/start",
    );
    // Unsafe values on allowlisted keys are dropped rather than leaked.
    expect(normalizePerfRoute("/api/quests?summary=alice@example.com&limit=notanumber&type=hello world!")).toBe("/api/quests");
  });

  it("strips usernames, IDs, dates, UUIDs, and emails from resource keys and sanitizes tags", () => {
    expect(normalizePerfResourceKey("profile-alice_quill")).toBe("profile-:username");
    expect(normalizePerfResourceKey("party-room-42")).toBe("party-room-:id");
    expect(normalizePerfResourceKey("sylvie-thread-19")).toBe("sylvie-thread-:id");
    expect(normalizePerfResourceKey("focus-quest-detail-77")).toBe("focus-quest-detail-:id");
    expect(normalizePerfResourceKey("plan-month-2026-11")).toBe("plan-month-:year-:month");
    expect(normalizePerfResourceKey("user-alice@example.com-3f2b1c9e-8a7d-4e6f-9b0a-1c2d3e4f5a6b")).toBe("user-:redacted-:uuid");
    expect(normalizePerfResourceKey("home-today")).toBe("home-today");
    expect(normalizePerfTags(["today", "progress", "bad tag with spaces", "a".repeat(40)])).toEqual(["today", "progress"]);
  });

  it("computes UTF-8 byte lengths accurately without TypedArray allocations", () => {
    expect(utf8ByteLength("")).toBe(0);
    expect(utf8ByteLength("hello")).toBe(5);
    expect(utf8ByteLength("café")).toBe(5); // é is 2 bytes
    expect(utf8ByteLength("こんにちは")).toBe(15); // 5 chars * 3 bytes
    expect(utf8ByteLength("🔥")).toBe(4); // surrogate pair = 4 bytes
    expect(utf8ByteLength("\ud800")).toBe(3); // lone high surrogate at end
    expect(utf8ByteLength("\ud800a")).toBe(4); // lone high surrogate does not swallow 'a'
  });
});

describe("client request instrumentation", () => {
  it("records TTFB, total duration, exact UTF-8 payloadBytes, status, and retries", async () => {
    let clock = 1000;
    const perf = createPerfCollector({ enabled: true, now: () => clock });
    let call = 0;
    const payload = JSON.stringify({ ok: true, note: "café" });
    const transport: Transport = async () => {
      call++;
      clock += 25; // headers arrive after 25ms
      if (call === 1) return new Response("{}", { status: 503 });
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        text: async () => {
          clock += 10; // body read takes 10ms
          return payload;
        },
      } as unknown as Response;
    };

    const api = createBackendClient({
      transport,
      sleep: async () => { clock += 50; },
      random: () => 0.5,
      perf,
    });

    const data = await api.get("/api/quests/77?summary=true&q=secret", schema);
    expect(data).toEqual({ ok: true, note: "café" });

    const [event] = perf.snapshot().requests;
    expect(event).toMatchObject({
      kind: "request",
      route: "/api/quests/:id?summary=true",
      method: "GET",
      startMs: 1000,
      ttfbMs: 25,
      totalMs: 110, // 25 + 50 (retry sleep) + 25 (2nd headers) + 10 (body)
      payloadBytes: utf8ByteLength(payload),
      status: 200,
      outcome: "ok",
      deduped: false,
      attempts: 2,
      retries: 1,
    });
  });

  it("records deduped concurrent reads separately from the primary flight", async () => {
    let clock = 0;
    const perf = createPerfCollector({ enabled: true, now: () => (clock += 10) });
    const transport = vi.fn<Transport>(async () => {
      await settle();
      return Response.json({ ok: true });
    });
    const api = createBackendClient({ transport, perf });

    await Promise.all([
      api.get("/api/user/stats", schema),
      api.get("/api/user/stats", schema),
      api.get("/api/user/stats", schema),
    ]);

    expect(transport).toHaveBeenCalledTimes(1);
    const events = perf.snapshot().requests;
    expect(events).toHaveLength(3);
    expect(events.filter((e) => !e.deduped)).toHaveLength(1);
    expect(events.filter((e) => e.deduped)).toHaveLength(2);
    const primary = events.find((e) => !e.deduped)!;
    expect(primary.attempts).toBe(1);
    expect(primary.ttfbMs).not.toBeNull();
    for (const joined of events.filter((e) => e.deduped)) {
      expect(joined.attempts).toBe(0);
      expect(joined.retries).toBe(0);
      expect(joined.ttfbMs).toBeNull();
      expect(joined.outcome).toBe("ok");
    }
  });

  it("records send, upload, stream, fetch, contract errors, and cancellations", async () => {
    let clock = 0;
    const perf = createPerfCollector({ enabled: true, now: () => (clock += 5) });
    const encoder = new TextEncoder();
    const transport: Transport = async (path) => {
      if (path.includes("stream")) {
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode("chunk-1"));
              controller.enqueue(encoder.encode("chunk-2"));
              controller.close();
            },
          }),
        );
      }
      if (path.includes("bad-contract")) return Response.json({ wrong: 1 });
      return Response.json({ ok: true }, { headers: { "content-length": "11" } });
    };
    const api = createBackendClient({ transport, perf });

    await api.send("PATCH", "/api/quests/12", { body: { status: "COMPLETED" }, schema });
    await api.upload("/api/uploads/55", new FormData(), { schema });
    await api.stream("/api/planner/studio/stream", { method: "POST" }, () => undefined);
    await api.fetch("/api/sessions", { method: "POST" });

    await expect(api.get("/api/bad-contract", schema, { retries: 0 })).rejects.toBeInstanceOf(BackendError);

    const aborted = new AbortController();
    aborted.abort();
    await expect(api.get("/api/user/stats", schema, { signal: aborted.signal })).rejects.toBeInstanceOf(BackendError);

    const events = perf.snapshot().requests;
    expect(events).toHaveLength(6);
    expect(events[0]).toMatchObject({ method: "PATCH", route: "/api/quests/:id", outcome: "ok", status: 200 });
    expect(events[1]).toMatchObject({ method: "POST", route: "/api/uploads/:id", outcome: "ok", status: 200 });
    expect(events[2]).toMatchObject({ method: "POST", route: "/api/planner/studio/stream", outcome: "ok", payloadBytes: 14 });
    expect(events[3]).toMatchObject({ method: "POST", route: "/api/sessions", outcome: "ok", status: 200, payloadBytes: 11 });
    expect(events[4]).toMatchObject({ route: "/api/bad-contract", outcome: "error", errorKind: "contract" });
    expect(events[5]).toMatchObject({ route: "/api/user/stats", outcome: "cancelled", errorKind: "cancelled", attempts: 0 });
  });
});

describe("resource timing instrumentation", () => {
  it("records cold miss, memory cache hit, and stale-while-revalidate refresh with PII-free keys", async () => {
    let clock = 100;
    const perf = createPerfCollector({ enabled: true, now: () => clock });
    const store = createResourceStore({ now: () => clock, perf });

    const resource = store.resource({
      key: "profile-alice_quill",
      tags: ["profile", "circle"],
      ttlMs: 1000,
      load: async () => {
        clock += 40;
        return { name: "Alice" };
      },
    });

    // 1. Cold miss.
    const unsub1 = resource.subscribe(() => undefined);
    await settle();
    expect(perf.snapshot().resources).toHaveLength(1);
    expect(perf.snapshot().resources[0]).toMatchObject({
      kind: "resource",
      key: "profile-:username",
      tags: ["profile", "circle"],
      cacheHit: "none",
      staleServe: false,
      subscribeToFirstDataMs: 40,
      networkRefreshMs: 40,
      fromStatus: "idle",
      toStatus: "ready",
    });

    // 2. Re-subscribe within TTL -> instant memory cache hit, no network.
    unsub1();
    clock += 100;
    const unsub2 = resource.subscribe(() => undefined);
    await settle();
    expect(perf.snapshot().resources).toHaveLength(2);
    expect(perf.snapshot().resources[1]).toMatchObject({
      key: "profile-:username",
      cacheHit: "memory",
      staleServe: false,
      subscribeToFirstDataMs: 0,
      networkRefreshMs: null,
      fromStatus: "ready",
      toStatus: "ready",
    });

    // 3. Invalidate while watched -> stale serve from memory + network refresh.
    store.invalidate("profile");
    await settle();
    expect(perf.snapshot().resources).toHaveLength(3);
    expect(perf.snapshot().resources[2]).toMatchObject({
      key: "profile-:username",
      cacheHit: "memory",
      staleServe: true,
      subscribeToFirstDataMs: 0,
      networkRefreshMs: 40,
      fromStatus: "ready",
      toStatus: "ready",
    });
    unsub2();
  });
});

describe("ring buffer bounds, summaries, and compose wiring", () => {
  it("evicts oldest entries past capacity, tracks dropped counts, and aggregates summaries", () => {
    const perf = createPerfCollector({ enabled: true, capacity: 3, now: () => 500 });
    for (let i = 1; i <= 5; i++) {
      perf.recordRequest({
        route: `/api/quests/${i}`,
        method: "GET",
        startMs: i * 10,
        ttfbMs: i * 5,
        totalMs: i * 10,
        payloadBytes: 100,
        status: 200,
        outcome: "ok",
        deduped: false,
        attempts: 1,
        retries: 0,
      });
    }
    const snap = perf.snapshot();
    expect(snap.requests).toHaveLength(3);
    expect(snap.requests.map((r) => r.startMs)).toEqual([30, 40, 50]);
    expect(snap.dropped).toEqual({ requests: 2, resources: 0 });
    expect(snap.summary.routes).toEqual([
      {
        route: "/api/quests/:id",
        method: "GET",
        count: 3,
        okCount: 3,
        errorCount: 0,
        cancelledCount: 0,
        dedupedCount: 0,
        totalRetries: 0,
        avgTtfbMs: 20,
        avgTotalMs: 40,
        p50TotalMs: 40,
        p95TotalMs: 50,
        maxTotalMs: 50,
        totalPayloadBytes: 300,
      },
    ]);

    perf.clear();
    expect(perf.snapshot().requests).toHaveLength(0);
    expect(perf.snapshot().dropped).toEqual({ requests: 0, resources: 0 });
  });

  it("wires perf collector onto createBackend and shares it across client and resources", async () => {
    const perf = createPerfCollector({ enabled: true, now: () => 10 });
    const preferences = { getItem: () => null, setItem: () => undefined };
    const stubUser = {
      id: 1,
      email: "perf@local.test",
      username: "perf_user",
      name: "Perf",
      scholarId: null,
      verificationStatus: "VERIFIED" as const,
      hunterRank: "E",
      level: 1,
      hasCompletedOnboarding: true,
      avatarUrl: null,
    };
    const backend = createBackend({
      gateway: {
        transport: async () => Response.json({ ok: true }),
        restore: async () => null,
        signIn: async () => stubUser,
        register: async () => stubUser,
        signInWithProvider: async () => stubUser,
        requestPasswordReset: async () => undefined,
        signOut: async () => undefined,
        ping: async () => true,
      },
      preferences,
      perf,
    });

    expect(backend.perf).toBe(perf);
    const res = backend.resources.resource({
      key: "home-today",
      tags: ["today"],
      load: (signal) => backend.client.get("/api/quests", schema, { signal }),
    });
    const unsub = res.subscribe(() => undefined);
    await settle();
    unsub();

    const snap = backend.perf.snapshot();
    expect(snap.requests).toHaveLength(1);
    expect(snap.resources).toHaveLength(1);
    expect(snap.requests[0].route).toBe("/api/quests");
    expect(snap.resources[0].key).toBe("home-today");
  });
});

describe("Hermes portability", () => {
  it("works when structuredClone, CustomEvent, AbortSignal.throwIfAborted, and DOM window APIs are absent", async () => {
    const originals = {
      structuredClone: globalThis.structuredClone,
      CustomEvent: globalThis.CustomEvent,
      throwIfAborted: AbortSignal.prototype.throwIfAborted,
      window: (globalThis as { window?: unknown }).window,
    };

    Reflect.deleteProperty(globalThis, "structuredClone");
    Reflect.deleteProperty(globalThis, "CustomEvent");
    Reflect.deleteProperty(AbortSignal.prototype, "throwIfAborted");
    (globalThis as { window?: unknown }).window = {};

    try {
      const perf = createPerfCollector({ enabled: true });
      const api = createBackendClient({
        transport: async () => Response.json({ ok: true }),
        perf,
      });
      const store = createResourceStore({ perf });
      const res = store.resource({
        key: "home-today",
        tags: ["today"],
        load: (signal) => api.get("/api/quests?all=true&limit=20&q=private", schema, { signal }),
      });
      const unsub = res.subscribe(() => undefined);
      await settle();
      unsub();

      const snap = perf.snapshot();
      expect(snap.requests).toHaveLength(1);
      expect(snap.requests[0].route).toBe("/api/quests?all=true&limit=20");
      expect(snap.resources).toHaveLength(1);
      expect(snap.resources[0].key).toBe("home-today");
    } finally {
      globalThis.structuredClone = originals.structuredClone;
      globalThis.CustomEvent = originals.CustomEvent;
      AbortSignal.prototype.throwIfAborted = originals.throwIfAborted;
      if (originals.window === undefined) Reflect.deleteProperty(globalThis, "window");
      else (globalThis as { window?: unknown }).window = originals.window;
    }
  });
});
