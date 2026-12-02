// The typed client (ADR 0009). Every request a Sylf Native screen makes passes through here, so errors, timeouts, cancellation, retries and
// deduplication have one owner. Responses are parsed at this boundary, and a screen only sees a value that matched its contract.
//
// Rules. Reads retry on what could be momentary. Mutations never retry on their own, because a timed-out write has an unknown outcome and
// only the caller knows whether replaying it is safe: TimerSync does, through its durable identities. Timeouts come from lib/api-transport,
// which also bounds the time spent reading the body.
import type { z } from "zod";
import { backend as shared } from "@sylf/shared/backend";
import { BackendError, errorFromResponse, errorFromThrown } from "./errors";
import type { Connectivity } from "./connectivity";
import { utf8ByteLength, type PerfCollector } from "./perf";

/** Sends one request. Bearer on a device, same-origin through the host on Electron. A path always starts with `/`. */
export type Transport = (path: string, init?: RequestInit) => Promise<Response>;

export interface BackendClientOptions {
  transport: Transport | null;
  connectivity?: Connectivity;
  /** Called when the session is over: the refresh was refused, not merely this one request. */
  onSignedOut?: () => void;
  /** Turns `/audio/rain.mp3` into something an image or player can load (G-8). */
  assetUrl?: (path: string) => string;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  /** Optional opt-in performance collector; near-zero overhead when absent or disabled. */
  perf?: PerfCollector;
}

export interface ReadOptions {
  /** Sent as they are, on routes with a contract header. */
  headers?: Record<string, string>; signal?: AbortSignal; timeoutMs?: number; retries?: number }
export interface SendOptions<T> { signal?: AbortSignal; timeoutMs?: number; body?: unknown; schema?: z.ZodType<T>; headers?: Record<string, string> }

export interface BackendClient {
  readonly configured: boolean;
  /** Typed like fetch, for owners that handle their own replay: TimerSync and SessionProtocolV2. It authenticates and never retries. */
  fetch: typeof fetch;
  get<T>(path: string, schema: z.ZodType<T>, options?: ReadOptions): Promise<T>;
  send<T = unknown>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, options?: SendOptions<T>): Promise<T>;
  /** A multipart upload (a file the person chose). Never retried and never shared: the body is consumed by the first try, and the caller decides about a second. */
  upload<T = unknown>(path: string, form: FormData, options?: { signal?: AbortSignal; timeoutMs?: number; schema?: z.ZodType<T> }): Promise<T>;
  /** Reads a streaming response chunk by chunk, for Sylvie. The deadline covers the whole stream. */
  stream(path: string, init: RequestInit & { timeoutMs?: number }, onChunk: (text: string) => void): Promise<void>;
  /** A relative `/audio/...` or `/uploads/...` URL, made loadable. Absolute URLs pass through. */
  assetUrl(path: string): string;
  /** The account changed. Cancels every shared read, so the next person cannot join one that belongs to the last. */
  reset(): void;
}

const READ_TIMEOUT_MS = 15_000;
const WRITE_TIMEOUT_MS = 30_000;
const STREAM_TIMEOUT_MS = 120_000;
const UPLOAD_TIMEOUT_MS = 90_000;
const RETRY_BASE_MS = 300;
const RETRY_AFTER_LIMIT_MS = 5_000;

async function bodyOf(response: Response, measureBytes: boolean): Promise<{ body: unknown; bytes: number | null }> {
  const text = await response.text();
  const bytes = measureBytes ? utf8ByteLength(text) : null;
  if (!text) return { body: null, bytes };
  try { return { body: JSON.parse(text), bytes }; }
  catch { return { body: { unparsed: true }, bytes }; }
}

interface FlightMeta {
  ttfbMs: number | null;
  payloadBytes: number | null;
  status: number | null;
  attempts: number;
  retries: number;
}

/** One network read shared by everyone asking the same thing, cancelled only when the last of them walks away. */
interface Flight { promise: Promise<unknown>; controller: AbortController; waiters: number; meta: FlightMeta | null }

export function createBackendClient({ transport, connectivity, onSignedOut, assetUrl = (path) => path, sleep = (ms) => new Promise((done) => setTimeout(done, ms)), random = Math.random, perf }: BackendClientOptions): BackendClient {
  const flights = new Map<string, Flight>();

  const refused = (): BackendError => new BackendError("not-configured", "This build is not connected to Sylf yet.");

  const newMeta = (): FlightMeta => ({ ttfbMs: null, payloadBytes: null, status: null, attempts: 0, retries: 0 });

  /** One attempt, parsed and classified. */
  async function attempt(path: string, init: RequestInit, timeoutMs: number, signal: AbortSignal | undefined, meta?: FlightMeta | null): Promise<unknown> {
    if (!transport) throw refused();
    const attemptStart = meta && perf?.enabled ? perf.now() : null;
    if (meta) { meta.ttfbMs = null; meta.payloadBytes = null; meta.status = null; }
    try {
      const outcome = await shared.consumeResponseWithTimeout(transport as typeof fetch, path, { ...init, ...(signal ? { signal } : {}) }, timeoutMs, async (response) => {
        if (meta && attemptStart !== null && perf?.enabled) {
          meta.ttfbMs = perf.now() - attemptStart;
          meta.status = response.status;
        }
        const read = await bodyOf(response, Boolean(meta && perf?.enabled));
        if (meta && read.bytes !== null) meta.payloadBytes = read.bytes;
        return { ok: response.ok, status: response.status, retryAfter: response.headers.get("Retry-After"), body: read.body };
      });
      if (outcome.ok) { connectivity?.report(true); return outcome.body; }
      const error = errorFromResponse(outcome.status, outcome.body, outcome.retryAfter);
      if (error.kind !== "offline") connectivity?.report(true);
      if (error.detail.code === "session_ended") onSignedOut?.();
      throw error;
    } catch (thrown) {
      const error = errorFromThrown(thrown, signal);
      if (error.kind === "offline") connectivity?.report(false);
      throw error;
    }
  }

  function parse<T>(schema: z.ZodType<T>, value: unknown, path: string): T {
    const parsed = schema.safeParse(value);
    if (parsed.success) return parsed.data;
    throw new BackendError("contract", `The answer from ${path} did not match its contract.`);
  }

  async function read(path: string, timeoutMs: number, retries: number, signal: AbortSignal, headers?: Record<string, string>, meta?: FlightMeta | null): Promise<unknown> {
    for (let tried = 0; ; tried++) {
      if (meta) { meta.attempts = tried + 1; meta.retries = tried; }
      try {
        return await attempt(path, { method: "GET", ...(headers ? { headers } : {}) }, timeoutMs, signal, meta);
      } catch (error) {
        const failure = error as BackendError;
        const wait = failure.detail.retryAfterMs ?? RETRY_BASE_MS * 2 ** tried * (0.75 + random() / 2);
        const worthIt = failure.transient && !signal.aborted && tried < retries && wait <= RETRY_AFTER_LIMIT_MS && (failure.kind !== "offline" || connectivity?.state() !== "offline");
        if (!worthIt) throw failure;
        await sleep(wait);
      }
    }
  }

  function join<T>(path: string, timeoutMs: number, retries: number, signal: AbortSignal | undefined, headers?: Record<string, string>, onJoin?: (deduped: boolean, meta: FlightMeta | null) => void): Promise<unknown> {
    if (signal?.aborted) return Promise.reject(new BackendError("cancelled", "Cancelled."));
    let flight = flights.get(path);
    const deduped = Boolean(flight);
    if (!flight) {
      const controller = new AbortController();
      const meta = perf?.enabled ? newMeta() : null;
      const created: Flight = { controller, waiters: 0, meta, promise: read(path, timeoutMs, retries, controller.signal, headers, meta).finally(() => { if (flights.get(path) === created) flights.delete(path); }) };
      flight = created;
      flights.set(path, created);
      created.promise.catch(() => undefined);
    }
    const shared_ = flight;
    onJoin?.(deduped, shared_.meta);
    shared_.waiters++;
    if (!signal) return shared_.promise;
    return new Promise<T>((resolve, reject) => {
      const leave = () => {
        signal.removeEventListener("abort", leave);
        reject(new BackendError("cancelled", "Cancelled."));
        if (--shared_.waiters === 0) { shared_.controller.abort(); if (flights.get(path) === shared_) flights.delete(path); }
      };
      signal.addEventListener("abort", leave, { once: true });
      shared_.promise.then((value) => { signal.removeEventListener("abort", leave); resolve(value as T); }, (error) => { signal.removeEventListener("abort", leave); reject(error); });
    });
  }

  const recordFailure = (path: string, method: string, startMs: number, deduped: boolean, meta: FlightMeta | null, thrown: unknown) => {
    if (!perf?.enabled) return;
    const failure = thrown instanceof BackendError ? thrown : null;
    const outcome = failure?.kind === "cancelled" ? "cancelled" : "error";
    perf.recordRequest({
      route: path,
      method,
      startMs,
      ttfbMs: deduped ? null : (meta?.ttfbMs ?? null),
      totalMs: perf.now() - startMs,
      payloadBytes: meta?.payloadBytes ?? null,
      status: failure?.detail.status ?? meta?.status ?? null,
      outcome,
      deduped,
      attempts: deduped ? 0 : (meta?.attempts ?? 0),
      retries: deduped ? 0 : (meta?.retries ?? 0),
      errorKind: failure?.kind ?? "unknown",
    });
  };

  return {
    configured: transport !== null,
    fetch: ((input: RequestInfo | URL, init?: RequestInit) => {
      if (!transport) return Promise.reject(refused());
      const path = String(input);
      const startMs = perf?.enabled ? perf.now() : null;
      const method = (init?.method ?? "GET").toUpperCase();
      // The journal handles its own replay, and it is also how a device learns it has lost the server while nothing else is asking.
      return transport(path, init).then(
        (response) => {
          if (startMs !== null && perf?.enabled) {
            const elapsed = perf.now() - startMs;
            const lengthHeader = response.headers.get("content-length");
            const payloadBytes = lengthHeader && /^\d+$/.test(lengthHeader) ? Number(lengthHeader) : null;
            perf.recordRequest({
              route: path,
              method,
              startMs,
              ttfbMs: elapsed,
              totalMs: elapsed,
              payloadBytes,
              status: response.status,
              outcome: response.ok ? "ok" : "error",
              deduped: false,
              attempts: 1,
              retries: 0,
            });
          }
          if (response.status !== 503 && response.status !== 401) { connectivity?.report(true); return response; }
          // Both of these are read from the body: a journal request can be the first thing to learn that the server is gone, or that the session is over.
          void response.clone().json().then((body) => {
            const code = (body as { code?: unknown } | null)?.code;
            if (code === "backend_unreachable") connectivity?.report(false);
            else if (code === "session_ended") onSignedOut?.();
          }, () => undefined);
          return response;
        },
        (error: unknown) => {
          const aborted = (error as { name?: string } | null)?.name === "AbortError";
          if (!aborted) connectivity?.report(false);
          if (startMs !== null && perf?.enabled) {
            perf.recordRequest({
              route: path,
              method,
              startMs,
              ttfbMs: null,
              totalMs: perf.now() - startMs,
              payloadBytes: null,
              status: null,
              outcome: aborted ? "cancelled" : "error",
              deduped: false,
              attempts: 1,
              retries: 0,
              errorKind: aborted ? "cancelled" : "offline",
            });
          }
          throw error;
        },
      );
    }) as typeof fetch,
    async get(path, schema, options = {}) {
      if (!perf?.enabled) {
        return parse(schema, await join(path, options.timeoutMs ?? READ_TIMEOUT_MS, options.retries ?? 2, options.signal, options.headers), path);
      }
      const startMs = perf.now();
      let deduped = false;
      let meta: FlightMeta | null = null;
      try {
        const raw = await join(path, options.timeoutMs ?? READ_TIMEOUT_MS, options.retries ?? 2, options.signal, options.headers, (joinedExisting, flightMeta) => {
          deduped = joinedExisting;
          meta = flightMeta;
        });
        const parsed = parse(schema, raw, path);
        const recordedMeta = meta as FlightMeta | null;
        perf.recordRequest({
          route: path,
          method: "GET",
          startMs,
          ttfbMs: deduped ? null : (recordedMeta?.ttfbMs ?? null),
          totalMs: perf.now() - startMs,
          payloadBytes: recordedMeta?.payloadBytes ?? null,
          status: recordedMeta?.status ?? null,
          outcome: "ok",
          deduped,
          attempts: deduped ? 0 : (recordedMeta?.attempts ?? 1),
          retries: deduped ? 0 : (recordedMeta?.retries ?? 0),
        });
        return parsed;
      } catch (thrown) {
        recordFailure(path, "GET", startMs, deduped, meta, thrown);
        throw thrown;
      }
    },
    async send(method, path, options = {}) {
      const { body, schema, signal, timeoutMs = WRITE_TIMEOUT_MS, headers } = options;
      const init: RequestInit = { method, headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
      if (!perf?.enabled) {
        const value = await attempt(path, init, timeoutMs, signal);
        return (schema ? parse(schema, value, path) : value) as never;
      }
      const startMs = perf.now();
      const meta = newMeta();
      meta.attempts = 1;
      try {
        const value = await attempt(path, init, timeoutMs, signal, meta);
        const parsed = (schema ? parse(schema, value, path) : value) as never;
        perf.recordRequest({
          route: path,
          method,
          startMs,
          ttfbMs: meta.ttfbMs,
          totalMs: perf.now() - startMs,
          payloadBytes: meta.payloadBytes,
          status: meta.status,
          outcome: "ok",
          deduped: false,
          attempts: 1,
          retries: 0,
        });
        return parsed;
      } catch (thrown) {
        recordFailure(path, method, startMs, false, meta, thrown);
        throw thrown;
      }
    },
    async upload(path, form, options = {}) {
      const { signal, timeoutMs = UPLOAD_TIMEOUT_MS, schema } = options;
      // No Content-Type: the transport sets it with the boundary the body needs.
      if (!perf?.enabled) {
        const value = await attempt(path, { method: "POST", body: form }, timeoutMs, signal);
        return (schema ? parse(schema, value, path) : value) as never;
      }
      const startMs = perf.now();
      const meta = newMeta();
      meta.attempts = 1;
      try {
        const value = await attempt(path, { method: "POST", body: form }, timeoutMs, signal, meta);
        const parsed = (schema ? parse(schema, value, path) : value) as never;
        perf.recordRequest({
          route: path,
          method: "POST",
          startMs,
          ttfbMs: meta.ttfbMs,
          totalMs: perf.now() - startMs,
          payloadBytes: meta.payloadBytes,
          status: meta.status,
          outcome: "ok",
          deduped: false,
          attempts: 1,
          retries: 0,
        });
        return parsed;
      } catch (thrown) {
        recordFailure(path, "POST", startMs, false, meta, thrown);
        throw thrown;
      }
    },
    async stream(path, { timeoutMs = STREAM_TIMEOUT_MS, ...init }, onChunk) {
      if (!transport) throw refused();
      const tracking = Boolean(perf?.enabled);
      const startMs = tracking && perf ? perf.now() : 0;
      const method = (init.method ?? "GET").toUpperCase();
      let ttfbMs: number | null = null;
      let status: number | null = null;
      let payloadBytes = 0;
      try {
        await shared.consumeResponseWithTimeout(transport as typeof fetch, path, init, timeoutMs, async (response, signal) => {
          status = response.status;
          if (tracking && perf) ttfbMs = perf.now() - startMs;
          if (!response.ok) {
            const read = await bodyOf(response, tracking);
            if (read.bytes !== null) payloadBytes = read.bytes;
            throw errorFromResponse(response.status, read.body, response.headers.get("Retry-After"));
          }
          connectivity?.report(true);
          const reader = response.body?.getReader();
          if (!reader) {
            const text = await response.text();
            if (tracking) payloadBytes += utf8ByteLength(text);
            onChunk(text);
            return;
          }
          const decoder = new TextDecoder();
          for (;;) {
            if (signal.aborted) { await reader.cancel(); return; }
            const { done, value } = await reader.read();
            if (done) return;
            if (tracking) payloadBytes += value.byteLength;
            onChunk(decoder.decode(value, { stream: true }));
          }
        });
        if (tracking && perf?.enabled) {
          perf.recordRequest({
            route: path,
            method,
            startMs,
            ttfbMs,
            totalMs: perf.now() - startMs,
            payloadBytes,
            status,
            outcome: "ok",
            deduped: false,
            attempts: 1,
            retries: 0,
          });
        }
      } catch (thrown) {
        const error = errorFromThrown(thrown, init.signal ?? undefined);
        if (error.kind === "offline") connectivity?.report(false);
        if (tracking && perf?.enabled) {
          perf.recordRequest({
            route: path,
            method,
            startMs,
            ttfbMs,
            totalMs: perf.now() - startMs,
            payloadBytes: payloadBytes > 0 ? payloadBytes : null,
            status: error.detail.status ?? status,
            outcome: error.kind === "cancelled" ? "cancelled" : "error",
            deduped: false,
            attempts: 1,
            retries: 0,
            errorKind: error.kind,
          });
        }
        throw error;
      }
    },
    assetUrl: (path) => (/^(https?:|data:|blob:)/.test(path) ? path : assetUrl(path.startsWith("/") ? path : `/${path}`)),
    reset() { flights.forEach((flight) => flight.controller.abort()); flights.clear(); },
  };
}
