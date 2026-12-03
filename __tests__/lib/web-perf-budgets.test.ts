import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  WEB_PERF_BUDGETS,
  checkClientDataCache,
  checkClientOptimisticQueue,
  checkGlobalsCss,
  checkHotRouteImports,
  checkMobileEntryBundle,
  checkPrismaSingleton,
  checkProxyMatcher,
  checkSylphBadge,
  checkTimerSyncWorker,
  checkWebPerfBudgets,
} from "@/scripts/verify/check-web-perf-budgets.mjs";

const REPO_ROOT = path.resolve(__dirname, "../..");
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sylf-web-perf-budgets-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("web performance budget guard", () => {
  it("passes all static and asset budgets on the current repository", () => {
    const hasMobileDist = fs.existsSync(path.join(REPO_ROOT, "mobile/dist"));
    const result = checkWebPerfBudgets({
      rootDir: REPO_ROOT,
      checkMobile: hasMobileDist,
    });

    expect(result.violations).toEqual([]);
    expect(result.passed).toBe(true);
    expect(result.staticChecks.prismaSingleton).toBe("PASS");
    expect(result.staticChecks.proxyMatcher).toBe("PASS");
    expect(result.staticChecks["app/api/quests/route.ts"]).toBe("PASS");
    expect(result.staticChecks["app/api/quests/[id]/route.ts"]).toBe("PASS");
    expect(result.staticChecks["app/api/sessions/route.ts"]).toBe("PASS");
    expect(result.staticChecks["app/api/planner/capabilities/route.ts"]).toBe("PASS");
    expect(result.staticChecks.timerSyncWorker).toBe("PASS");
    expect(result.staticChecks.globalsCss).toBe("PASS");
    expect(result.staticChecks.clientDataCache).toBe("PASS");
    expect(result.staticChecks.clientOptimisticQueue).toBe("PASS");
    expect(result.bundleChecks.sylphBadge).toMatchObject({
      passed: true,
      budgetBytes: WEB_PERF_BUDGETS.sylphBadgeMaxBytes,
    });
  });

  describe("1. checkPrismaSingleton", () => {
    it("passes unconditional pool/prisma caching with resolvePoolMax and nested dev cache bust", () => {
      const source = `
        export function resolvePoolMax() { return 5; }
        export function getPrismaClient() {
          if (process.env.NODE_ENV !== "production") {
            try { if (require.cache) { Object.keys(require.cache).forEach(() => {}); } } catch {}
          }
          const pool = globalForPrisma.pool ?? new Pool({});
          if (!globalForPrisma.pool) {
            globalForPrisma.pool = pool;
          }
          globalForPrisma.prisma = client;
          return client;
        }
      `;
      expect(checkPrismaSingleton(source)).toEqual({ ok: true, violations: [] });
    });

    it("fails when globalForPrisma.pool or prisma is gated behind NODE_ENV !== production", () => {
      const gatedPool = `
        export function resolvePoolMax() { return 5; }
        if (process.env.NODE_ENV !== "production") {
          globalForPrisma.pool = pool;
          globalForPrisma.prisma = client;
        }
      `;
      const res = checkPrismaSingleton(gatedPool);
      expect(res.ok).toBe(false);
      expect(res.violations.length).toBeGreaterThanOrEqual(2);
    });

    it("fails when resolvePoolMax is missing", () => {
      const missingFn = `
        globalForPrisma.pool = pool;
        globalForPrisma.prisma = client;
      `;
      const res = checkPrismaSingleton(missingFn);
      expect(res.ok).toBe(false);
      expect(res.violations).toContain("lib/prisma.ts does not define resolvePoolMax.");
    });
  });

  describe("2. checkProxyMatcher", () => {
    it("passes when matcher excludes /api/ and includes /api/dev", () => {
      const valid = `
        export const config = {
          matcher: [
            "/((?!_next/static|_next/image|favicon.ico|api/|api$).*)",
            "/api/dev",
            "/api/dev/:path*",
          ],
        };
      `;
      expect(checkProxyMatcher(valid).ok).toBe(true);
    });

    it("fails when matcher does not exclude /api/", () => {
      const matchesAllApi = `
        export const config = {
          matcher: [
            "/((?!_next/static|_next/image|favicon.ico).*)",
            "/api/dev",
          ],
        };
      `;
      const res = checkProxyMatcher(matchesAllApi);
      expect(res.ok).toBe(false);
      expect(res.violations.some((v: string) => v.includes("/api/quests"))).toBe(true);
    });

    it("fails when /api/dev is not matched", () => {
      const missingDev = `
        export const config = {
          matcher: [
            "/((?!_next/static|api/|api$).*)",
          ],
        };
      `;
      const res = checkProxyMatcher(missingDev);
      expect(res.ok).toBe(false);
      expect(res.violations.some((v: string) => v.includes("/api/dev"))).toBe(true);
    });
  });

  describe("3. checkHotRouteImports", () => {
    it("allows sessions-web, type-only imports, and dynamic imports", () => {
      const goodRoute = `
        import { durableSessions } from "@/lib/planner/v2/server/sessions-web";
        import type { GoogleGenAI } from "@google/genai";
        export async function POST() {
          const mod = await import("@/lib/ai/scope-evaluator");
          return Response.json({ ok: Boolean(durableSessions && mod) });
        }
      `;
      expect(checkHotRouteImports("app/api/sessions/route.ts", goodRoute)).toEqual({
        ok: true,
        violations: [],
        matched: [],
      });
    });

    it("fails on static imports of @google/genai, scope-evaluator, or planner/v2/server/web", () => {
      const badRoute = `
        import { GoogleGenAI } from "@google/genai";
        import {
          evaluateScope,
        } from "@/lib/ai/scope-evaluator";
        import { webAdapter } from "@/lib/planner/v2/server/web";
      `;
      const res = checkHotRouteImports("app/api/quests/route.ts", badRoute);
      expect(res.ok).toBe(false);
      expect(res.matched).toEqual([
        "@google/genai",
        "@/lib/ai/scope-evaluator",
        "@/lib/planner/v2/server/web",
      ]);
    });
  });

  describe("4. checkTimerSyncWorker", () => {
    it("fails on unconditional setInterval(..., 2000) without pending/visibility gating", () => {
      const badWorker = `
        useEffect(() => {
          const timer = setInterval(() => {
            void sync.drain();
          }, 2000);
          const onVis = () => {};
          document.addEventListener("visibilitychange", onVis);
          return () => clearInterval(timer);
        }, [ownerId]);
      `;
      const res = checkTimerSyncWorker(badWorker);
      expect(res.ok).toBe(false);
      expect(res.violations[0]).toContain("without both pending and visibility gating");
    });

    it("passes when setInterval is gated by pending and visibility or absent", () => {
      const gatedWorker = `
        const syncRetrySchedule = (pending: number) => {
          if (pending > 0 && isVisible()) {
            retryTimer = setInterval(() => {
              if (!isVisible() || sync.status().pending <= 0) return;
              void sync.drain();
            }, 2000);
          }
        };
        document.addEventListener("visibilitychange", visibility);
      `;
      expect(checkTimerSyncWorker(gatedWorker)).toEqual({ ok: true, violations: [] });
      expect(checkTimerSyncWorker("export default function TimerSyncWorker() { return null; }")).toEqual({
        ok: true,
        violations: [],
      });
    });
  });

  describe("5. checkGlobalsCss", () => {
    it("fails on katex CSS import or render-blocking Google Fonts @import", () => {
      const withKatex = `@import "tailwindcss";\n@import "katex/dist/katex.min.css";\n`;
      expect(checkGlobalsCss(withKatex).ok).toBe(false);

      const withFonts = `@import "tailwindcss";\n@import url('https://fonts.googleapis.com/css2?family=Inter');\n`;
      expect(checkGlobalsCss(withFonts).ok).toBe(false);
    });

    it("passes without those imports (and ignores CSS comments)", () => {
      const clean = `@import "tailwindcss";\n/* @import "katex/dist/katex.min.css"; */\n`;
      expect(checkGlobalsCss(clean)).toEqual({ ok: true, violations: [] });
    });
  });

  describe("6. checkClientDataCache", () => {
    it("fails when NO_PERSIST_FRAGMENTS misses required keys or localStorage.getItem is used in hot paths", () => {
      const missingFragment = `
        const NO_PERSIST_FRAGMENTS = ["briefing", "insights"];
        export function readCachedJSON() { return null; }
        export function invalidateClientCaches() {}
      `;
      const r1 = checkClientDataCache(missingFragment);
      expect(r1.ok).toBe(false);
      expect(r1.violations[0]).toContain("planner, system-messages");

      const usesLocalStorage = `
        const NO_PERSIST_FRAGMENTS = ["briefing", "insights", "planner", "system-messages"];
        export function readCachedJSON(url: string) {
          return JSON.parse(localStorage.getItem(url) || "null");
        }
        export function invalidateClientCaches(fragments: string[]) {
          void localStorage.getItem("x");
        }
      `;
      const r2 = checkClientDataCache(usesLocalStorage);
      expect(r2.ok).toBe(false);
      expect(r2.violations).toHaveLength(2);

      const unsanitizedIdb = `
        const NO_PERSIST_FRAGMENTS = ["briefing", "insights", "planner", "system-messages"];
        export function readCachedJSON() { return null; }
        export function invalidateClientCaches() {}
        void writeIdbEntry(1, "k", entry);
      `;
      const r3 = checkClientDataCache(unsanitizedIdb);
      expect(r3.ok).toBe(false);
      expect(r3.violations[0]).toContain("sanitizeEntryForPersistence");
    });
  });

  describe("7. checkClientOptimisticQueue", () => {
    it("fails when SERVER_AUTHORITATIVE_MUTATION_FORBIDDEN enforcement is removed", () => {
      const brokenQueue = `
        export const USER_OWNED_OPTIMISTIC_KINDS = ["complete_quest"] as const;
        const ALLOWED_OPTIMISTIC_KINDS = new Set<string>(USER_OWNED_OPTIMISTIC_KINDS);
        export async function runOptimisticMutation(opts) {
          return opts.execute();
        }
      `;
      const res = checkClientOptimisticQueue(brokenQueue);
      expect(res.ok).toBe(false);
      expect(res.violations.some((v: string) => v.includes("SERVER_AUTHORITATIVE_MUTATION_FORBIDDEN"))).toBe(
        true,
      );
    });
  });

  describe("8 & 9. asset and mobile bundle checks", () => {
    it("fails checkSylphBadge when missing or >= 15360 bytes, passes when < 15360 bytes", () => {
      const dir = makeTempDir();
      const badgePath = path.join(dir, "sylph-badge.webp");

      expect(checkSylphBadge(badgePath).ok).toBe(false);

      fs.writeFileSync(badgePath, Buffer.alloc(15360));
      expect(checkSylphBadge(badgePath).ok).toBe(false);

      fs.writeFileSync(badgePath, Buffer.alloc(2102));
      expect(checkSylphBadge(badgePath)).toEqual({
        ok: true,
        violations: [],
        sizeBytes: 2102,
      });
    });

    it("validates mobile/dist/assets/index-*.js against <= 200 KB budget", () => {
      const dir = makeTempDir();
      const mobileDist = path.join(dir, "mobile/dist");

      expect(checkMobileEntryBundle(mobileDist, { required: false })).toMatchObject({
        ok: true,
        skipped: true,
      });
      expect(checkMobileEntryBundle(mobileDist, { required: true }).ok).toBe(false);

      const assetsDir = path.join(mobileDist, "assets");
      fs.mkdirSync(assetsDir, { recursive: true });
      fs.writeFileSync(path.join(assetsDir, "index-abc123.js"), Buffer.alloc(304 * 1024));
      const overBudget = checkMobileEntryBundle(mobileDist, { required: true });
      expect(overBudget.ok).toBe(false);
      expect(overBudget.violations[0]).toContain("304 KB");

      fs.writeFileSync(path.join(assetsDir, "index-abc123.js"), Buffer.alloc(145 * 1024));
      const underBudget = checkMobileEntryBundle(mobileDist, { required: true });
      expect(underBudget.ok).toBe(true);
      expect(underBudget.chunks[0]).toMatchObject({
        file: "index-abc123.js",
        passed: true,
      });
    });
  });
});
