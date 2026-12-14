import "server-only";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";

// ---------------------------------------------------------------------------
// Shared Prisma Client Singleton with Hot-Reload & Schema Invalidation
// ---------------------------------------------------------------------------
// In development, Next.js dev server caches globalThis.prisma across reloads.
// When Prisma schema fields change and prisma generate runs, we invalidate
// stale instances using SCHEMA_BUILD_VERSION so new DMMF fields are immediately
// recognized without requiring manual server restart.
// ---------------------------------------------------------------------------

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  pool: Pool | undefined;
  prismaVersion?: number;
};

// Increment this version whenever schema fields are modified
const SCHEMA_BUILD_VERSION = 51;
let applicationPool: Pool | undefined;

const MIN_POOL_MAX = 1;
const MAX_POOL_MAX = 50;
const PROD_DEFAULT_POOL_MAX = 5;
const DEV_DEFAULT_POOL_MAX = 20;

/**
 * Resolves the pg.Pool `max` size from `PG_POOL_MAX` with safe bounds.
 * Serverless production instances default to 5 to avoid exhausting PgBouncer/
 * Supabase poolers under concurrent bursts; dev/test default to 20.
 */
export function resolvePoolMax(env: NodeJS.ProcessEnv = process.env): number {
  const fallback = env.NODE_ENV === "production" ? PROD_DEFAULT_POOL_MAX : DEV_DEFAULT_POOL_MAX;
  const raw = env.PG_POOL_MAX?.trim();
  if (!raw || !/^\d+$/.test(raw)) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed < MIN_POOL_MAX || parsed > MAX_POOL_MAX) {
    return fallback;
  }
  return parsed;
}

/** Raw durable-core transactions reuse the web pool already owned by Prisma. */
export function getApplicationPool(): Pool {
  const existing = applicationPool ?? globalForPrisma.pool;
  if (existing) {
    applicationPool = existing;
    return existing;
  }
  getPrismaClient();
  const pool = applicationPool ?? globalForPrisma.pool;
  if (!pool) throw new Error("Application database pool is unavailable");
  return pool;
}

export function getPrismaClient(): PrismaClient {
  if (globalForPrisma.prisma && globalForPrisma.prismaVersion === SCHEMA_BUILD_VERSION) {
    if (globalForPrisma.pool && !applicationPool) {
      applicationPool = globalForPrisma.pool;
    }
    return globalForPrisma.prisma;
  }

  // Disconnect and clear outdated dev client if schema version bumped
  if (globalForPrisma.prisma) {
    try {
      globalForPrisma.prisma.$disconnect();
    } catch {}
    globalForPrisma.prisma = undefined;
  }

  // In development, purge require.cache so regenerated Prisma Client DMMF schema
  // is loaded fresh from disk without requiring a full server process restart.
  let PrismaConstructor = PrismaClient;
  if (process.env.NODE_ENV !== "production") {
    try {
      if (typeof require !== "undefined" && require.cache) {
        Object.keys(require.cache).forEach((key) => {
          if (key.includes(".prisma") || key.includes("@prisma")) {
            delete require.cache[key];
          }
        });
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const freshModule = require("@prisma/client");
        if (freshModule?.PrismaClient) {
          PrismaConstructor = freshModule.PrismaClient;
        }
      }
    } catch (e) {
      console.warn("[prisma] require cache bust failed, falling back to static import:", e);
    }
  }

  const connectionString = process.env.DATABASE_POOL_URL || process.env.DATABASE_URL;
  const pool = globalForPrisma.pool ?? new Pool({
    connectionString,
    max: resolvePoolMax(),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    query_timeout: 35000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    // Fail slow queries fast instead of hanging serverless invocations on
    // the pooler (Supabase transaction pooler / pgbouncer connection
    // bottleneck from the 25k scaling video).
    options: "-c statement_timeout=30000",
  });

  if (!globalForPrisma.pool) {
    // An unhandled 'error' event on an idle pooled client would otherwise
    // crash the Node process (classic pg + serverless issue). Log instead.
    pool.on("error", (err) => {
      console.error("[pg pool] idle client error:", err.message);
    });
    // Always cache the singleton pool across calls in both dev and production
    // so getApplicationPool() / getPrismaClient() never leak pools or pay cold
    // TCP/TLS handshakes per request.
    globalForPrisma.pool = pool;
  }

  const adapter = new PrismaPg(pool);
  applicationPool = pool;
  const client = new PrismaConstructor({ adapter });

  globalForPrisma.prisma = client;
  globalForPrisma.prismaVersion = SCHEMA_BUILD_VERSION;

  return client;
}

export const prisma = getPrismaClient();
