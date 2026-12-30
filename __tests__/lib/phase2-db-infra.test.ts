/** @vitest-environment node */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config as proxyConfig } from "@/proxy";
import { readAchievementFacts } from "@/lib/achievement-facts";

const ROOT = process.cwd();

function collectStaticImports(entryPath: string): Array<{ spec: string; fromFile: string; resolvedPath: string | null }> {
  const visited = new Set<string>();
  const queue = [entryPath];
  const collected: Array<{ spec: string; fromFile: string; resolvedPath: string | null }> = [];

  while (queue.length > 0) {
    const filePath = queue.pop()!;
    if (visited.has(filePath)) continue;
    visited.add(filePath);
    const src = readFileSync(filePath, "utf8");
    const importRe = /^\s*import\s+(?!type\b)[\s\S]*?from\s+["']([^"']+)["']/gm;
    for (const match of src.matchAll(importRe)) {
      const spec = match[1];
      let resolvedPath: string | null = null;
      if (spec.startsWith(".")) {
        const candidate = resolve(filePath, "..", `${spec}.ts`);
        try {
          readFileSync(candidate, "utf8");
          resolvedPath = candidate;
          queue.push(candidate);
        } catch {
          // ignore non-.ts or barrel targets not present as direct .ts
        }
      }
      collected.push({ spec, fromFile: filePath, resolvedPath });
    }
  }
  return collected;
}

describe("Phase 2 DB, Pool, Proxy, Cache, Config & Lean Sessions Regression Suite", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalPoolMax = process.env.PG_POOL_MAX;

  afterEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.doUnmock("pg");
    vi.doUnmock("@prisma/adapter-pg");
    vi.doUnmock("@prisma/client");
    vi.doUnmock("next/cache");
    vi.doUnmock("@/lib/redis");
    vi.doUnmock("server-only");
    (process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv;
    if (originalPoolMax === undefined) delete process.env.PG_POOL_MAX;
    else process.env.PG_POOL_MAX = originalPoolMax;
  });

  describe("lib/prisma.ts singleton pool reuse and PG_POOL_MAX bounds", () => {
    it("caches Pool and PrismaClient across getApplicationPool/getPrismaClient calls in NODE_ENV=production", async () => {
      const g = globalThis as unknown as {
        prisma?: unknown;
        pool?: unknown;
        prismaVersion?: number;
      };
      const prevPrisma = g.prisma;
      const prevPool = g.pool;
      const prevVersion = g.prismaVersion;
      g.prisma = undefined;
      g.pool = undefined;
      g.prismaVersion = undefined;

      const poolConfigs: Array<Record<string, unknown>> = [];
      const createdPools: Array<{ on: ReturnType<typeof vi.fn>; id: number }> = [];
      let prismaInstances = 0;

      class MockPool {
        id: number;
        on = vi.fn();
        constructor(cfg: Record<string, unknown>) {
          poolConfigs.push(cfg);
          this.id = createdPools.length + 1;
          createdPools.push(this);
        }
      }
      class MockPrismaPg {
        pool: unknown;
        constructor(pool: unknown) {
          this.pool = pool;
        }
      }
      class MockPrismaClient {
        instanceId: number;
        $disconnect = vi.fn();
        constructor() {
          prismaInstances += 1;
          this.instanceId = prismaInstances;
        }
      }

      try {
        vi.resetModules();
        (process.env as Record<string, string | undefined>).NODE_ENV = "production";
        delete process.env.PG_POOL_MAX;

        vi.doMock("pg", () => ({ Pool: MockPool }));
        vi.doMock("@prisma/adapter-pg", () => ({ PrismaPg: MockPrismaPg }));
        vi.doMock("@prisma/client", () => ({ PrismaClient: MockPrismaClient }));

        const mod = await import("@/lib/prisma");
        expect(createdPools).toHaveLength(1);
        expect(prismaInstances).toBe(1);
        expect(poolConfigs[0]?.max).toBe(5);

        // Repeated calls in production must reuse the exact same Pool & PrismaClient
        const poolA = mod.getApplicationPool();
        const poolB = mod.getApplicationPool();
        const clientA = mod.getPrismaClient();
        const clientB = mod.getPrismaClient();

        expect(poolA).toBe(poolB);
        expect(clientA).toBe(mod.prisma);
        expect(clientB).toBe(mod.prisma);
        expect(createdPools).toHaveLength(1);
        expect(prismaInstances).toBe(1);
        expect(createdPools[0].on).toHaveBeenCalledTimes(1);

        // resolvePoolMax validation & bounds
        expect(mod.resolvePoolMax({ NODE_ENV: "production" } as NodeJS.ProcessEnv)).toBe(5);
        expect(mod.resolvePoolMax({ NODE_ENV: "development" } as NodeJS.ProcessEnv)).toBe(20);
        expect(mod.resolvePoolMax({ NODE_ENV: "test" } as NodeJS.ProcessEnv)).toBe(20);
        expect(mod.resolvePoolMax({ NODE_ENV: "production", PG_POOL_MAX: "8" } as NodeJS.ProcessEnv)).toBe(8);
        expect(mod.resolvePoolMax({ NODE_ENV: "production", PG_POOL_MAX: "1" } as NodeJS.ProcessEnv)).toBe(1);
        expect(mod.resolvePoolMax({ NODE_ENV: "production", PG_POOL_MAX: "50" } as NodeJS.ProcessEnv)).toBe(50);
        expect(mod.resolvePoolMax({ NODE_ENV: "production", PG_POOL_MAX: "0" } as NodeJS.ProcessEnv)).toBe(5);
        expect(mod.resolvePoolMax({ NODE_ENV: "production", PG_POOL_MAX: "-4" } as NodeJS.ProcessEnv)).toBe(5);
        expect(mod.resolvePoolMax({ NODE_ENV: "production", PG_POOL_MAX: "51" } as NodeJS.ProcessEnv)).toBe(5);
        expect(mod.resolvePoolMax({ NODE_ENV: "production", PG_POOL_MAX: "999" } as NodeJS.ProcessEnv)).toBe(5);
        expect(mod.resolvePoolMax({ NODE_ENV: "production", PG_POOL_MAX: "abc" } as NodeJS.ProcessEnv)).toBe(5);
        expect(mod.resolvePoolMax({ NODE_ENV: "production", PG_POOL_MAX: "3.5" } as NodeJS.ProcessEnv)).toBe(5);
      } finally {
        g.prisma = prevPrisma;
        g.pool = prevPool;
        g.prismaVersion = prevVersion;
      }
    });

    it("applies PG_POOL_MAX override when initializing Pool in production", async () => {
      const g = globalThis as unknown as {
        prisma?: unknown;
        pool?: unknown;
        prismaVersion?: number;
      };
      const prevPrisma = g.prisma;
      const prevPool = g.pool;
      const prevVersion = g.prismaVersion;
      g.prisma = undefined;
      g.pool = undefined;
      g.prismaVersion = undefined;

      const poolConfigs: Array<Record<string, unknown>> = [];
      class MockPool {
        on = vi.fn();
        constructor(cfg: Record<string, unknown>) {
          poolConfigs.push(cfg);
        }
      }
      class MockPrismaPg {}
      class MockPrismaClient {
        $disconnect = vi.fn();
      }

      try {
        (process.env as Record<string, string | undefined>).NODE_ENV = "production";
        process.env.PG_POOL_MAX = "9";
        vi.doMock("pg", () => ({ Pool: MockPool }));
        vi.doMock("@prisma/adapter-pg", () => ({ PrismaPg: MockPrismaPg }));
        vi.doMock("@prisma/client", () => ({ PrismaClient: MockPrismaClient }));

        await import("@/lib/prisma");
        expect(poolConfigs).toHaveLength(1);
        expect(poolConfigs[0]?.max).toBe(9);
      } finally {
        g.prisma = prevPrisma;
        g.pool = prevPool;
        g.prismaVersion = prevVersion;
      }
    });
  });

  describe("lib/cache-service.ts rankings Redis key consistency", () => {
    it("invalidates the exact rankings:global:v2 Redis key used for reads", async () => {
      const revalidateTag = vi.fn();
      const invalidateRedisKeys = vi.fn().mockResolvedValue(undefined);
      const cachedWithRedis = vi.fn().mockResolvedValue([]);

      vi.doMock("next/cache", () => ({
        unstable_cache: (fn: unknown) => fn,
        revalidateTag,
      }));
      vi.doMock("@/lib/redis", () => ({
        cachedWithRedis,
        invalidateRedisKeys,
      }));

      const cacheService = await import("@/lib/cache-service");
      expect(cacheService.GLOBAL_RANKINGS_REDIS_KEY).toBe("rankings:global:v2");

      await cacheService.getCachedGlobalRankings();
      expect(cachedWithRedis).toHaveBeenCalledWith(
        "rankings:global:v2",
        120,
        expect.any(Function)
      );

      cacheService.invalidateRankingsCache();
      expect(revalidateTag).toHaveBeenCalledWith("global-rankings", "max");
      expect(invalidateRedisKeys).toHaveBeenCalledWith("rankings:global:v2");
    });
  });

  describe("proxy.ts matcher excludes non-dev API routes", () => {
    it("skips /api/quests, /api/user/stats, /api/native/home, /api/auth/* while keeping page and /dev routes", () => {
      expect(proxyConfig.matcher.length).toBeGreaterThanOrEqual(1);
      const regexes = proxyConfig.matcher.map((pattern) =>
        new RegExp(`^${pattern.replace("/:path*", "(?:/.*)?")}$`)
      );
      const matchesProxy = (pathname: string) => regexes.some((re) => re.test(pathname));

      for (const excluded of [
        "/api",
        "/api/quests",
        "/api/user/stats",
        "/api/native/home",
        "/api/auth/native/token",
        "/api/friends",
        "/favicon.ico",
        "/_next/static/chunks/main.js",
        "/logo.svg",
      ]) {
        expect(matchesProxy(excluded), `expected proxy to skip ${excluded}`).toBe(false);
      }

      for (const included of [
        "/",
        "/dashboard",
        "/login",
        "/register",
        "/quests",
        "/settings/account",
        "/dev",
        "/dev/showcase",
        "/api/dev",
        "/api/dev/probe",
        "/apiculture",
      ]) {
        expect(matchesProxy(included), `expected proxy to match ${included}`).toBe(true);
      }
    });
  });

  describe("lib/planner/v2/server/sessions-web.ts & config.ts zero-AI cold-start entries", () => {
    const forbiddenPatterns = [
      /@google\/genai/,
      /\bopenai\b/,
      /pdfjs-dist/,
      /scope-evaluator/,
      /\/server\/research(?:\.ts)?$/,
      /\/server\/assistant(?:\.ts)?$/,
      /\/server\/generation(?:\.ts)?$/,
      /\/provider-runtime(?:\.ts)?$/,
      /\/fetch-runtime(?:\.ts)?$/,
      /\/ocr(?:\.ts)?$/,
      /\/intelligence\/provider(?:\.ts)?$/,
      /providers\/factory/,
      /providers\/gemini/,
    ];

    it("sessions-web.ts has zero static imports of AI/LLM/research/OCR/PDF/assistant modules", () => {
      const entry = resolve(ROOT, "lib/planner/v2/server/sessions-web.ts");
      const imports = collectStaticImports(entry);

      const directSrc = readFileSync(entry, "utf8");
      const directImports = [
        ...directSrc.matchAll(/^\s*import\s+(?!type\b)[\s\S]*?from\s+["']([^"']+)["']/gm),
      ].map((m) => m[1]);
      expect(directImports).toEqual(["../../../prisma", "./database", "./sessions"]);

      for (const imp of imports) {
        const target = imp.resolvedPath ?? imp.spec;
        for (const banned of forbiddenPatterns) {
          expect(target, `unexpected heavy import ${imp.spec} from ${imp.fromFile}`).not.toMatch(banned);
        }
      }
    });

    it("config.ts has zero static imports of AI/Research/Generation modules and re-exports cleanly", async () => {
      const entry = resolve(ROOT, "lib/planner/v2/server/config.ts");
      const imports = collectStaticImports(entry);

      const directSrc = readFileSync(entry, "utf8");
      const directImports = [
        ...directSrc.matchAll(/^\s*import\s+(?!type\b)[\s\S]*?from\s+["']([^"']+)["']/gm),
      ].map((m) => m[1]);
      expect(directImports).toEqual(["../client/workspace"]);

      for (const imp of imports) {
        const target = imp.resolvedPath ?? imp.spec;
        for (const banned of forbiddenPatterns) {
          expect(target, `unexpected heavy import ${imp.spec} from ${imp.fromFile}`).not.toMatch(banned);
        }
      }

      const configMod = await import("@/lib/planner/v2/server/config");
      const workspaceMod = await import("@/lib/planner/v2/server/student-workspace");
      expect(workspaceMod.studentWorkspaceEnabled).toBe(configMod.studentWorkspaceEnabled);
      expect(workspaceMod.studentReadiness).toBe(configMod.studentReadiness);

      expect(configMod.studentWorkspaceEnabled({})).toBe(true);
      expect(
        configMod.studentWorkspaceEnabled({
          PLANNER_V2_STUDENT_WORKSPACE_ENABLED: "false",
        })
      ).toBe(false);
      expect(
        configMod.studentWorkspaceEnabled({
          PLANNER_V2_DURABLE_CORE_ENABLED: "false",
        })
      ).toBe(false);
      expect(
        configMod.studentWorkspaceEnabled({
          PLANNER_V2_DURABLE_CORE_ENABLED: "true",
          PLANNER_V2_STUDENT_WORKSPACE_ENABLED: "true",
        })
      ).toBe(true);
    });

    it("exports durableSessions() returning a SessionService bound to getApplicationPool()", async () => {
      vi.doMock("server-only", () => ({}));
      const { durableSessions } = await import("@/lib/planner/v2/server/sessions-web");
      const { SessionService } = await import("@/lib/planner/v2/server/sessions");
      const service = durableSessions();
      expect(service).toBeInstanceOf(SessionService);
    });
  });

  describe("lib/achievement-facts.ts single-query SQL aggregation and fallback parity", () => {
    it("returns all achievement facts from a single parameterized $queryRaw call", async () => {
      const $queryRaw = vi.fn().mockResolvedValue([
        {
          userExists: true,
          totalStudyMinutes: 40,
          totalStudySeconds: 3600,
          streakDays: 7,
          level: 25,
          quests: 12,
          friends: 3,
          sessions: 9,
          subjects: 4,
          plans: 2,
          partySessions: 1,
          backgrounds: 2,
          items: 5,
          sylphSpentNeg: "-250",
        },
      ]);
      const findUnique = vi.fn();
      const mockClient = {
        $queryRaw,
        user: { findUnique },
      };

      const facts = await readAchievementFacts(42, mockClient as never);
      expect($queryRaw).toHaveBeenCalledTimes(1);
      expect(findUnique).not.toHaveBeenCalled();
      expect(facts).toEqual({
        studyMinutes: 60,
        streakWeeks: 7,
        level: 25,
        friends: 3,
        quests: 12,
        sessions: 9,
        subjects: 4,
        plans: 2,
        partySessions: 1,
        backgrounds: 2,
        items: 5,
        sylphSpent: 250,
      });
    });

    it("falls back to 1-wave Promise.all Prisma queries with identical facts when $queryRaw is absent", async () => {
      const mockFallbackClient = {
        user: {
          findUnique: vi.fn().mockResolvedValue({
            totalStudyMinutes: 40,
            totalStudySeconds: 3600,
            streakDays: 7,
            level: 25,
          }),
        },
        quest: { count: vi.fn().mockResolvedValue(12) },
        friendship: {
          findMany: vi.fn().mockResolvedValue([
            { userId: 42, friendId: 10 },
            { userId: 10, friendId: 42 },
            { userId: 42, friendId: 11 },
            { userId: 12, friendId: 42 },
            { userId: 42, friendId: 42 },
          ]),
        },
        studySession: { count: vi.fn().mockResolvedValue(9) },
        subject: { count: vi.fn().mockResolvedValue(4) },
        plannerPlan: { count: vi.fn().mockResolvedValue(2) },
        focusSessionMember: { count: vi.fn().mockResolvedValue(1) },
        userFocusBackground: { count: vi.fn().mockResolvedValue(2) },
        userInventory: { count: vi.fn().mockResolvedValue(5) },
        worldReceipt: { findFirst: vi.fn().mockResolvedValue(null) },
        sylphLedger: { aggregate: vi.fn().mockResolvedValue({ _sum: { amount: -250 } }) },
      };

      const facts = await readAchievementFacts(42, mockFallbackClient as never);
      expect(facts).toEqual({
        studyMinutes: 60,
        streakWeeks: 7,
        level: 25,
        friends: 3,
        quests: 12,
        sessions: 9,
        subjects: 4,
        plans: 2,
        partySessions: 1,
        backgrounds: 2,
        items: 5,
        sylphSpent: 250,
      });
    });

    it("counts one thing kept from the World's Market as an item, in the same query", async () => {
      const findFirst = vi.fn().mockResolvedValue({ id: 1 });
      const none = { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) };
      const facts = await readAchievementFacts(42, {
        user: { findUnique: vi.fn().mockResolvedValue({}) }, quest: none, friendship: none, studySession: none, subject: none, plannerPlan: none,
        focusSessionMember: none, userFocusBackground: none, userInventory: none,
        sylphLedger: { aggregate: vi.fn().mockResolvedValue({ _sum: { amount: null } }) }, worldReceipt: { findFirst },
      } as never);
      expect(facts?.items).toBe(1);
      expect(findFirst.mock.calls[0][0].where).toEqual({ userId: 42, key: { startsWith: "own:" }, NOT: { key: { startsWith: "own:quest:" } } });
    });

    it("returns null when SQL reports userExists: false or fallback user.findUnique returns null", async () => {
      const $queryRaw = vi.fn().mockResolvedValue([{ userExists: false }]);
      const findUnique = vi.fn();
      expect(await readAchievementFacts(999, { $queryRaw, user: { findUnique } } as never)).toBeNull();
      expect(findUnique).not.toHaveBeenCalled();

      const missingFallbackClient = {
        user: { findUnique: vi.fn().mockResolvedValue(null) },
        quest: { count: vi.fn().mockResolvedValue(0) },
        friendship: { findMany: vi.fn().mockResolvedValue([]) },
        studySession: { count: vi.fn().mockResolvedValue(0) },
        subject: { count: vi.fn().mockResolvedValue(0) },
        plannerPlan: { count: vi.fn().mockResolvedValue(0) },
        focusSessionMember: { count: vi.fn().mockResolvedValue(0) },
        userFocusBackground: { count: vi.fn().mockResolvedValue(0) },
        userInventory: { count: vi.fn().mockResolvedValue(0) },
        worldReceipt: { findFirst: vi.fn().mockResolvedValue(null) },
        sylphLedger: { aggregate: vi.fn().mockResolvedValue({ _sum: { amount: null } }) },
      };
      expect(await readAchievementFacts(999, missingFallbackClient as never)).toBeNull();
    });

    it("propagates SQL errors visibly instead of returning zeroed facts", async () => {
      const $queryRaw = vi.fn().mockRejectedValue(new Error("connection lost"));
      await expect(readAchievementFacts(42, { $queryRaw } as never)).rejects.toThrow("connection lost");
    });
  });

  describe("Phase 2 PostgreSQL indexes migration & Prisma schema", () => {
    it("contains all 5 Native indexes + Message index across migration.sql files and Prisma schema", () => {
      const migrationSql = readFileSync(
        resolve(ROOT, "prisma/migrations/20261124000000_native_speed_indexes/migration.sql"),
        "utf8"
      );
      expect(migrationSql).toContain('CREATE INDEX IF NOT EXISTS "Quest_userId_scheduledFor_createdAt_idx"');
      expect(migrationSql).toContain('CREATE INDEX IF NOT EXISTS "StudySession_userId_actualCivilDate_idx"');
      expect(migrationSql).toContain(`WHERE "executionState" IS NOT NULL`);
      expect(migrationSql).toContain('CREATE INDEX IF NOT EXISTS "XpLedger_userId_focus_sessionId_idx"');
      expect(migrationSql).toContain(`WHERE "reason" = 'FOCUS_SESSION' AND "metadata" ? 'sessionId'`);
      expect(migrationSql).toContain('CREATE INDEX IF NOT EXISTS "BlockedUser_blockedId_userId_idx"');
      expect(migrationSql).toContain('CREATE INDEX IF NOT EXISTS "SystemMessage_userId_sessionId_createdAt_idx"');

      const webMigrationSql = readFileSync(
        resolve(ROOT, "prisma/migrations/20261203000000_web_speed_message_index/migration.sql"),
        "utf8"
      );
      expect(webMigrationSql).toContain('CREATE INDEX IF NOT EXISTS "Message_conversationId_id_idx"');

      const schema = readFileSync(resolve(ROOT, "prisma/schema.prisma"), "utf8");
      expect(schema).toContain("@@index([userId, scheduledFor, createdAt])");
      expect(schema).toContain("@@index([blockedId, userId])");
      expect(schema).toContain("@@index([userId, sessionId, createdAt(sort: Desc)])");
      expect(schema).toContain("@@index([conversationId, id])");
    });
  });
});
