#!/usr/bin/env node
// Fast (<1 s) static & bundle regression budget guard for Sylf web & mobile builds.
//
// Usage:
//   node scripts/verify/check-web-perf-budgets.mjs [--check-mobile]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");

export const WEB_PERF_BUDGETS = Object.freeze({
  sylphBadgeMaxBytes: 15 * 1024, // 15360 bytes (15 KB)
  mobileIndexChunkMaxBytes: 200 * 1024, // 204800 bytes (200 KB)
});

export const HOT_ROUTE_FILES = Object.freeze([
  "app/api/quests/route.ts",
  "app/api/quests/[id]/route.ts",
  "app/api/sessions/route.ts",
  "app/api/planner/capabilities/route.ts",
]);

export const FORBIDDEN_HOT_ROUTE_IMPORTS = Object.freeze([
  "@google/genai",
  "@/lib/ai/scope-evaluator",
  "@/lib/planner/v2/server/web",
]);

export const REQUIRED_NO_PERSIST_FRAGMENTS = Object.freeze([
  "briefing",
  "insights",
  "planner",
  "system-messages",
]);

export const stripComments = (source) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

export const stripCssComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, "");

export const staticImportsOf = (source) => {
  const withoutTypeOnly = stripComments(source)
    .replace(/^\s*(?:import|export)\s+type\s+(?:\{[\s\S]*?\}|[^;]*?)\s+from\s*["'][^"']+["']\s*;?/gm, "")
    .replace(/^\s*(?:import|export)\s+type\b.*$/gm, "");
  return [
    ...withoutTypeOnly.matchAll(
      /(?:^|\n)\s*(?:import|export)\b[^"'`;(]*?from\s*["']([^"']+)["']|(?:^|\n)\s*import\s+["']([^"']+)["']/g,
    ),
  ].map((match) => match[1] || match[2]);
};

function extractBalancedDelimited(source, openIndex, openChar, closeChar) {
  if (openIndex < 0 || source[openIndex] !== openChar) return null;
  let depth = 0;
  let quote = null;
  let escaped = false;
  for (let i = openIndex; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === openChar) {
      depth++;
    } else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        return { text: source.slice(openIndex, i + 1), start: openIndex, end: i + 1 };
      }
    }
  }
  return null;
}

function extractFunctionBody(source, fnName) {
  const match = new RegExp(`\\bfunction\\s+${fnName}\\s*(?:<[^>]*>)?\\s*\\(`).exec(source);
  if (!match) return null;
  const openParen = source.indexOf("(", match.index);
  const paramsBlock = extractBalancedDelimited(source, openParen, "(", ")");
  if (!paramsBlock) return null;
  const openBrace = source.indexOf("{", paramsBlock.end);
  if (openBrace === -1) return null;
  const bodyBlock = extractBalancedDelimited(source, openBrace, "{", "}");
  return bodyBlock ? bodyBlock.text : null;
}

function extractNodeEnvNonProdBlocks(code) {
  const blocks = [];
  const ifRegex = /\bif\s*\(/g;
  let match;
  while ((match = ifRegex.exec(code)) !== null) {
    const openParen = code.indexOf("(", match.index);
    const condBlock = extractBalancedDelimited(code, openParen, "(", ")");
    if (!condBlock) continue;
    const isNonProdGuard =
      /NODE_ENV\s*!==\s*["']production["']/.test(condBlock.text) ||
      /["']production["']\s*!==\s*process\.env\.NODE_ENV/.test(condBlock.text) ||
      /NODE_ENV\s*===\s*["']development["']/.test(condBlock.text);
    if (!isNonProdGuard) continue;

    let cursor = condBlock.end;
    while (cursor < code.length && /\s/.test(code[cursor])) cursor++;
    if (code[cursor] === "{") {
      const bodyBlock = extractBalancedDelimited(code, cursor, "{", "}");
      if (bodyBlock) blocks.push(bodyBlock.text);
    } else {
      const semi = code.indexOf(";", cursor);
      const nl = code.indexOf("\n", cursor);
      const end = semi !== -1 ? semi + 1 : nl !== -1 ? nl : code.length;
      blocks.push(code.slice(cursor, end));
    }
  }
  return blocks;
}

/** 1. Verify lib/prisma.ts caches pool & prisma unconditionally and defines resolvePoolMax. */
export function checkPrismaSingleton(source) {
  const code = stripComments(source);
  const violations = [];

  const cachesPool = /globalForPrisma\.pool\s*=\s*(?!undefined\b)/.test(code);
  const cachesPrisma = /globalForPrisma\.prisma\s*=\s*(?!undefined\b)/.test(code);
  const definesResolvePoolMax =
    /\bfunction\s+resolvePoolMax\b|\b(?:const|let|var)\s+resolvePoolMax\s*=/.test(code);

  const nonProdBlocks = extractNodeEnvNonProdBlocks(code);
  const prodGuardAroundPool =
    nonProdBlocks.some((block) => /globalForPrisma\.pool\s*=\s*(?!undefined\b)/.test(block)) ||
    /NODE_ENV\s*!==\s*["']production["']\s*&&[^\n;]*globalForPrisma\.pool\s*=/.test(code);
  const prodGuardAroundPrisma =
    nonProdBlocks.some((block) => /globalForPrisma\.prisma\s*=\s*(?!undefined\b)/.test(block)) ||
    /NODE_ENV\s*!==\s*["']production["']\s*&&[^\n;]*globalForPrisma\.prisma\s*=/.test(code);

  if (!cachesPool) {
    violations.push("lib/prisma.ts does not assign globalForPrisma.pool = pool.");
  }
  if (!cachesPrisma) {
    violations.push("lib/prisma.ts does not cache globalForPrisma.prisma.");
  }
  if (!definesResolvePoolMax) {
    violations.push("lib/prisma.ts does not define resolvePoolMax.");
  }
  if (prodGuardAroundPool) {
    violations.push('lib/prisma.ts gates globalForPrisma.pool behind `NODE_ENV !== "production"`.');
  }
  if (prodGuardAroundPrisma) {
    violations.push('lib/prisma.ts gates globalForPrisma.prisma behind `NODE_ENV !== "production"`.');
  }

  return { ok: violations.length === 0, violations };
}

function parseStringLiteralToken(token) {
  if (token.startsWith('"')) {
    return JSON.parse(token);
  }
  const inner = token.slice(1, -1);
  return inner.replace(/\\(.)/g, (_, ch) => {
    if (ch === "n") return "\n";
    if (ch === "r") return "\r";
    if (ch === "t") return "\t";
    return ch;
  });
}

function compileNextMatcherPattern(pattern) {
  if (pattern.includes("(")) {
    return new RegExp(`^${pattern}$`);
  }
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\/:[^/]+\*/g, "(?:/.*)?")
    .replace(/\/:[^/]+\+/g, "/.*")
    .replace(/:[^/]+/g, "[^/]+");
  return new RegExp(`^${escaped}$`);
}

/** 2. Verify proxy.ts config.matcher excludes /api/ while matching /api/dev. */
export function checkProxyMatcher(source) {
  const code = stripComments(source);
  const violations = [];

  const configMatch = /\bexport\s+const\s+config\s*(?::[^=]+)?=\s*\{/.exec(code);
  if (!configMatch) {
    violations.push("proxy.ts does not export `config`.");
    return { ok: false, violations, matchers: [] };
  }

  const configBrace = code.indexOf("{", configMatch.index);
  const configBlock = extractBalancedDelimited(code, configBrace, "{", "}");
  if (!configBlock) {
    violations.push("proxy.ts `config` object is malformed.");
    return { ok: false, violations, matchers: [] };
  }

  const matcherMatch = /\bmatcher\s*:\s*\[/.exec(configBlock.text);
  if (!matcherMatch) {
    violations.push("proxy.ts `config.matcher` array is missing.");
    return { ok: false, violations, matchers: [] };
  }

  const openBracket = configBlock.text.indexOf("[", matcherMatch.index);
  const matcherBlock = extractBalancedDelimited(configBlock.text, openBracket, "[", "]");
  if (!matcherBlock) {
    violations.push("proxy.ts `config.matcher` array is malformed.");
    return { ok: false, violations, matchers: [] };
  }

  const matchers = [];
  for (const m of matcherBlock.text.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g)) {
    matchers.push(parseStringLiteralToken(m[0]));
  }

  if (matchers.length === 0) {
    violations.push("proxy.ts `config.matcher` contains no route patterns.");
    return { ok: false, violations, matchers };
  }

  const compiled = [];
  for (const pattern of matchers) {
    try {
      compiled.push(compileNextMatcherPattern(pattern));
    } catch (err) {
      violations.push(
        `proxy.ts matcher pattern failed to compile (${pattern}): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  if (compiled.length > 0) {
    const matchesAny = (pathname) => compiled.some((re) => re.test(pathname));

    for (const excludedApiPath of ["/api", "/api/quests", "/api/sessions"]) {
      if (matchesAny(excludedApiPath)) {
        violations.push(`proxy.ts config.matcher must exclude ${excludedApiPath}.`);
      }
    }
    for (const includedDevPath of ["/api/dev", "/api/dev/check"]) {
      if (!matchesAny(includedDevPath)) {
        violations.push(`proxy.ts config.matcher must match ${includedDevPath}.`);
      }
    }
    if (!matchesAny("/dashboard")) {
      violations.push("proxy.ts config.matcher must continue matching /dashboard.");
    }
  }

  return { ok: violations.length === 0, violations, matchers };
}

function isForbiddenHotRouteImport(spec) {
  return FORBIDDEN_HOT_ROUTE_IMPORTS.some(
    (forbidden) =>
      spec === forbidden ||
      spec.startsWith(`${forbidden}/`) ||
      (forbidden.startsWith("@/") && spec.endsWith(forbidden.slice(1))),
  );
}

/** 3. Verify hot API routes have no static top-level heavy AI/planner-web imports. */
export function checkHotRouteImports(filePath, source) {
  const imports = staticImportsOf(source);
  const matched = imports.filter(isForbiddenHotRouteImport);
  const violations =
    matched.length > 0
      ? [`${filePath} statically imports forbidden heavy module(s): ${matched.join(", ")}`]
      : [];
  return { ok: violations.length === 0, violations, matched };
}

function findEnclosingContextForCall(code, callIndex) {
  const stack = [];
  let quote = null;
  let escaped = false;

  for (let i = 0; i < callIndex; i++) {
    const ch = code[i];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{") {
      stack.push(i);
    } else if (ch === "}") {
      stack.pop();
    }
  }

  const enclosingHeaders = stack.map((braceIndex) => {
    const sliceStart = Math.max(0, braceIndex - 160);
    return code.slice(sliceStart, braceIndex);
  });

  return enclosingHeaders.join("\n");
}

/** 4. Verify TimerSyncWorker.tsx has no unconditional setInterval(..., 2000) without pending/visibility gating. */
export function checkTimerSyncWorker(source) {
  const code = stripComments(source);
  const violations = [];
  const intervalRegex = /\bsetInterval\s*\(/g;
  let match;
  let intervalCount = 0;

  while ((match = intervalRegex.exec(code)) !== null) {
    intervalCount++;
    const openParen = code.indexOf("(", match.index);
    const callBlock = extractBalancedDelimited(code, openParen, "(", ")");
    const callText = callBlock ? callBlock.text : code.slice(match.index, match.index + 200);
    const enclosingHeaders = findEnclosingContextForCall(code, match.index);
    const gatedContext = `${enclosingHeaders}\n${callText}`;

    const hasPendingGate = /\bpending\b/.test(gatedContext);
    const hasVisibilityGate = /\b(?:isVisible|visibilityState)\b|\.hidden\b/.test(gatedContext);

    if (!hasPendingGate || !hasVisibilityGate) {
      violations.push(
        "app/components/TimerSyncWorker.tsx contains setInterval without both pending and visibility gating.",
      );
      break;
    }
  }

  if (intervalCount > 0 && !/\bvisibilitychange\b/.test(code)) {
    violations.push("app/components/TimerSyncWorker.tsx uses setInterval without a visibilitychange listener.");
  }

  return { ok: violations.length === 0, violations };
}

/** 5. Verify app/globals.css has no KaTeX CSS import or render-blocking Google Fonts @import. */
export function checkGlobalsCss(source) {
  const css = stripCssComments(source);
  const violations = [];

  if (/@import\s+(?:url\(\s*)?["'][^"']*katex[^"']*["']/i.test(css) || css.includes("katex/dist/katex.min.css")) {
    violations.push('app/globals.css must not import "katex/dist/katex.min.css".');
  }
  if (/@import\s+(?:url\(\s*)?["']?[^"')\s]*fonts\.googleapis\.com/i.test(css)) {
    violations.push("app/globals.css must not contain a render-blocking Google Fonts @import.");
  }

  return { ok: violations.length === 0, violations };
}

/** 6. Verify lib/client-data-cache.ts preserves NO_PERSIST_FRAGMENTS and avoids localStorage.getItem in hot paths. */
export function checkClientDataCache(source) {
  const code = stripComments(source);
  const violations = [];

  const fragmentsMatch = /\bNO_PERSIST_FRAGMENTS\s*(?::[^=]+)?=\s*\[([\s\S]*?)\]/.exec(code);
  if (!fragmentsMatch) {
    violations.push("lib/client-data-cache.ts is missing NO_PERSIST_FRAGMENTS.");
  } else {
    const items = new Set(
      [...fragmentsMatch[1].matchAll(/["']([^"']+)["']/g)].map((m) => m[1]),
    );
    const missing = REQUIRED_NO_PERSIST_FRAGMENTS.filter((frag) => !items.has(frag));
    if (missing.length > 0) {
      violations.push(
        `lib/client-data-cache.ts NO_PERSIST_FRAGMENTS is missing required fragment(s): ${missing.join(", ")}.`,
      );
    }
  }

  for (const fnName of ["readCachedJSON", "invalidateClientCaches"]) {
    const body = extractFunctionBody(code, fnName);
    if (!body) {
      violations.push(`lib/client-data-cache.ts is missing function ${fnName}.`);
      continue;
    }
    if (/\blocalStorage\.getItem\b/.test(body)) {
      violations.push(`lib/client-data-cache.ts calls localStorage.getItem inside ${fnName}.`);
    }
  }

  if (/\bwriteIdbEntry\s*\(/.test(code)) {
    let unsanitized = false;
    const writeRegex = /\bwriteIdbEntry\s*\(/g;
    let m;
    while ((m = writeRegex.exec(code)) !== null) {
      const openParen = code.indexOf("(", m.index);
      const argsBlock = extractBalancedDelimited(code, openParen, "(", ")");
      if (!argsBlock || !/\bsanitizeEntryForPersistence\s*\(/.test(argsBlock.text)) {
        unsanitized = true;
        break;
      }
    }
    if (!/\bsanitizeEntryForPersistence\b/.test(code) || unsanitized) {
      violations.push("lib/client-data-cache.ts must pass every writeIdbEntry payload through sanitizeEntryForPersistence.");
    }
  }

  return { ok: violations.length === 0, violations };
}

/** 7. Verify lib/client-optimistic-queue.ts preserves SERVER_AUTHORITATIVE_MUTATION_FORBIDDEN allowlist enforcement. */
export function checkClientOptimisticQueue(source) {
  const code = stripComments(source);
  const violations = [];

  const hasKindList = /\bUSER_OWNED_OPTIMISTIC_KINDS\b/.test(code);
  const hasAllowedSet = /\bALLOWED_OPTIMISTIC_KINDS\b/.test(code);
  const hasForbiddenError = /["']SERVER_AUTHORITATIVE_MUTATION_FORBIDDEN["']/.test(code);

  const runBody = extractFunctionBody(code, "runOptimisticMutation");
  const assertBody = extractFunctionBody(code, "assertAllowedKind");

  const enforcesInAssert =
    assertBody !== null &&
    /\bALLOWED_OPTIMISTIC_KINDS\.has\b/.test(assertBody) &&
    /throw\s+new\s+Error\s*\(\s*["']SERVER_AUTHORITATIVE_MUTATION_FORBIDDEN["']\s*\)/.test(assertBody);
  const enforcesDirectlyInRun =
    runBody !== null &&
    (/\bassertAllowedKind\s*\(/.test(runBody) ||
      (/\bALLOWED_OPTIMISTIC_KINDS\.has\b/.test(runBody) &&
        /["']SERVER_AUTHORITATIVE_MUTATION_FORBIDDEN["']/.test(runBody)));

  if (!hasKindList || !hasAllowedSet) {
    violations.push("lib/client-optimistic-queue.ts is missing USER_OWNED_OPTIMISTIC_KINDS / ALLOWED_OPTIMISTIC_KINDS allowlist.");
  }
  if (!hasForbiddenError) {
    violations.push("lib/client-optimistic-queue.ts is missing SERVER_AUTHORITATIVE_MUTATION_FORBIDDEN error.");
  }
  if ((assertBody && !enforcesInAssert) || !enforcesDirectlyInRun) {
    violations.push("lib/client-optimistic-queue.ts does not enforce SERVER_AUTHORITATIVE_MUTATION_FORBIDDEN allowlist in runOptimisticMutation.");
  }

  return { ok: violations.length === 0, violations };
}

/** 8. Verify public/sylph-badge.webp exists and is < 15360 bytes. */
export function checkSylphBadge(badgePath, maxBytes = WEB_PERF_BUDGETS.sylphBadgeMaxBytes) {
  const violations = [];
  if (!fs.existsSync(badgePath)) {
    violations.push(`Missing badge asset: ${badgePath}`);
    return { ok: false, violations, sizeBytes: null };
  }
  const sizeBytes = fs.statSync(badgePath).size;
  if (!(sizeBytes < maxBytes)) {
    violations.push(
      `public/sylph-badge.webp is ${sizeBytes} bytes, must be < ${maxBytes} bytes (15 KB).`,
    );
  }
  return { ok: violations.length === 0, violations, sizeBytes };
}

/** 9. Verify mobile/dist/assets/index-*.js entry chunk stays <= 200 KB when built or when --check-mobile is set. */
export function checkMobileEntryBundle(
  mobileDistDir,
  { required = false, maxBytes = WEB_PERF_BUDGETS.mobileIndexChunkMaxBytes } = {},
) {
  const violations = [];
  if (!fs.existsSync(mobileDistDir)) {
    if (required) {
      violations.push(`--check-mobile requested, but ${mobileDistDir} does not exist.`);
      return { ok: false, skipped: false, violations, chunks: [] };
    }
    return { ok: true, skipped: true, violations, chunks: [] };
  }

  const assetsDir = path.join(mobileDistDir, "assets");
  if (!fs.existsSync(assetsDir)) {
    violations.push(`Mobile assets directory missing: ${assetsDir}`);
    return { ok: false, skipped: false, violations, chunks: [] };
  }

  const entries = fs.readdirSync(assetsDir);
  const indexChunks = entries.filter((name) => /^index-[^/]+\.js$/.test(name));
  if (indexChunks.length === 0) {
    violations.push(`index-*.js entry chunk not found in ${assetsDir}.`);
    return { ok: false, skipped: false, violations, chunks: [] };
  }

  const chunks = [];
  for (const chunk of indexChunks) {
    const sizeBytes = fs.statSync(path.join(assetsDir, chunk)).size;
    const sizeKb = Math.round((sizeBytes / 1024) * 10) / 10;
    const ok = sizeBytes <= maxBytes;
    chunks.push({
      file: chunk,
      sizeBytes,
      sizeKb,
      budgetKb: maxBytes / 1024,
      passed: ok,
    });
    if (!ok) {
      violations.push(
        `mobile/dist/assets/${chunk} is ${sizeKb} KB (${sizeBytes} bytes), exceeding budget of ${maxBytes / 1024} KB.`,
      );
    }
  }

  return { ok: violations.length === 0, skipped: false, violations, chunks };
}

/** Runs all static and bundle performance budget checks against a repository root. */
export function checkWebPerfBudgets({
  rootDir = repoRoot,
  checkMobile = false,
  budgets = WEB_PERF_BUDGETS,
} = {}) {
  /** @type {string[]} */
  const violations = [];
  /** @type {Record<string, string | string[]>} */
  const staticChecks = {};
  /** @type {Record<string, unknown>} */
  const bundleChecks = {};

  const readText = (relPath) => {
    const fullPath = path.join(rootDir, relPath);
    if (!fs.existsSync(fullPath)) {
      return { exists: false, content: "" };
    }
    return { exists: true, content: fs.readFileSync(fullPath, "utf8") };
  };

  // 1. lib/prisma.ts
  {
    const file = readText("lib/prisma.ts");
    const res = file.exists
      ? checkPrismaSingleton(file.content)
      : { ok: false, violations: ["Missing file: lib/prisma.ts"] };
    staticChecks.prismaSingleton = res.ok ? "PASS" : res.violations;
    violations.push(...res.violations);
  }

  // 2. proxy.ts
  {
    const file = readText("proxy.ts");
    const res = file.exists
      ? checkProxyMatcher(file.content)
      : { ok: false, violations: ["Missing file: proxy.ts"] };
    staticChecks.proxyMatcher = res.ok ? "PASS" : res.violations;
    violations.push(...res.violations);
  }

  // 3. Hot routes
  for (const relPath of HOT_ROUTE_FILES) {
    const file = readText(relPath);
    const res = file.exists
      ? checkHotRouteImports(relPath, file.content)
      : { ok: false, violations: [`Missing file: ${relPath}`] };
    staticChecks[relPath] = res.ok ? "PASS" : res.violations;
    violations.push(...res.violations);
  }

  // 4. TimerSyncWorker.tsx
  {
    const file = readText("app/components/TimerSyncWorker.tsx");
    const res = file.exists
      ? checkTimerSyncWorker(file.content)
      : { ok: false, violations: ["Missing file: app/components/TimerSyncWorker.tsx"] };
    staticChecks.timerSyncWorker = res.ok ? "PASS" : res.violations;
    violations.push(...res.violations);
  }

  // 5. app/globals.css
  {
    const file = readText("app/globals.css");
    const res = file.exists
      ? checkGlobalsCss(file.content)
      : { ok: false, violations: ["Missing file: app/globals.css"] };
    staticChecks.globalsCss = res.ok ? "PASS" : res.violations;
    violations.push(...res.violations);
  }

  // 6. lib/client-data-cache.ts
  {
    const file = readText("lib/client-data-cache.ts");
    const res = file.exists
      ? checkClientDataCache(file.content)
      : { ok: false, violations: ["Missing file: lib/client-data-cache.ts"] };
    staticChecks.clientDataCache = res.ok ? "PASS" : res.violations;
    violations.push(...res.violations);
  }

  // 7. lib/client-optimistic-queue.ts
  {
    const file = readText("lib/client-optimistic-queue.ts");
    const res = file.exists
      ? checkClientOptimisticQueue(file.content)
      : { ok: false, violations: ["Missing file: lib/client-optimistic-queue.ts"] };
    staticChecks.clientOptimisticQueue = res.ok ? "PASS" : res.violations;
    violations.push(...res.violations);
  }

  // 8. public/sylph-badge.webp
  {
    const res = checkSylphBadge(
      path.join(rootDir, "public/sylph-badge.webp"),
      budgets.sylphBadgeMaxBytes,
    );
    bundleChecks.sylphBadge = res.ok
      ? { sizeBytes: res.sizeBytes, budgetBytes: budgets.sylphBadgeMaxBytes, passed: true }
      : { sizeBytes: res.sizeBytes, budgetBytes: budgets.sylphBadgeMaxBytes, passed: false };
    violations.push(...res.violations);
  }

  // 9. mobile/dist/assets/index-*.js
  {
    const res = checkMobileEntryBundle(path.join(rootDir, "mobile/dist"), {
      required: checkMobile,
      maxBytes: budgets.mobileIndexChunkMaxBytes,
    });
    bundleChecks.mobileEntryChunk = res.skipped
      ? "SKIPPED (mobile/dist not built)"
      : res.chunks.length > 0
        ? res.chunks
        : "FAIL";
    violations.push(...res.violations);
  }

  return {
    passed: violations.length === 0,
    staticChecks,
    bundleChecks,
    violations,
  };
}

function main() {
  const argv = process.argv.slice(2);
  const checkMobile = argv.includes("--check-mobile");
  const result = checkWebPerfBudgets({ rootDir: repoRoot, checkMobile });
  const output = {
    passed: result.passed,
    budgets: WEB_PERF_BUDGETS,
    staticChecks: result.staticChecks,
    bundleChecks: result.bundleChecks,
    violations: result.violations,
  };
  console.log(JSON.stringify(output, null, 2));
  process.exit(result.passed ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
