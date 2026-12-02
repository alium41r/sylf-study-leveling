// Repeatable Phase 0 baseline measurement runner for Sylf Native.
// Measures:
//   1. Per-route server timings from localhost (cold + warm TTFB, total ms, UTF-8 payload bytes, mutations).
//   2. Real Electron window journeys with ?sylfPerf=1 enabled:
//      - Cold launch to Home usable (pre-authenticated encrypted vault, matching a real returning user)
//      - Warm screen switches (Home -> Workspace -> Notes -> World -> Home -> Plan -> Home)
//      - Mutation tap-to-visible (quest tick on Home Today + schedule edit)
//
// Designed for 8 GB RAM machines: runs one process at a time and cleans up all child processes and temp dirs.
//
// Usage (from native/):
//   node tooling/checks/perf-baseline.mjs [--origin http://127.0.0.1:3111] [--fixture] [--runs 3] [--routes-only] [--dev] [--out <path>]
//
// If --origin is omitted and --fixture is not passed, starts a disposable local server via
// scripts/test/run-backend-local.mjs --serve (requires Docker running and either a Next.js build or --dev)
// and stops it cleanly on exit. Pass --fixture to use the in-memory loopback fixture when Docker is unavailable
// (measures real Electron client boot, waterfalls, screen switches, and UI mutations; server SQL timings are fixture-only).

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { evaluateReportBudgets, PERF_BUDGETS } from "./check-perf-budgets.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const nativeRoot = path.resolve(here, "../..");
const repoRoot = path.resolve(nativeRoot, "..");
const webDist = path.join(nativeRoot, "apps/sylf/dist");
const electronBin = path.join(nativeRoot, "node_modules/.bin", process.platform === "win32" ? "electron.cmd" : "electron");

const BUDGETS = {
  coldLaunchToHomeUsableMs: PERF_BUDGETS.coldLaunchWallMaxMs,
  warmLaunchToHomeUsableMs: PERF_BUDGETS.warmLaunchWallMaxMs,
  warmScreenSwitchMs: PERF_BUDGETS.warmSwitchMaxMs,
  mutationTapToVisibleMs: PERF_BUDGETS.questTickUiMaxMs,
  coldHttpRequestsMax: PERF_BUDGETS.coldHttpRequestsMax,
  warmHttpRequestsMax: PERF_BUDGETS.warmHttpRequestsMax,
  warmDiskHitsMin: PERF_BUDGETS.warmDiskHitsMin,
};

const args = process.argv.slice(2);
const hasFlag = (flag) => args.includes(flag);
const flagValue = (flag, fallback = null) => {
  const prefix = `${flag}=`;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
    if (arg === flag && i + 1 < args.length) return args[i + 1];
  }
  return fallback;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const roundMs = (value) => Math.round(value * 100) / 100;

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return roundMs(sorted[idx]);
}

function average(values) {
  if (!values.length) return 0;
  return roundMs(values.reduce((sum, n) => sum + n, 0) / values.length);
}

function localDay(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function sanitizeRouteLabel(rawPath) {
  const [pathname, query = ""] = rawPath.split("?");
  const cleanedPath = pathname
    .split("/")
    .map((seg) => (/^\d+$/.test(seg) ? ":id" : /^[0-9a-f-]{36}$/i.test(seg) ? ":uuid" : seg))
    .join("/");
  if (!query) return cleanedPath;
  const kept = query
    .split("&")
    .filter(Boolean)
    .map((pair) => {
      const [k, v = ""] = pair.split("=");
      if (["summary", "totals", "all", "unreadOnly", "global", "limit", "type"].includes(k)) return `${k}=${v}`;
      if (["start", "end", "year", "month", "cursor"].includes(k)) return `${k}=*`;
      return null;
    })
    .filter(Boolean)
    .sort();
  return kept.length ? `${cleanedPath}?${kept.join("&")}` : cleanedPath;
}

async function waitForServer(origin, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${origin}/api/auth/native/ping`, { cache: "no-store" });
      if (response.status < 500) return;
    } catch {
      /* Server not listening yet. */
    }
    await sleep(400);
  }
  throw new Error(`Local backend at ${origin} did not become ready within ${Math.round(timeoutMs / 1000)} s.`);
}

async function timedRequest(origin, pathname, { method = "GET", token = null, body = undefined } = {}) {
  const headers = {
    "User-Agent": "sylf-perf-baseline/1.0",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
  };
  const started = performance.now();
  const response = await fetch(`${origin}${pathname}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const ttfbMs = roundMs(performance.now() - started);
  const text = await response.text();
  const totalMs = roundMs(performance.now() - started);
  const payloadBytes = Buffer.byteLength(text, "utf8");
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* Non-JSON response. */
  }
  return { status: response.status, ok: response.ok, ttfbMs, totalMs, payloadBytes, json };
}

/** Phase A: Sequential localhost per-route and mutation timing against the local server (or loopback fixture). */
async function measureRoutes(origin, runs, { fixtureLogin = null } = {}) {
  let email;
  let password;
  let token;
  let httpQuestId = null;
  let uiQuestId = null;

  if (fixtureLogin) {
    email = fixtureLogin.identifier;
    password = fixtureLogin.password;
    const loggedIn = await timedRequest(origin, "/api/auth/native/login", {
      method: "POST",
      body: { identifier: email, password },
    });
    if (!loggedIn.ok || !loggedIn.json?.session?.accessToken) {
      throw new Error(`Could not sign in to loopback fixture (HTTP ${loggedIn.status}).`);
    }
    token = loggedIn.json.session.accessToken;
    const todayQuests = await timedRequest(origin, "/api/quests", { token });
    const list = Array.isArray(todayQuests.json) ? todayQuests.json : [];
    const openQuests = list.filter((q) => q.status !== "COMPLETED");
    uiQuestId = openQuests[0]?.id ?? null;
    httpQuestId = openQuests[1]?.id ?? null;
  } else {
    const tag = `${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
    email = `perf_${tag}@local.test`;
    const username = `perf_${tag}`.slice(0, 24);
    password = `Perf-${tag}-Password1!`;

    const registered = await timedRequest(origin, "/api/auth/native/register", {
      method: "POST",
      body: { email, password, name: "Perf Baseline", username, timezone: "UTC", clientName: "Sylf Perf Baseline" },
    });
    if (!registered.ok || !registered.json?.session?.accessToken) {
      throw new Error(`Could not register perf baseline account (HTTP ${registered.status}).`);
    }
    token = registered.json.session.accessToken;

    // Complete onboarding with one subject and create two sample quests (one for HTTP tick, one for Electron UI tick).
    await timedRequest(origin, "/api/user/onboarding", {
      method: "POST",
      token,
      body: { subjects: [{ name: "Mathematics" }], timezone: "UTC", classId: "class_scholar" },
    });

    const subjectsRes = await timedRequest(origin, "/api/subjects", { token });
    const firstSubjectId = Array.isArray(subjectsRes.json) ? subjectsRes.json[0]?.id : subjectsRes.json?.subjects?.[0]?.id ?? null;

    const todayStr = localDay(new Date());
    const createQuest = async (title) => {
      const res = await timedRequest(origin, "/api/quests", {
        method: "POST",
        token,
        body: { title, scheduledFor: todayStr, targetMinutes: 25, ...(firstSubjectId ? { subjectId: firstSubjectId } : {}) },
      });
      return res.json?.id ?? res.json?.quest?.id ?? null;
    };
    httpQuestId = await createQuest("Baseline HTTP Quest");
    uiQuestId = await createQuest("Baseline UI Quest");
  }

  const today = new Date();
  const todayStr = localDay(today);
  const tomorrowStr = localDay(addDays(today, 1));

  const readPaths = [
    "/api/native/home",
    "/api/user/stats",
    "/api/quests",
    "/api/user/study-schedule",
    `/api/calendar/personal?start=${todayStr}&end=${tomorrowStr}`,
    "/api/user/detailed-stats?summary=true",
    "/api/subjects",
    "/api/subjects?totals=1",
    "/api/sessions?limit=20",
    "/api/friends",
    "/api/friends/requests",
    "/api/focus-party",
    "/api/achievements",
    "/api/goals",
    "/api/acoustics",
    "/api/insights",
    "/api/system-messages?type=DAILY_BRIEFING&global=true&limit=1&unreadOnly=true",
    "/api/chats?limit=20",
    `/api/calendar/month?year=${today.getFullYear()}&month=${today.getMonth() + 1}`,
    "/api/quests?all=true&limit=50",
    "/api/planner/capabilities",
    "/api/user/earned-this-week",
    "/api/cosmetics",
  ];

  const routes = [];
  for (const rawPath of readPaths) {
    const cold = await timedRequest(origin, rawPath, { token });
    const warmSamples = [];
    for (let i = 0; i < runs; i++) {
      warmSamples.push(await timedRequest(origin, rawPath, { token }));
    }
    routes.push({
      method: "GET",
      route: sanitizeRouteLabel(rawPath),
      status: cold.status,
      coldTtfbMs: cold.ttfbMs,
      coldTotalMs: cold.totalMs,
      warmAvgTtfbMs: average(warmSamples.map((s) => s.ttfbMs)),
      warmAvgTotalMs: average(warmSamples.map((s) => s.totalMs)),
      warmP50Ms: percentile(warmSamples.map((s) => s.totalMs), 0.5),
      warmP95Ms: percentile(warmSamples.map((s) => s.totalMs), 0.95),
      payloadBytes: cold.payloadBytes,
    });
  }

  // Mutation timings from localhost.
  const mutations = [];
  const schedulePatch = await timedRequest(origin, "/api/user/study-schedule", {
    method: "PATCH",
    token,
    body: { dailyGoalMinutes: 90 },
  });
  mutations.push({
    name: "schedule.update",
    method: "PATCH",
    route: "/api/user/study-schedule",
    status: schedulePatch.status,
    ttfbMs: schedulePatch.ttfbMs,
    totalMs: schedulePatch.totalMs,
    payloadBytes: schedulePatch.payloadBytes,
  });

  if (httpQuestId) {
    const questPatch = await timedRequest(origin, `/api/quests/${httpQuestId}`, {
      method: "PATCH",
      token,
      body: { status: "COMPLETED" },
    });
    mutations.push({
      name: "quest.tick",
      method: "PATCH",
      route: "/api/quests/:id",
      status: questPatch.status,
      ttfbMs: questPatch.ttfbMs,
      totalMs: questPatch.totalMs,
      payloadBytes: questPatch.payloadBytes,
    });
  }

  const sessionKey = crypto.randomUUID();
  const startedAt = new Date(Date.now() - 90_000).toISOString();
  const sessionStart = await timedRequest(origin, "/api/sessions", {
    method: "POST",
    token,
    body: { executionProtocol: 2, clientSessionKey: sessionKey, startedAt },
  });
  mutations.push({
    name: "session.start",
    method: "POST",
    route: "/api/sessions",
    status: sessionStart.status,
    ttfbMs: sessionStart.ttfbMs,
    totalMs: sessionStart.totalMs,
    payloadBytes: sessionStart.payloadBytes,
  });
  if (sessionStart.ok && sessionStart.json?.id) {
    const sessionEnd = await timedRequest(origin, "/api/sessions", {
      method: "PATCH",
      token,
      body: {
        executionTransition: {
          schemaVersion: 2,
          sessionId: sessionStart.json.id,
          action: "END",
          expectedExecutionVersion: sessionStart.json.execution?.executionVersion ?? 1,
          idempotencyKey: crypto.randomUUID(),
          cumulativeFocusSeconds: 65,
          cumulativeBreakSeconds: 0,
        },
      },
    });
    mutations.push({
      name: "session.finish",
      method: "PATCH",
      route: "/api/sessions",
      status: sessionEnd.status,
      ttfbMs: sessionEnd.ttfbMs,
      totalMs: sessionEnd.totalMs,
      payloadBytes: sessionEnd.payloadBytes,
    });
  }

  return {
    routes,
    mutations,
    // Credentials stay strictly in memory/temp file for the Electron driver and are never written to reports.
    credentials: { identifier: email, password, uiQuestId },
  };
}

/** Phase B (runs inside Electron when spawned with --electron-driver). */
async function runElectronDriver() {
  const { app, BrowserWindow, net, protocol, safeStorage, session } = await import("electron");
  const { APP_ORIGIN, CONTENT_SECURITY_POLICY, SCHEME, SECURE_WEB_PREFERENCES, isAppPermission, isAppUrl, resolveInside } =
    await import("../../apps/desktop/src/security.mjs");
  const { createBackendProxy } = await import("../../apps/desktop/src/backend-proxy.mjs");
  const { createSessionVault } = await import("../../apps/desktop/src/session-vault.mjs");

  const configPath = flagValue("--config");
  if (!configPath) throw new Error("Missing --config for --electron-driver.");
  const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  const { origin, resultPath, profileDir, credentials, latencyMs = 0 } = config;

  app.setPath("userData", profileDir);
  protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true, stream: true } }]);
  app.enableSandbox();

  const finish = (payload, exitCode = 0) => {
    try {
      fs.writeFileSync(resultPath, JSON.stringify(payload, null, 2) + "\n");
    } catch {
      /* Ignore write failure during forced exit. */
    }
    app.exit(exitCode);
  };

  const guard = setTimeout(() => finish({ passed: false, error: "Electron baseline driver timed out after 180 s." }, 1), 180_000);

  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-navigate", (event, url) => { if (!isAppUrl(url, null)) event.preventDefault(); });
    contents.on("will-redirect", (event, url) => { if (!isAppUrl(url, null)) event.preventDefault(); });
    contents.on("will-attach-webview", (event) => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
  });

  await app.whenReady();
  try {
    session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
      callback(isAppPermission(permission, details.isMainFrame, details.requestingUrl, contents.getURL(), null));
    });
    session.defaultSession.setPermissionCheckHandler((contents, permission, requestingOrigin, details) =>
      Boolean(contents && isAppPermission(permission, details.isMainFrame, details.requestingUrl ?? requestingOrigin, contents.getURL(), null)));

    let memorySession = null;
    const vault = config.useMemoryVault
      ? {
          durable: async () => false,
          read: async () => memorySession,
          write: async (value) => { memorySession = value; },
          clear: async () => { memorySession = null; },
        }
      : createSessionVault(safeStorage, path.join(profileDir, "session.bin"));
    const backend = createBackendProxy({
      origin,
      fetch: (input, init) => globalThis.fetch(input, init),
      vault,
      clientName: "Sylf Perf Baseline",
      openExternal: async () => undefined,
      log: () => undefined,
    });

    console.error("[perf-baseline:electron] Seeding auth session...");
    // Seed the session vault before creating the BrowserWindow so the window measures a true cold launch into Home.
    const loginResponse = await backend.handle(
      new Request(`${APP_ORIGIN}/api/auth/native/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: credentials.identifier, password: credentials.password }),
      }),
    );
    if (!loginResponse.ok) throw new Error(`Electron vault login failed (HTTP ${loginResponse.status}).`);

    protocol.handle(SCHEME, async (request) => {
      const url = new URL(request.url);
      if (url.host !== "app") return new Response("Not found", { status: 404 });
      if (backend.handles(url.pathname)) return backend.handle(request);
      const requested = path.extname(url.pathname) ? url.pathname : "/index.html";
      const file = resolveInside(webDist, requested, path);
      if (!file) return new Response("Forbidden", { status: 403 });
      if (!fs.existsSync(file)) return new Response("Not found", { status: 404 });
      const response = await net.fetch(pathToFileURL(file).toString());
      const headers = new Headers(response.headers);
      headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Cross-Origin-Opener-Policy", "same-origin");
      return new Response(response.body, { status: response.status, headers });
    });

    console.error("[perf-baseline:electron] Opening window for cold launch...");
    const launchStarted = performance.now();
    const win = new BrowserWindow({
      width: 1280,
      height: 820,
      show: false,
      webPreferences: { ...SECURE_WEB_PREFERENCES, backgroundThrottling: false, preload: path.join(nativeRoot, "apps/desktop/src/preload.cjs") },
    });
    win.once("ready-to-show", () => win.showInactive());
    const contents = win.webContents;
    await win.loadURL(`${APP_ORIGIN}/?sylfPerf=1`);

    const js = (code) => contents.executeJavaScript(code);
    const visibleNode = `(selector) => [...document.querySelectorAll(selector)].find((node) => { const r = node.getBoundingClientRect(); if (!r.width || !r.height) return false; for (let n = node; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.visibility === 'hidden' || s.display === 'none' || n.getAttribute('aria-hidden') === 'true') return false; } return true; })`;
    const has = (selector) => js(`!!(${visibleNode})(${JSON.stringify(selector)})`);
    const until = async (selector, timeoutMs = 20_000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (await has(selector)) return true;
        await sleep(30);
      }
      return false;
    };
    const center = (selector) =>
      js(`(() => { const e = (${visibleNode})(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
    const clickOn = async (selector, timeoutMs = 10_000) => {
      const deadline = Date.now() + timeoutMs;
      let point = await center(selector);
      while (!point && Date.now() < deadline) {
        await sleep(40);
        point = await center(selector);
      }
      if (!point) throw new Error(`Element not visible: ${selector}`);
      contents.sendInputEvent({ type: "mouseMove", x: point.x, y: point.y });
      contents.sendInputEvent({ type: "mouseDown", x: point.x, y: point.y, button: "left", clickCount: 1 });
      contents.sendInputEvent({ type: "mouseUp", x: point.x, y: point.y, button: "left", clickCount: 1 });
    };

    // 1. Cold launch to Home usable.
    const homeVisible = await until('[data-testid="today-dashboard"]', 30_000);
    const coldLaunchWallMs = roundMs(performance.now() - launchStarted);
    await sleep(Math.max(250, latencyMs + 200));
    const coldSnapshot = await js(`globalThis.__SYLF_PERF__ ? globalThis.__SYLF_PERF__.snapshot() : null`);

    // 1b. Warm launch (reload window with warm V8 code cache + active encrypted session vault).
    const warmStarted = performance.now();
    await win.loadURL(`${APP_ORIGIN}/?sylfPerf=1`);
    const warmHomeVisible = await until('[data-testid="today-dashboard"]', 30_000);
    const warmLaunchWallMs = roundMs(performance.now() - warmStarted);
    await sleep(Math.max(250, latencyMs + 250));
    const warmSnapshot = await js(`globalThis.__SYLF_PERF__ ? globalThis.__SYLF_PERF__.snapshot() : null`);

    const journeys = {
      coldLaunchToHomeUsable: {
        ok: homeVisible,
        wallMs: coldLaunchWallMs,
        lifecycle: coldSnapshot?.lifecycle ?? null,
        requestCount: coldSnapshot?.backend?.requests?.length ?? 0,
        resourceCount: coldSnapshot?.backend?.resources?.length ?? 0,
        coldRequests: coldSnapshot?.backend?.summary?.routes ?? [],
      },
      warmLaunchToHomeUsable: {
        ok: warmHomeVisible,
        wallMs: warmLaunchWallMs,
        lifecycle: warmSnapshot?.lifecycle ?? null,
        requestCount: warmSnapshot?.backend?.requests?.length ?? 0,
        resourceCount: warmSnapshot?.backend?.resources?.length ?? 0,
        diskHits: (warmSnapshot?.backend?.summary?.resources ?? []).reduce((sum, r) => sum + (r.diskHits ?? 0), 0),
        staleServes: (warmSnapshot?.backend?.summary?.resources ?? []).reduce((sum, r) => sum + (r.staleServes ?? 0), 0),
        warmRequests: warmSnapshot?.backend?.summary?.routes ?? [],
      },
      switches: [],
      mutations: [],
    };

    const switchSpace = async (label, targetTestId, journeyName) => {
      await clickOn('[data-testid="spaces-icon"]');
      await until(`[data-testid="spaces-tabs"] [role=tab][aria-label="${label}"]`, 5000);
      const t0 = performance.now();
      await clickOn(`[data-testid="spaces-tabs"] [role=tab][aria-label="${label}"]`);
      const ok = await until(`[data-testid="${targetTestId}"]`, 15_000);
      const wallMs = roundMs(performance.now() - t0);
      await sleep(300);
      journeys.switches.push({ name: journeyName, ok, wallMs });
    };

    if (homeVisible) {
      // 2. Warm screen switches: Home -> Workspace -> Notes -> World -> Home -> Plan -> Home.
      await switchSpace("Workspace", "space-workspace", "Home -> Workspace");

      // Open Notes tool in Workspace.
      const hasNotesDock = await until('[data-testid="dock-notes"]', 5000);
      if (hasNotesDock) {
        const t0 = performance.now();
        await clickOn('[data-testid="dock-notes"]');
        const ok = await until('[data-testid^="workspace-window-"]', 10_000);
        journeys.switches.push({ name: "Workspace -> Notes", ok, wallMs: roundMs(performance.now() - t0) });
        await sleep(250);
      } else {
        journeys.switches.push({ name: "Workspace -> Notes", ok: false, wallMs: null, note: "dock-notes not visible" });
      }

      await switchSpace("World", "space-world", "Workspace -> World");
      await switchSpace("Home", "space-home", "World -> Home");

      // Home -> Plan -> Home (Today).
      const tPlan = performance.now();
      await clickOn('[data-testid="home-rail-plan"]');
      const planOk = await until('[data-testid="home-plan"]', 10_000);
      journeys.switches.push({ name: "Home -> Plan", ok: planOk, wallMs: roundMs(performance.now() - tPlan) });
      await sleep(250);

      const tHome = performance.now();
      await clickOn('[data-testid="home-rail-today"]');
      const todayOk = await until('[data-testid="today-dashboard"]', 10_000);
      journeys.switches.push({ name: "Plan -> Home", ok: todayOk, wallMs: roundMs(performance.now() - tHome) });
      await sleep(250);

      // 3. Mutation: tick the seeded UI quest on Home Today and measure tap-to-visible.
      const questSelector = credentials.uiQuestId
        ? `[data-testid="today-quest-quest-${credentials.uiQuestId}"]`
        : '[data-testid^="today-quest-"]';
      const hasQuest = await until(questSelector, 4000);
      if (hasQuest) {
        await js(`globalThis.__SYLF_PERF__?.markMutationStart("quest.tick")`);
        const tMut = performance.now();
        await clickOn(questSelector);
        const deadline = Date.now() + 10_000;
        let visible = false;
        while (Date.now() < deadline) {
          const text = String(await js(`document.body.innerText`));
          if (text.includes("Quest done.") || text.includes("1 of ")) {
            visible = true;
            break;
          }
          await sleep(25);
        }
        const wallMs = roundMs(performance.now() - tMut);
        const perfSpanMs = await js(`globalThis.__SYLF_PERF__?.markMutationVisible("quest.tick") ?? null`);
        journeys.mutations.push({ name: "quest.tick.ui", ok: visible, wallMs, perfSpanMs });
      } else {
        journeys.mutations.push({ name: "quest.tick.ui", ok: false, wallMs: null, note: "no open quest found on Today" });
      }
    }

    const finalSnapshot = await js(`globalThis.__SYLF_PERF__ ? globalThis.__SYLF_PERF__.snapshot() : null`);
    win.destroy();
    clearTimeout(guard);
    const passed = Boolean(homeVisible && warmHomeVisible);
    finish({ passed, ...(passed ? {} : { error: `Home did not become usable (cold=${homeVisible}, warm=${warmHomeVisible}).` }), journeys, perfSnapshot: finalSnapshot }, passed ? 0 : 1);
  } catch (error) {
    clearTimeout(guard);
    finish({ passed: false, error: String(error?.stack ?? error).slice(0, 1000) }, 1);
  }
}

function formatMarkdownSummary(report) {
  const lines = [
    `# Sylf Native Perf Baseline (${report.capturedAt})`,
    "",
    `- Origin: \`${report.origin}\``,
    `- Mode: \`${report.mode}\`${report.simulatedLatencyMs ? ` (simulated WAN latency: **${report.simulatedLatencyMs} ms**)` : ""}`,
    `- Warm runs per route: ${report.runs}`,
    `- Budgets: cold launch < ${BUDGETS.coldLaunchToHomeUsableMs} ms, warm launch < ${BUDGETS.warmLaunchToHomeUsableMs} ms, warm switch < ${BUDGETS.warmScreenSwitchMs} ms, mutation < ${BUDGETS.mutationTapToVisibleMs} ms, cold/warm HTTP <= ${BUDGETS.coldHttpRequestsMax}, warm disk hits >= ${BUDGETS.warmDiskHitsMin}`,
    "",
    "## Per-Route Localhost Timings",
    "",
    "| Route | Status | Cold (ms) | Warm Avg (ms) | Warm p95 (ms) | Warm TTFB (ms) | Bytes |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const r of report.http.routes) {
    lines.push(`| \`${r.method} ${r.route}\` | ${r.status} | ${r.coldTotalMs} | ${r.warmAvgTotalMs} | ${r.warmP95Ms} | ${r.warmAvgTtfbMs} | ${r.payloadBytes} |`);
  }
  if (report.http.mutations.length) {
    lines.push("", "## Localhost Mutation Timings", "", "| Mutation | Route | Status | TTFB (ms) | Total (ms) | Bytes |", "| --- | --- | ---: | ---: | ---: | ---: |");
    for (const m of report.http.mutations) {
      lines.push(`| ${m.name} | \`${m.method} ${m.route}\` | ${m.status} | ${m.ttfbMs} | ${m.totalMs} | ${m.payloadBytes} |`);
    }
  }
  if (report.electron?.journeys) {
    const j = report.electron.journeys;
    lines.push("", "## Electron Journeys", "");
    lines.push(`- Cold launch to Home usable: **${j.coldLaunchToHomeUsable.wallMs} ms** (ok=${j.coldLaunchToHomeUsable.ok}, requests=${j.coldLaunchToHomeUsable.requestCount}, resources=${j.coldLaunchToHomeUsable.resourceCount})`);
    if (j.coldLaunchToHomeUsable.lifecycle) {
      lines.push(`- Cold lifecycle marks (ms since boot): \`${JSON.stringify(j.coldLaunchToHomeUsable.lifecycle)}\``);
    }
    if (j.warmLaunchToHomeUsable) {
      lines.push(`- Warm launch to Home usable: **${j.warmLaunchToHomeUsable.wallMs} ms** (ok=${j.warmLaunchToHomeUsable.ok}, requests=${j.warmLaunchToHomeUsable.requestCount}, resources=${j.warmLaunchToHomeUsable.resourceCount}, diskHits=${j.warmLaunchToHomeUsable.diskHits ?? 0}, staleServes=${j.warmLaunchToHomeUsable.staleServes ?? 0})`);
    }
    lines.push("", "| Journey | OK | Wall (ms) |", "| --- | :---: | ---: |");
    for (const s of j.switches) lines.push(`| ${s.name} | ${s.ok ? "yes" : "no"} | ${s.wallMs ?? "—"} |`);
    for (const m of j.mutations) lines.push(`| ${m.name} | ${m.ok ? "yes" : "no"} | ${m.wallMs ?? "—"} |`);
  } else if (report.electron?.skipped) {
    lines.push("", `## Electron Journeys`, "", `Skipped: ${report.electron.skipped}`);
  }
  if (report.budgetCheck) {
    lines.push("", `## Budget Gate: ${report.budgetCheck.passed ? "PASS" : "FAIL"}`, "");
    for (const c of report.budgetCheck.checks) {
      lines.push(`- ${c.ok ? "PASS" : "FAIL"} \`${c.name}\`: ${c.detail}`);
    }
  }
  return lines.join("\n");
}

async function runCoordinator() {
  const runs = Math.max(1, Number(flagValue("--runs", "3")) || 3);
  const routesOnly = hasFlag("--routes-only") || hasFlag("--no-electron");
  const useFixture = hasFlag("--fixture");
  const checkBudgets = hasFlag("--check-budgets");
  const latencyMs = Math.max(0, Math.floor(Number(flagValue("--latency-ms", "0")) || 0));
  const outPath = flagValue("--out");
  const devMode = hasFlag("--dev");
  const explicitOrigin = flagValue("--origin");
  const port = Number(flagValue("--port", "3117")) || 3117;
  let origin = explicitOrigin ?? `http://127.0.0.1:${port}`;
  let fixtureHandle = null;
  let fixtureLogin = null;

  let serverProc = null;
  let stoppingServer = null;
  // run-backend-local.mjs only traps SIGINT to stop Next.js and its disposable Postgres Docker container.
  const stopServer = () => {
    if (fixtureHandle) {
      try { fixtureHandle.close(); } catch { /* Already closed. */ }
      fixtureHandle = null;
    }
    if (stoppingServer) return stoppingServer;
    const proc = serverProc;
    serverProc = null;
    if (!proc || proc.exitCode !== null || proc.signalCode !== null) return Promise.resolve();
    stoppingServer = new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(fallbackTimer);
        resolve();
      };
      proc.once("exit", done);
      const fallbackTimer = setTimeout(() => {
        try { proc.kill("SIGTERM"); } catch { /* Already exited. */ }
        done();
      }, 5000);
      try { proc.kill("SIGINT"); } catch { done(); }
    });
    return stoppingServer;
  };
  const onSignal = (code) => {
    void stopServer().finally(() => process.exit(code));
  };
  process.once("SIGINT", () => onSignal(130));
  process.once("SIGTERM", () => onSignal(143));

  try {
    if (useFixture) {
      const fixtureModule = await import("../../apps/desktop/src/checks/frontend-fixture.mjs");
      fixtureHandle = await fixtureModule.startFrontendFixture({ latencyMs });
      fixtureLogin = fixtureModule.FIXTURE_LOGIN;
      origin = fixtureHandle.origin;
      console.error(`[perf-baseline] Started in-memory loopback fixture on ${origin}${latencyMs ? ` (simulated latency ${latencyMs} ms)` : ""}.`);
    } else if (!explicitOrigin) {
      const runnerScript = path.join(repoRoot, "scripts/test/run-backend-local.mjs");
      const env = {
        ...process.env,
        DATABASE_URL: "postgresql://localhost/none",
        DIRECT_URL: "postgresql://localhost/none",
        DATABASE_WORKER_URL: "postgresql://localhost/none",
        UPSTASH_REDIS_REST_URL: "",
        UPSTASH_REDIS_REST_TOKEN: "",
      };
      const serverArgs = [runnerScript, "--serve", "--port", String(port), ...(devMode ? ["--dev"] : [])];
      console.error(`[perf-baseline] Starting disposable local server on ${origin}...`);
      serverProc = spawn(process.execPath, serverArgs, { cwd: repoRoot, env, stdio: ["ignore", "ignore", "pipe"] });
      const stderrTail = [];
      serverProc.stderr.on("data", (chunk) => {
        stderrTail.push(String(chunk));
        if (stderrTail.length > 30) stderrTail.shift();
      });
      serverProc.on("exit", (code) => {
        if (code && code !== 0 && !stoppingServer) {
          console.error(`[perf-baseline] Disposable server exited early (code ${code}):\n${stderrTail.join("")}`);
        }
      });
    }

    await waitForServer(origin);
    console.error(`[perf-baseline] Running Phase A: localhost per-route timings (${runs} warm runs/route)...`);
    const httpResult = await measureRoutes(origin, runs, { fixtureLogin });

    let electronResult = { skipped: "disabled via --routes-only" };
    if (!routesOnly) {
      if (!fs.existsSync(path.join(webDist, "index.html"))) {
        electronResult = { skipped: `missing web build at ${webDist} (run 'npm run build:web' in native/)` };
      } else if (!fs.existsSync(electronBin)) {
        electronResult = { skipped: `missing Electron binary at ${electronBin}` };
      } else {
        console.error(`[perf-baseline] Running Phase B: Electron window journeys...`);
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sylf-perf-baseline-"));
        const profileDir = path.join(tempDir, "profile");
        const configPath = path.join(tempDir, "config.json");
        const resultPath = path.join(tempDir, "result.json");
        fs.mkdirSync(profileDir, { recursive: true });
        fs.writeFileSync(configPath, JSON.stringify({ origin, resultPath, profileDir, credentials: httpResult.credentials, latencyMs, useMemoryVault: useFixture || process.env.SYLF_PERF_MEMORY_VAULT === "1" }));
        try {
          // Use async spawn (not execFileSync) so an in-process --fixture HTTP server keeps serving requests.
          await new Promise((resolve, reject) => {
            const child = spawn(electronBin, [fileURLToPath(import.meta.url), "--electron-driver", "--config", configPath], {
              cwd: nativeRoot,
              stdio: "inherit",
            });
            const killTimer = setTimeout(() => {
              try { child.kill("SIGTERM"); } catch { /* Already exited. */ }
              reject(new Error("Electron driver exceeded 210s timeout."));
            }, 210_000);
            child.once("error", (err) => { clearTimeout(killTimer); reject(err); });
            child.once("exit", (code) => {
              clearTimeout(killTimer);
              if (code === 0) resolve();
              else reject(new Error(`Electron driver exited with code ${code}.`));
            });
          });
          electronResult = fs.existsSync(resultPath)
            ? JSON.parse(fs.readFileSync(resultPath, "utf8"))
            : { passed: false, error: "Electron driver did not write a result file." };
        } catch (error) {
          electronResult = fs.existsSync(resultPath)
            ? JSON.parse(fs.readFileSync(resultPath, "utf8"))
            : { passed: false, error: String(error?.message ?? error) };
        } finally {
          fs.rmSync(tempDir, { recursive: true, force: true });
        }
      }
    }

    const report = {
      schemaVersion: 1,
      capturedAt: new Date().toISOString(),
      mode: useFixture ? "loopback-fixture" : explicitOrigin ? "external-local-server" : "disposable-postgres-server",
      simulatedLatencyMs: latencyMs,
      origin,
      runs,
      budgets: BUDGETS,
      http: {
        routes: httpResult.routes,
        mutations: httpResult.mutations,
      },
      electron: electronResult,
    };

    if (checkBudgets) {
      report.budgetCheck = evaluateReportBudgets(report);
      if (!report.budgetCheck.passed) {
        process.exitCode = 1;
      }
    }

    if (outPath) {
      const resolvedOut = path.resolve(process.cwd(), outPath);
      fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
      fs.writeFileSync(resolvedOut, JSON.stringify(report, null, 2) + "\n");
      console.error(`[perf-baseline] Wrote JSON report to ${resolvedOut}`);
    }

    console.log(formatMarkdownSummary(report));
    if (electronResult && electronResult.passed === false) process.exitCode = 1;
  } finally {
    await stopServer();
  }
}

if (hasFlag("--electron-driver")) {
  void runElectronDriver();
} else {
  await runCoordinator();
}
