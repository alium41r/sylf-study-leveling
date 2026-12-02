// Fast static, bundle-size, and optional runtime-report performance budget gate for Sylf Native.
// Runs in <1 s without launching Electron and is wired into `npm run verify` (after `build:web`).
//
// Usage (from native/):
//   node tooling/checks/check-perf-budgets.mjs [--report=<path-to-perf-baseline.json>]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const nativeRoot = path.resolve(here, "../..");
const repoRoot = path.resolve(nativeRoot, "..");
const webChunksDir = path.join(nativeRoot, "apps/sylf/dist/_expo/static/js/web");

export const PERF_BUDGETS = Object.freeze({
  homeSpaceChunkMaxBytes: 75 * 1024, // 75 KB (was 111 KB before Phase 6; ~48 KB after)
  coldLaunchWallMaxMs: 1500,
  warmLaunchWallMaxMs: 1500,
  warmSwitchMaxMs: 100,
  questTickUiMaxMs: 100,
  coldHttpRequestsMax: 3,
  warmHttpRequestsMax: 3,
  warmDiskHitsMin: 1,
});

const stripComments = (source) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const staticImportsOf = (source) => {
  const withoutTypeOnly = stripComments(source).replace(/^\s*(?:import|export)\s+type\b.*$/gm, "");
  return [
    ...withoutTypeOnly.matchAll(
      /(?:^|\n)\s*(?:import|export)\b[^"'`;(]*?from\s*["']([^"']+)["']|(?:^|\n)\s*import\s+["']([^"']+)["']/g,
    ),
  ].map((match) => match[1] || match[2]);
};

/** Evaluates live runtime budgets against a `perf-baseline.mjs` JSON report. */
export function evaluateReportBudgets(report, budgets = PERF_BUDGETS) {
  const failures = [];
  const checks = [];
  const latencyMs = Number(report?.simulatedLatencyMs ?? 0) || 0;
  const journeys = report?.electron?.journeys;

  if (!journeys) {
    failures.push("Report contains no electron.journeys section.");
    return { passed: false, checks, failures };
  }

  const record = (name, ok, detail) => {
    checks.push({ name, ok, detail });
    if (!ok) failures.push(`${name}: ${detail}`);
  };

  const cold = journeys.coldLaunchToHomeUsable;
  const warm = journeys.warmLaunchToHomeUsable;

  if (latencyMs === 0) {
    const ok = Boolean(cold?.ok) && typeof cold?.wallMs === "number" && cold.wallMs < budgets.coldLaunchWallMaxMs;
    record(
      "coldLaunchWallMs",
      ok,
      `${cold?.wallMs ?? "missing"} ms (budget < ${budgets.coldLaunchWallMaxMs} ms, ok=${Boolean(cold?.ok)})`,
    );
  } else {
    checks.push({
      name: "coldLaunchWallMs",
      ok: true,
      detail: `${cold?.wallMs ?? "missing"} ms (skipped budget check because simulatedLatencyMs=${latencyMs})`,
    });
  }

  {
    const ok = Boolean(warm?.ok) && typeof warm?.wallMs === "number" && warm.wallMs < budgets.warmLaunchWallMaxMs;
    record(
      "warmLaunchWallMs",
      ok,
      `${warm?.wallMs ?? "missing"} ms (budget < ${budgets.warmLaunchWallMaxMs} ms, ok=${Boolean(warm?.ok)})`,
    );
  }

  {
    const reqs = cold?.requestCount;
    const ok = typeof reqs === "number" && reqs <= budgets.coldHttpRequestsMax;
    record("coldHttpRequests", ok, `${reqs ?? "missing"} (budget <= ${budgets.coldHttpRequestsMax})`);
  }

  {
    const reqs = warm?.requestCount;
    const ok = typeof reqs === "number" && reqs <= budgets.warmHttpRequestsMax;
    record("warmHttpRequests", ok, `${reqs ?? "missing"} (budget <= ${budgets.warmHttpRequestsMax})`);
  }

  {
    const diskHits = warm?.diskHits;
    const ok = typeof diskHits === "number" && diskHits >= budgets.warmDiskHitsMin;
    record("warmDiskHits", ok, `${diskHits ?? "missing"} (budget >= ${budgets.warmDiskHitsMin})`);
  }

  const switches = Array.isArray(journeys.switches) ? journeys.switches : [];
  if (switches.length === 0) {
    record("warmSwitches", false, "no Space/screen switches recorded");
  } else {
    for (const sw of switches) {
      const ok = Boolean(sw?.ok) && typeof sw?.wallMs === "number" && sw.wallMs < budgets.warmSwitchMaxMs;
      record(
        `switch:${sw?.name ?? "unknown"}`,
        ok,
        `${sw?.wallMs ?? "missing"} ms (budget < ${budgets.warmSwitchMaxMs} ms, ok=${Boolean(sw?.ok)})`,
      );
    }
  }

  const mutations = Array.isArray(journeys.mutations) ? journeys.mutations : [];
  const questTick = mutations.find((m) => m?.name === "quest.tick.ui");
  {
    const ok =
      Boolean(questTick?.ok) &&
      typeof questTick?.wallMs === "number" &&
      questTick.wallMs < budgets.questTickUiMaxMs;
    record(
      "questTickUiMs",
      ok,
      `${questTick?.wallMs ?? "missing"} ms (budget < ${budgets.questTickUiMaxMs} ms, ok=${Boolean(questTick?.ok)})`,
    );
  }

  return { passed: failures.length === 0, checks, failures };
}

function checkStaticAndBundleBudgets() {
  const violations = [];
  const summary = {
    staticChecks: {},
    bundleChecks: {},
  };

  // 1. App.tsx must not statically import @sylf/shared/parity or ./shell/notes/library (or @sylf/notes).
  const appPath = path.join(nativeRoot, "apps/sylf/src/App.tsx");
  const appImports = staticImportsOf(fs.readFileSync(appPath, "utf8"));
  const forbiddenAppImports = appImports.filter(
    (spec) =>
      spec === "@sylf/shared/parity" ||
      spec.endsWith("/shell/notes/library") ||
      spec === "./shell/notes/library" ||
      spec === "@sylf/notes",
  );
  summary.staticChecks.appColdBootImports = forbiddenAppImports.length === 0 ? "PASS" : forbiddenAppImports;
  if (forbiddenAppImports.length > 0) {
    violations.push(
      `native/apps/sylf/src/App.tsx statically imports forbidden cold-boot module(s): ${forbiddenAppImports.join(", ")}`,
    );
  }

  // 2. Hot server routes must not statically import @google/genai or scope-evaluator.
  const serverHotFiles = [
    "app/api/quests/route.ts",
    "lib/planner/v2/server/sessions-web.ts",
  ];
  for (const rel of serverHotFiles) {
    const full = path.join(repoRoot, rel);
    const imports = staticImportsOf(fs.readFileSync(full, "utf8"));
    const bad = imports.filter((spec) => spec.includes("@google/genai") || spec.includes("scope-evaluator"));
    summary.staticChecks[rel] = bad.length === 0 ? "PASS" : bad;
    if (bad.length > 0) {
      violations.push(`${rel} statically imports heavy AI module(s): ${bad.join(", ")}`);
    }
  }

  // 3. lib/prisma.ts must cache globalForPrisma.pool unconditionally (never gated behind NODE_ENV !== "production").
  const prismaPath = path.join(repoRoot, "lib/prisma.ts");
  const prismaCode = stripComments(fs.readFileSync(prismaPath, "utf8"));
  const cachesPool = /globalForPrisma\.pool\s*=\s*pool\b/.test(prismaCode);
  const prodGuardAroundPool = /if\s*\(\s*process\.env\.NODE_ENV\s*!==\s*["']production["']\s*\)\s*\{[^}]*globalForPrisma\.pool\s*=/s.test(
    prismaCode,
  );
  const prismaOk = cachesPool && !prodGuardAroundPool;
  summary.staticChecks.prismaProductionPoolSingleton = prismaOk ? "PASS" : "FAIL";
  if (!cachesPool) {
    violations.push("lib/prisma.ts does not assign globalForPrisma.pool = pool.");
  }
  if (prodGuardAroundPool) {
    violations.push('lib/prisma.ts guards globalForPrisma.pool behind `process.env.NODE_ENV !== "production"`.');
  }

  // 4. When native/apps/sylf/dist exists, verify HomeSpace chunk <= 75 KB.
  if (fs.existsSync(webChunksDir)) {
    const entries = fs.readdirSync(webChunksDir);
    const homeChunks = entries.filter((name) => /^HomeSpace-[^/]+\.js$/.test(name));
    if (homeChunks.length === 0) {
      summary.bundleChecks.homeSpaceChunk = "FAIL (HomeSpace-*.js chunk not found in dist)";
      violations.push(`HomeSpace-*.js chunk not found in ${path.relative(repoRoot, webChunksDir)}.`);
    } else {
      for (const chunk of homeChunks) {
        const sizeBytes = fs.statSync(path.join(webChunksDir, chunk)).size;
        const sizeKb = Math.round((sizeBytes / 1024) * 10) / 10;
        const ok = sizeBytes <= PERF_BUDGETS.homeSpaceChunkMaxBytes;
        summary.bundleChecks[chunk] = {
          sizeBytes,
          sizeKb,
          budgetKb: PERF_BUDGETS.homeSpaceChunkMaxBytes / 1024,
          passed: ok,
        };
        if (!ok) {
          violations.push(
            `${chunk} is ${sizeKb} KB (${sizeBytes} bytes), exceeding budget of ${PERF_BUDGETS.homeSpaceChunkMaxBytes / 1024} KB.`,
          );
        }
      }
    }
  } else {
    summary.bundleChecks.homeSpaceChunk = "SKIPPED (native/apps/sylf/dist not built)";
  }

  return { passed: violations.length === 0, summary, violations };
}

function parseFlagValue(argv, flag) {
  const prefix = `${flag}=`;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
    if (arg === flag && i + 1 < argv.length) return argv[i + 1];
  }
  return null;
}

function main() {
  const argv = process.argv.slice(2);
  const reportArg = parseFlagValue(argv, "--report");
  const staticResult = checkStaticAndBundleBudgets();
  const output = {
    passed: staticResult.passed,
    budgets: PERF_BUDGETS,
    ...staticResult.summary,
    violations: [...staticResult.violations],
  };

  if (reportArg) {
    const resolved = path.resolve(process.cwd(), reportArg);
    if (!fs.existsSync(resolved)) {
      output.passed = false;
      output.violations.push(`Report file not found: ${resolved}`);
    } else {
      const report = JSON.parse(fs.readFileSync(resolved, "utf8"));
      const runtime = evaluateReportBudgets(report);
      output.report = {
        path: resolved,
        simulatedLatencyMs: Number(report?.simulatedLatencyMs ?? 0) || 0,
        passed: runtime.passed,
        checks: runtime.checks,
      };
      if (!runtime.passed) {
        output.passed = false;
        output.violations.push(...runtime.failures);
      }
    }
  }

  console.log(JSON.stringify(output, null, 2));
  process.exit(output.passed ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
