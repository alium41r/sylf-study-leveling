// Lightweight, opt-in, PII-free screen and app-lifecycle performance instrumentation for Sylf Native.
// Off by default unless EXPO_PUBLIC_SYLF_PERF=1, SYLF_PERF=1, web query ?sylfPerf=1, localStorage sylf.perf.enabled=1, or enabled at runtime.
// Must NOT statically import @sylf/backend (stays behind dynamic import() in shell/backend.ts).

export type LifecycleMarkName =
  | "bootStart"
  | "backendPrepare"
  | "backendReady"
  | "authRestored"
  | "firstMeaningfulPaint"
  | "homeUsable";

export interface ShellPerfMark {
  name: string;
  atMs: number;
  sinceBootMs: number;
  target?: string;
}

export interface ShellPerfSpan {
  name: string;
  startMs: number;
  sinceBootMs: number;
  durationMs: number;
  from?: string;
  to?: string;
  target?: string;
}

export interface BackendPerfEventLike {
  kind: "request" | "resource";
  key?: string;
  toStatus?: string;
}

export interface BackendPerfHandle {
  readonly enabled: boolean;
  setEnabled(enabled: boolean): void;
  subscribe(listener: (event: BackendPerfEventLike) => void): () => void;
  snapshot(): unknown;
  clear(): void;
}

export interface ShellPerfSnapshot {
  enabled: boolean;
  capturedAt: number;
  bootOriginMs: number;
  lifecycle: Partial<Record<LifecycleMarkName, number>>;
  marks: ShellPerfMark[];
  spans: ShellPerfSpan[];
  dropped: { marks: number; spans: number };
  backend: unknown | null;
}

export interface GlobalPerfApi {
  readonly enabled: boolean;
  setEnabled(enabled: boolean): void;
  snapshot(): ShellPerfSnapshot;
  clear(): void;
  mark(name: string, target?: string): void;
  markScreenReady(screen: string): void;
  markMutationStart(name: string): void;
  markMutationVisible(name: string): void;
  startSpan(name: string, target?: string): void;
  endSpan(name: string): number | null;
}

const DEFAULT_CAPACITY = 256;
const SAFE_LABEL_RE = /^[a-zA-Z0-9._:/-]{1,64}$/;

function nowMs(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") return performance.now();
  return Date.now();
}

function roundMs(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100) / 100;
}

function sanitizeLabel(value: string): string {
  const trimmed = value.trim();
  return SAFE_LABEL_RE.test(trimmed) ? trimmed : "redacted";
}

function detectInitialEnabled(): boolean {
  if (typeof process !== "undefined" && process.env) {
    if (process.env.EXPO_PUBLIC_SYLF_PERF === "1" || process.env.SYLF_PERF === "1") return true;
  }
  if (typeof window !== "undefined") {
    try {
      const search = (window as { location?: { search?: string } }).location?.search ?? "";
      if (/(?:^|[?&])sylfPerf=1(?:&|$)/.test(search)) return true;
    } catch { /* Non-browser window object on React Native. */ }
    try {
      if (typeof localStorage !== "undefined" && localStorage.getItem("sylf.perf.enabled") === "1") return true;
    } catch { /* Storage unavailable or blocked. */ }
  }
  return false;
}

class Ring<T> {
  private readonly capacity: number;
  private items: (T | undefined)[];
  private head = 0;
  private count = 0;
  private written = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.items = new Array<T | undefined>(capacity);
  }

  push(item: T) {
    this.items[this.head] = item;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
    this.written++;
  }

  toArray(): T[] {
    if (this.count === 0) return [];
    const out = new Array<T>(this.count);
    const start = this.count < this.capacity ? 0 : this.head;
    for (let i = 0; i < this.count; i++) out[i] = this.items[(start + i) % this.capacity] as T;
    return out;
  }

  dropped(): number {
    return this.written - this.count;
  }

  clear() {
    this.items = new Array<T | undefined>(this.capacity);
    this.head = 0;
    this.count = 0;
    this.written = 0;
  }
}

const bootClockMs = nowMs();
const bootOriginMs = Date.now();

let enabled = detectInitialEnabled();
const lifecycle: Partial<Record<LifecycleMarkName, number>> = {};
const marks = new Ring<ShellPerfMark>(DEFAULT_CAPACITY);
const spans = new Ring<ShellPerfSpan>(DEFAULT_CAPACITY);
const openSpans = new Map<string, { startMs: number; target?: string }>();
const pendingMutations = new Map<string, number>();
let pendingSwitch: { from: string | null; to: string; startMs: number } | null = null;
let homeSpaceMounted = false;
let homeTodayReady = false;
let backendPerf: BackendPerfHandle | null = null;
let unsubBackendPerf: (() => void) | null = null;

function sinceBoot(at: number): number {
  return roundMs(Math.max(0, at - bootClockMs));
}

function maybeMarkHomeUsable() {
  if (!enabled || lifecycle.homeUsable !== undefined) return;
  if (homeSpaceMounted && homeTodayReady) markLifecycle("homeUsable");
}

function wireBackendSubscription() {
  unsubBackendPerf?.();
  unsubBackendPerf = null;
  if (!enabled || !backendPerf) return;
  unsubBackendPerf = backendPerf.subscribe((event) => {
    if (!enabled) return;
    if (event.kind === "resource" && event.key === "home-today" && (event.toStatus === "ready" || event.toStatus === "empty")) {
      homeTodayReady = true;
      maybeMarkHomeUsable();
    }
  });
}

function syncGlobalHook() {
  const host = globalThis as { __SYLF_PERF__?: GlobalPerfApi };
  if (enabled) {
    host.__SYLF_PERF__ = globalApi;
  } else if ("__SYLF_PERF__" in host) {
    try { Reflect.deleteProperty(host, "__SYLF_PERF__"); }
    catch { host.__SYLF_PERF__ = undefined; }
  }
}

export function isShellPerfEnabled(): boolean {
  return enabled;
}

export function setShellPerfEnabled(next: boolean): void {
  const target = Boolean(next);
  if (target === enabled) {
    if (target) syncGlobalHook();
    return;
  }
  enabled = target;
  if (enabled && lifecycle.bootStart === undefined) lifecycle.bootStart = 0;
  backendPerf?.setEnabled(enabled);
  wireBackendSubscription();
  syncGlobalHook();
}

export function attachBackendPerf(handle: BackendPerfHandle | null): void {
  unsubBackendPerf?.();
  unsubBackendPerf = null;
  backendPerf = handle;
  if (!handle) return;
  if (enabled) {
    handle.setEnabled(true);
    wireBackendSubscription();
  }
}

export function markLifecycle(name: LifecycleMarkName): void {
  if (!enabled) return;
  if (lifecycle[name] !== undefined) return;
  const at = nowMs();
  const offset = name === "bootStart" ? 0 : sinceBoot(at);
  lifecycle[name] = offset;
  marks.push({ name: `lifecycle:${name}`, atMs: roundMs(at), sinceBootMs: offset });
}

export function markPerf(name: string, target?: string): void {
  if (!enabled) return;
  const at = nowMs();
  marks.push({
    name: sanitizeLabel(name),
    atMs: roundMs(at),
    sinceBootMs: sinceBoot(at),
    ...(target ? { target: sanitizeLabel(target) } : {}),
  });
}

export function startPerfSpan(name: string, target?: string): void {
  if (!enabled) return;
  openSpans.set(sanitizeLabel(name), { startMs: nowMs(), ...(target ? { target: sanitizeLabel(target) } : {}) });
}

export function endPerfSpan(name: string): number | null {
  if (!enabled) return null;
  const clean = sanitizeLabel(name);
  const open = openSpans.get(clean);
  if (!open) return null;
  openSpans.delete(clean);
  const durationMs = roundMs(nowMs() - open.startMs);
  spans.push({
    name: clean,
    startMs: roundMs(open.startMs),
    sinceBootMs: sinceBoot(open.startMs),
    durationMs,
    ...(open.target ? { target: open.target } : {}),
  });
  return durationMs;
}

export function markSpaceSwitchStart(from: string | null, to: string): void {
  if (!enabled) return;
  const at = nowMs();
  const cleanTo = sanitizeLabel(to);
  const cleanFrom = from ? sanitizeLabel(from) : null;
  pendingSwitch = { from: cleanFrom, to: cleanTo, startMs: at };
  marks.push({ name: "space.switch.start", atMs: roundMs(at), sinceBootMs: sinceBoot(at), target: cleanTo });
}

export function markSpaceMounted(space: string): void {
  if (!enabled) return;
  const at = nowMs();
  marks.push({ name: "space.mounted", atMs: roundMs(at), sinceBootMs: sinceBoot(at), target: sanitizeLabel(space) });
}

export function markSpaceReady(space: string): void {
  if (!enabled) return;
  const at = nowMs();
  const clean = sanitizeLabel(space);
  if (pendingSwitch && pendingSwitch.to === clean) {
    const started = pendingSwitch;
    pendingSwitch = null;
    spans.push({
      name: "space.switch",
      startMs: roundMs(started.startMs),
      sinceBootMs: sinceBoot(started.startMs),
      durationMs: roundMs(at - started.startMs),
      ...(started.from ? { from: started.from } : {}),
      to: clean,
    });
  }
  marks.push({ name: "screen.ready", atMs: roundMs(at), sinceBootMs: sinceBoot(at), target: `space:${clean}` });
  if (clean === "home") {
    homeSpaceMounted = true;
    maybeMarkHomeUsable();
  }
}

export function markScreenReady(screen: string): void {
  if (!enabled) return;
  const at = nowMs();
  marks.push({ name: "screen.ready", atMs: roundMs(at), sinceBootMs: sinceBoot(at), target: sanitizeLabel(screen) });
}

export function markMutationStart(name: string): void {
  if (!enabled) return;
  pendingMutations.set(sanitizeLabel(name), nowMs());
}

export function markMutationVisible(name: string): number | null {
  if (!enabled) return null;
  const clean = sanitizeLabel(name);
  const started = pendingMutations.get(clean);
  if (started === undefined) return null;
  pendingMutations.delete(clean);
  const durationMs = roundMs(nowMs() - started);
  spans.push({
    name: "mutation",
    startMs: roundMs(started),
    sinceBootMs: sinceBoot(started),
    durationMs,
    target: clean,
  });
  return durationMs;
}

export function startMutationPerf(name: string): () => number | null {
  if (!enabled) return () => null;
  markMutationStart(name);
  return () => markMutationVisible(name);
}

export function getShellPerfSnapshot(): ShellPerfSnapshot {
  return {
    enabled,
    capturedAt: roundMs(nowMs()),
    bootOriginMs,
    lifecycle: { ...lifecycle },
    marks: marks.toArray(),
    spans: spans.toArray(),
    dropped: { marks: marks.dropped(), spans: spans.dropped() },
    backend: backendPerf ? backendPerf.snapshot() : null,
  };
}

export function clearShellPerf(): void {
  for (const key of Object.keys(lifecycle) as LifecycleMarkName[]) {
    if (key !== "bootStart") delete lifecycle[key];
  }
  marks.clear();
  spans.clear();
  openSpans.clear();
  pendingMutations.clear();
  pendingSwitch = null;
  backendPerf?.clear();
}

const globalApi: GlobalPerfApi = {
  get enabled() { return enabled; },
  setEnabled: setShellPerfEnabled,
  snapshot: getShellPerfSnapshot,
  clear: clearShellPerf,
  mark: markPerf,
  markScreenReady,
  markMutationStart,
  markMutationVisible,
  startSpan: startPerfSpan,
  endSpan: endPerfSpan,
};

if (enabled) {
  lifecycle.bootStart = 0;
  syncGlobalHook();
}
