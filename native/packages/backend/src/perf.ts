// Lightweight, opt-in, PII-free performance instrumentation for @sylf/backend.
// Off by default unless EXPO_PUBLIC_SYLF_PERF=1 / SYLF_PERF=1 or explicitly enabled at runtime.
// Hermes-portable: avoids structuredClone, CustomEvent, AbortSignal.throwIfAborted, and URL constructors.

export type RequestPerfOutcome = "ok" | "error" | "cancelled";
export type ResourceCacheHit = "none" | "memory" | "disk";

export interface RequestPerfInput {
  route: string;
  method: string;
  startMs: number;
  ttfbMs: number | null;
  totalMs: number;
  payloadBytes: number | null;
  status: number | null;
  outcome: RequestPerfOutcome;
  deduped: boolean;
  attempts: number;
  retries: number;
  errorKind?: string;
}

export interface RequestPerfEvent extends RequestPerfInput {
  kind: "request";
}

export interface ResourcePerfInput {
  key: string;
  tags?: readonly string[];
  startMs: number;
  subscribeToFirstDataMs: number | null;
  cacheHit: ResourceCacheHit;
  staleServe: boolean;
  networkRefreshMs: number | null;
  fromStatus: string;
  toStatus: string;
}

export interface ResourcePerfEvent {
  kind: "resource";
  key: string;
  tags: readonly string[];
  startMs: number;
  subscribeToFirstDataMs: number | null;
  cacheHit: ResourceCacheHit;
  staleServe: boolean;
  networkRefreshMs: number | null;
  fromStatus: string;
  toStatus: string;
}

export type BackendPerfEvent = RequestPerfEvent | ResourcePerfEvent;

export interface RoutePerfSummary {
  route: string;
  method: string;
  count: number;
  okCount: number;
  errorCount: number;
  cancelledCount: number;
  dedupedCount: number;
  totalRetries: number;
  avgTtfbMs: number | null;
  avgTotalMs: number;
  p50TotalMs: number;
  p95TotalMs: number;
  maxTotalMs: number;
  totalPayloadBytes: number;
}

export interface ResourcePerfSummary {
  key: string;
  count: number;
  memoryHits: number;
  diskHits: number;
  staleServes: number;
  avgFirstDataMs: number | null;
  avgNetworkRefreshMs: number | null;
}

export interface PerfSnapshot {
  enabled: boolean;
  capturedAt: number;
  requests: RequestPerfEvent[];
  resources: ResourcePerfEvent[];
  dropped: { requests: number; resources: number };
  summary: {
    routes: RoutePerfSummary[];
    resources: ResourcePerfSummary[];
  };
}

export interface PerfCollectorOptions {
  enabled?: boolean;
  /** Maximum events kept per ring buffer (requests and resources each). Default: 256. */
  capacity?: number;
  now?: () => number;
}

export interface PerfCollector {
  readonly enabled: boolean;
  setEnabled(enabled: boolean): void;
  now(): number;
  recordRequest(input: RequestPerfInput): void;
  recordResource(input: ResourcePerfInput): void;
  subscribe(listener: (event: BackendPerfEvent) => void): () => void;
  snapshot(): PerfSnapshot;
  clear(): void;
}

const DEFAULT_CAPACITY = 256;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIGITS_RE = /^\d+$/;
const LONG_HEX_OR_ID_RE = /^[0-9a-f]{16,}$/i;
const CUID_RE = /^c[a-z0-9]{20,}$/i;
const JWT_LIKE_RE = /^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;
const MIXED_TOKEN_RE = /^(?=.*\d)(?=.*[a-zA-Z])[A-Za-z0-9_-]{16,}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INLINE_EMAIL_RE = /[A-Za-z0-9._%+]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}/g;
const INLINE_UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const SAFE_TAG_RE = /^[a-z0-9_-]{1,32}$/i;
const SAFE_BOOL_RE = /^(true|false|0|1)$/i;
const SAFE_SMALL_INT_RE = /^\d{1,4}$/;
const SAFE_ENUM_RE = /^[A-Za-z0-9_-]{1,32}$/;

/** Static path segments after `/api/profile/` that are not usernames. */
const STATIC_PROFILE_SEGMENTS = new Set(["customization"]);
/** Static path segments after `/api/users/` that are not user identifiers. */
const STATIC_USERS_SEGMENTS = new Set(["search", "stats", "me"]);
/** Path prefixes whose next segment is an entity identifier even if non-numeric. */
const ID_PARENT_SEGMENTS = new Set([
  "quests",
  "goals",
  "subjects",
  "conversations",
  "messages",
  "invites",
  "members",
  "focus-party",
  "focus-backgrounds",
  "sessions",
  "chats",
  "plans",
  "planner",
  "operations",
  "notes",
]);
/** Static sub-routes under ID_PARENT_SEGMENTS that must stay readable. */
const STATIC_CHILD_SEGMENTS = new Set([
  "weekly",
  "personal",
  "month",
  "requests",
  "blocked",
  "remove",
  "block",
  "unblock",
  "invite",
  "invites",
  "members",
  "session",
  "timer",
  "messages",
  "capabilities",
  "studio",
  "stream",
  "workspace",
  "preference",
  "preferences",
  "search",
]);

/** Safe boolean/flag query parameters whose value carries no PII. */
const SAFE_BOOL_QUERY_KEYS = new Set(["summary", "totals", "all", "unreadOnly", "global"]);
/** Safe small-integer query parameters. */
const SAFE_INT_QUERY_KEYS = new Set(["limit", "days", "page"]);
/** Safe enum query parameters (restricted to short ASCII identifiers). */
const SAFE_ENUM_QUERY_KEYS = new Set(["type", "period", "range", "view", "scope", "kind"]);
/** Pagination/date/id query keys recorded by presence only (`key=*`) so no values or dates leak. */
const PRESENCE_ONLY_QUERY_KEYS = new Set(["cursor", "before", "after", "start", "end", "year", "month", "day", "date", "sessionId", "questId", "subjectId", "goalId", "id"]);

export function defaultPerfClock(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") return performance.now();
  return Date.now();
}

export function isPerfEnvEnabled(): boolean {
  if (typeof process === "undefined" || !process.env) return false;
  return process.env.EXPO_PUBLIC_SYLF_PERF === "1" || process.env.SYLF_PERF === "1";
}

/** Counts UTF-8 byte length without allocating a Uint8Array. Hermes-portable. */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        // Valid surrogate pair (4 UTF-8 bytes), skip trailing low surrogate.
        bytes += 4;
        i++;
      } else {
        // Lone high surrogate (encoded as 3-byte U+FFFD in UTF-8); do not consume next char.
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function roundMs(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 100) / 100;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function normalizePathSegment(rawSegment: string, prevSegment: string, grandPrevSegment: string): string {
  if (!rawSegment) return "";
  const decoded = safeDecode(rawSegment);
  if (prevSegment === "profile" && grandPrevSegment === "api" && !STATIC_PROFILE_SEGMENTS.has(decoded)) return ":username";
  if (prevSegment === "users" && grandPrevSegment === "api" && !STATIC_USERS_SEGMENTS.has(decoded)) return ":id";
  if (prevSegment === "connections" && grandPrevSegment === "user") return ":provider";
  if (DIGITS_RE.test(decoded)) return ":id";
  if (UUID_RE.test(decoded)) return ":uuid";
  if (EMAIL_RE.test(decoded) || decoded.includes("@")) return ":redacted";
  if (JWT_LIKE_RE.test(decoded) || LONG_HEX_OR_ID_RE.test(decoded) || CUID_RE.test(decoded) || MIXED_TOKEN_RE.test(decoded)) return ":id";
  if (ID_PARENT_SEGMENTS.has(prevSegment) && !STATIC_CHILD_SEGMENTS.has(decoded)) return ":id";
  return decoded.length > 48 ? ":id" : decoded;
}

/**
 * Strips origins, fragments, numeric/UUID/token path IDs, usernames, emails, and any unsafe query values.
 * Keeps route shape and explicit allowlisted safe query flags (e.g. `summary`, `limit`, `totals`).
 */
export function normalizePerfRoute(rawPath: string): string {
  if (!rawPath) return "/";
  let trimmed = rawPath.trim();
  const hashIndex = trimmed.indexOf("#");
  if (hashIndex !== -1) trimmed = trimmed.slice(0, hashIndex);

  // Strip scheme + host only when it prefixes the URL (never match `://` inside query parameters).
  const initialQueryIndex = trimmed.indexOf("?");
  const schemeIndex = trimmed.indexOf("://");
  if (schemeIndex !== -1 && (initialQueryIndex === -1 || schemeIndex < initialQueryIndex) && /^[a-zA-Z][a-zA-Z0-9+.-]*$/.test(trimmed.slice(0, schemeIndex))) {
    const pathStart = trimmed.indexOf("/", schemeIndex + 3);
    if (pathStart === -1 || (initialQueryIndex !== -1 && pathStart > initialQueryIndex)) {
      trimmed = initialQueryIndex === -1 ? "/" : `/${trimmed.slice(initialQueryIndex)}`;
    } else {
      trimmed = trimmed.slice(pathStart);
    }
  }

  const queryIndex = trimmed.indexOf("?");
  const rawPathname = queryIndex === -1 ? trimmed : trimmed.slice(0, queryIndex);
  const rawQuery = queryIndex === -1 ? "" : trimmed.slice(queryIndex + 1);

  const segments = rawPathname.split("/").filter(Boolean);
  const normalizedSegments: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const prev = i > 0 ? normalizedSegments[i - 1] : "";
    const grandPrev = i > 1 ? normalizedSegments[i - 2] : "";
    normalizedSegments.push(normalizePathSegment(segments[i], prev, grandPrev));
  }
  const pathname = `/${normalizedSegments.join("/")}`;

  if (!rawQuery) return pathname;
  const keptParams: string[] = [];
  const pairs = rawQuery.split("&");
  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    if (!pair) continue;
    const eq = pair.indexOf("=");
    const key = safeDecode(eq === -1 ? pair : pair.slice(0, eq));
    const value = eq === -1 ? "" : safeDecode(pair.slice(eq + 1));
    if (SAFE_BOOL_QUERY_KEYS.has(key) && SAFE_BOOL_RE.test(value)) {
      keptParams.push(`${key}=${value.toLowerCase()}`);
    } else if (SAFE_INT_QUERY_KEYS.has(key) && SAFE_SMALL_INT_RE.test(value)) {
      keptParams.push(`${key}=${value}`);
    } else if (SAFE_ENUM_QUERY_KEYS.has(key) && SAFE_ENUM_RE.test(value)) {
      keptParams.push(`${key}=${value}`);
    } else if (PRESENCE_ONLY_QUERY_KEYS.has(key)) {
      keptParams.push(`${key}=*`);
    }
    // Any other query parameter (e.g. q, username, email, token, code) is intentionally dropped.
  }
  if (keptParams.length === 0) return pathname;
  keptParams.sort();
  return `${pathname}?${keptParams.join("&")}`;
}

/** Strips usernames, numeric IDs, UUIDs, dates, and emails from resource keys. */
export function normalizePerfResourceKey(rawKey: string): string {
  if (!rawKey) return "unknown";
  let key = rawKey.trim();
  if (key.startsWith("profile-") && key.length > "profile-".length) return "profile-:username";
  if (key.startsWith("party-room-")) return "party-room-:id";
  if (key.startsWith("sylvie-thread-")) return "sylvie-thread-:id";
  if (key.startsWith("focus-quest-detail-")) return "focus-quest-detail-:id";
  if (/^plan-month-\d{4}-\d{1,2}$/.test(key)) return "plan-month-:year-:month";

  key = key.replace(INLINE_EMAIL_RE, ":redacted");
  key = key.replace(INLINE_UUID_RE, ":uuid");
  // Replace standalone numeric tokens separated by -, :, or / (or at string boundaries).
  key = key.replace(/(^|[-:/])\d+(?=$|[-:/])/g, "$1:id");
  // Replace long mixed/token segments separated by -, :, or /.
  key = key.replace(/(^|[-:/])([A-Za-z0-9_]{20,})(?=$|[-:/])/g, "$1:id");
  return key.length > 120 ? key.slice(0, 120) : key;
}

export function normalizePerfTags(tags?: readonly string[]): string[] {
  if (!tags || tags.length === 0) return [];
  const out: string[] = [];
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    if (typeof tag === "string" && SAFE_TAG_RE.test(tag)) out.push(tag);
  }
  return out;
}

class RingBuffer<T> {
  private readonly capacity: number;
  private buffer: (T | undefined)[];
  private head = 0;
  private count = 0;
  private totalWritten = 0;

  constructor(capacity: number) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.buffer = new Array<T | undefined>(this.capacity);
  }

  push(item: T): void {
    this.buffer[this.head] = item;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
    this.totalWritten++;
  }

  toArray(): T[] {
    if (this.count === 0) return [];
    const result = new Array<T>(this.count);
    const start = this.count < this.capacity ? 0 : this.head;
    for (let i = 0; i < this.count; i++) {
      result[i] = this.buffer[(start + i) % this.capacity] as T;
    }
    return result;
  }

  dropped(): number {
    return this.totalWritten - this.count;
  }

  clear(): void {
    this.buffer = new Array<T | undefined>(this.capacity);
    this.head = 0;
    this.count = 0;
    this.totalWritten = 0;
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return roundMs(sorted[index]);
}

function summarizeRequests(events: RequestPerfEvent[]): RoutePerfSummary[] {
  const groups = new Map<string, RequestPerfEvent[]>();
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const id = `${ev.method} ${ev.route}`;
    let list = groups.get(id);
    if (!list) {
      list = [];
      groups.set(id, list);
    }
    list.push(ev);
  }
  const summaries: RoutePerfSummary[] = [];
  groups.forEach((list) => {
    const totals = list.map((e) => e.totalMs).sort((a, b) => a - b);
    let ttfbSum = 0;
    let ttfbCount = 0;
    let totalSum = 0;
    let payloadBytes = 0;
    let okCount = 0;
    let errorCount = 0;
    let cancelledCount = 0;
    let dedupedCount = 0;
    let totalRetries = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      totalSum += e.totalMs;
      if (e.ttfbMs !== null) {
        ttfbSum += e.ttfbMs;
        ttfbCount++;
      }
      if (e.payloadBytes !== null) payloadBytes += e.payloadBytes;
      if (e.outcome === "ok") okCount++;
      else if (e.outcome === "cancelled") cancelledCount++;
      else errorCount++;
      if (e.deduped) dedupedCount++;
      totalRetries += e.retries;
    }
    summaries.push({
      route: list[0].route,
      method: list[0].method,
      count: list.length,
      okCount,
      errorCount,
      cancelledCount,
      dedupedCount,
      totalRetries,
      avgTtfbMs: ttfbCount > 0 ? roundMs(ttfbSum / ttfbCount) : null,
      avgTotalMs: roundMs(totalSum / list.length),
      p50TotalMs: percentile(totals, 0.5),
      p95TotalMs: percentile(totals, 0.95),
      maxTotalMs: roundMs(totals[totals.length - 1] ?? 0),
      totalPayloadBytes: payloadBytes,
    });
  });
  return summaries.sort((a, b) => b.p95TotalMs - a.p95TotalMs);
}

function summarizeResources(events: ResourcePerfEvent[]): ResourcePerfSummary[] {
  const groups = new Map<string, ResourcePerfEvent[]>();
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    let list = groups.get(ev.key);
    if (!list) {
      list = [];
      groups.set(ev.key, list);
    }
    list.push(ev);
  }
  const summaries: ResourcePerfSummary[] = [];
  groups.forEach((list, key) => {
    let memoryHits = 0;
    let diskHits = 0;
    let staleServes = 0;
    let firstSum = 0;
    let firstCount = 0;
    let netSum = 0;
    let netCount = 0;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.cacheHit === "memory") memoryHits++;
      else if (e.cacheHit === "disk") diskHits++;
      if (e.staleServe) staleServes++;
      if (e.subscribeToFirstDataMs !== null) {
        firstSum += e.subscribeToFirstDataMs;
        firstCount++;
      }
      if (e.networkRefreshMs !== null) {
        netSum += e.networkRefreshMs;
        netCount++;
      }
    }
    summaries.push({
      key,
      count: list.length,
      memoryHits,
      diskHits,
      staleServes,
      avgFirstDataMs: firstCount > 0 ? roundMs(firstSum / firstCount) : null,
      avgNetworkRefreshMs: netCount > 0 ? roundMs(netSum / netCount) : null,
    });
  });
  return summaries.sort((a, b) => (b.avgFirstDataMs ?? 0) - (a.avgFirstDataMs ?? 0));
}

export function createPerfCollector(options: PerfCollectorOptions = {}): PerfCollector {
  let enabled = options.enabled ?? isPerfEnvEnabled();
  const capacity = options.capacity ?? DEFAULT_CAPACITY;
  const clock = options.now ?? defaultPerfClock;
  const requests = new RingBuffer<RequestPerfEvent>(capacity);
  const resources = new RingBuffer<ResourcePerfEvent>(capacity);
  const listeners = new Set<(event: BackendPerfEvent) => void>();

  const emit = (event: BackendPerfEvent) => {
    if (listeners.size === 0) return;
    listeners.forEach((listener) => {
      try { listener(event); } catch { /* Instrumentation observers must never disrupt requests. */ }
    });
  };

  return {
    get enabled() {
      return enabled;
    },
    setEnabled(next: boolean) {
      enabled = Boolean(next);
    },
    now: () => clock(),
    recordRequest(input: RequestPerfInput) {
      if (!enabled) return;
      const event: RequestPerfEvent = {
        kind: "request",
        route: normalizePerfRoute(input.route),
        method: (input.method || "GET").toUpperCase(),
        startMs: roundMs(input.startMs),
        ttfbMs: input.ttfbMs === null ? null : roundMs(input.ttfbMs),
        totalMs: roundMs(input.totalMs),
        payloadBytes: input.payloadBytes === null ? null : Math.max(0, Math.floor(input.payloadBytes)),
        status: input.status,
        outcome: input.outcome,
        deduped: Boolean(input.deduped),
        attempts: Math.max(0, Math.floor(input.attempts)),
        retries: Math.max(0, Math.floor(input.retries)),
        ...(input.errorKind ? { errorKind: input.errorKind } : {}),
      };
      requests.push(event);
      emit(event);
    },
    recordResource(input: ResourcePerfInput) {
      if (!enabled) return;
      const event: ResourcePerfEvent = {
        kind: "resource",
        key: normalizePerfResourceKey(input.key),
        tags: normalizePerfTags(input.tags),
        startMs: roundMs(input.startMs),
        subscribeToFirstDataMs: input.subscribeToFirstDataMs === null ? null : roundMs(input.subscribeToFirstDataMs),
        cacheHit: input.cacheHit,
        staleServe: Boolean(input.staleServe),
        networkRefreshMs: input.networkRefreshMs === null ? null : roundMs(input.networkRefreshMs),
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
      };
      resources.push(event);
      emit(event);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    snapshot(): PerfSnapshot {
      const requestList = requests.toArray();
      const resourceList = resources.toArray();
      return {
        enabled,
        capturedAt: roundMs(clock()),
        requests: requestList,
        resources: resourceList,
        dropped: { requests: requests.dropped(), resources: resources.dropped() },
        summary: {
          routes: summarizeRequests(requestList),
          resources: summarizeResources(resourceList),
        },
      };
    },
    clear() {
      requests.clear();
      resources.clear();
    },
  };
}
