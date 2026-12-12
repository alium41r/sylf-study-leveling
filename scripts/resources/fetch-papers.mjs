#!/usr/bin/env node
/**
 * Downloads Cambridge International past papers and mark schemes into a-level-resources/ (git-ignored), ready for
 * `node scripts/resources/library.mjs import`.
 *
 *   node scripts/resources/fetch-papers.mjs                    # Further Mathematics 9231, 2020-2026, papers and mark schemes
 *   node scripts/resources/fetch-papers.mjs --subject 9618     # Computer Science 9618 (adds inserts and source files)
 *   node scripts/resources/fetch-papers.mjs --with-reports     # also examiner reports and grade thresholds
 *   node scripts/resources/fetch-papers.mjs --from 2023 --to 2025
 *   node scripts/resources/fetch-papers.mjs --dry-run          # only ask which files exist; download nothing
 *   node scripts/resources/fetch-papers.mjs --out ~/papers     # somewhere other than a-level-resources/
 *
 * It tries every file name the series could have, so a session that was never sat (9231 has no February/March series)
 * or is not released yet simply shows up as not available. Re-running skips files already downloaded, so an interrupted
 * run is finished by running it again.
 */
import { createHash } from "node:crypto";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { quietTypeScriptImports } from "./quiet-ts.mjs";

quietTypeScriptImports();
const { pastPaperCandidates, pastPaperFileName } = await import("../../lib/resources/filenames.ts");
const { resourceSubject } = await import("../../lib/resources/catalog.ts");

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const LIBRARY = join(ROOT, "a-level-resources");

/** Papers and variants each subject sets. Add a subject here to fetch it. */
const SERIES = {
  // Further Mathematics from 2020: Paper 1 Further Pure 1, Paper 2 Further Pure 2, Paper 3 Further Mechanics,
  // Paper 4 Further Probability & Statistics; three variants a session.
  "9231": { components: ["1", "2", "3", "4"], variants: ["1", "2", "3"] },
  // Computer Science from 2021 (it replaced 9608): Paper 1 Theory Fundamentals, Paper 2 Fundamental Problem-solving and
  // Programming Skills, Paper 3 Advanced Theory, Paper 4 Practical. Inserts (in) and source files (sf) go with some papers.
  "9618": { components: ["1", "2", "3", "4"], variants: ["1", "2", "3"], fileTypes: ["qp", "ms", "in", "sf"] },
};

/** Where the files come from. Only these hosts are trusted, redirects included. */
const SOURCE = "https://pastpapers.papacambridge.com/directories/CAIE/CAIE-pastpapers/upload/";
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36";
const MAX_BYTES = 50 * 1024 * 1024;
const CONCURRENCY = 4;

const { values: args } = parseArgs({
  options: {
    subject: { type: "string", default: "9231" },
    from: { type: "string", default: "2020" },
    to: { type: "string", default: "2026" },
    "with-reports": { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    out: { type: "string" },
    // Tests point this at a loopback server; nothing else may be used.
    "source-base": { type: "string" },
  },
});

const subject = resourceSubject(args.subject);
const series = SERIES[args.subject];
if (!subject || !series) {
  console.error(`No paper series for "${args.subject}". Known: ${Object.keys(SERIES).join(", ")}.`);
  process.exit(2);
}
const fromYear = Number(args.from);
const toYear = Number(args.to);
if (!Number.isInteger(fromYear) || !Number.isInteger(toYear) || fromYear < 2000 || toYear > 2099 || fromYear > toYear) {
  console.error("--from and --to must be years, with --from no later than --to.");
  process.exit(2);
}
const base = args["source-base"] ?? SOURCE;
const baseUrl = new URL(base);
if (args["source-base"] && !(baseUrl.protocol === "http:" && ["127.0.0.1", "localhost"].includes(baseUrl.hostname))) {
  console.error("--source-base is for tests and must be a loopback http URL.");
  process.exit(2);
}
const trustedHosts = new Set([baseUrl.host]);

const folder = join(args.out ? resolve(args.out) : LIBRARY, "past-papers", `${subject.code}-${subject.slug}`);
const candidates = pastPaperCandidates({
  subjectCode: subject.code,
  fromYear,
  toYear,
  sessions: ["m", "s", "w"],
  components: series.components,
  variants: series.variants,
  fileTypes: series.fileTypes ?? ["qp", "ms"],
  sessionFileTypes: args["with-reports"] ? ["er", "gt"] : [],
});

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function isPdfFile(path) {
  try {
    const handle = await open(path, "r");
    try {
      const head = Buffer.alloc(5);
      await handle.read(head, 0, 5, 0);
      return head.toString("latin1") === "%PDF-" && (await handle.stat()).size > 0;
    } finally {
      await handle.close();
    }
  } catch {
    return false;
  }
}

/** One request with retries for network errors and 5xx; a 404 is an answer, not a failure. */
async function request(url, method) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt) await sleep(1000 * 2 ** attempt);
    try {
      const response = await fetch(url, { method, headers: { "user-agent": USER_AGENT }, redirect: "follow", signal: AbortSignal.timeout(90_000) });
      if (!trustedHosts.has(new URL(response.url).host)) throw new Error(`redirected off the source to ${new URL(response.url).host}`);
      if (response.status >= 500 || response.status === 429) {
        lastError = new Error(`HTTP ${response.status}`);
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function fetchOne(paper) {
  const name = pastPaperFileName(paper);
  const target = join(folder, String(paper.year), name);
  if (await isPdfFile(target)) return { name, outcome: "had" };
  const url = new URL(name, base).href;

  if (args["dry-run"]) {
    const response = await request(url, "HEAD");
    await response.body?.cancel();
    return { name, outcome: response.ok ? "available" : "missing" };
  }

  const response = await request(url, "GET");
  if (response.status === 404) {
    await response.body?.cancel();
    return { name, outcome: "missing" };
  }
  if (!response.ok) {
    await response.body?.cancel();
    return { name, outcome: "failed", detail: `HTTP ${response.status}` };
  }
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) {
    await response.body?.cancel();
    return { name, outcome: "failed", detail: `too large (${declared} bytes)` };
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_BYTES) return { name, outcome: "failed", detail: `bad size (${bytes.length} bytes)` };
  // A missing file sometimes comes back as an HTML page with status 200; only real PDFs are kept.
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") return { name, outcome: "missing" };

  await mkdir(dirname(target), { recursive: true });
  const partial = `${target}.part`;
  await writeFile(partial, bytes);
  await rename(partial, target);
  return { name, outcome: "downloaded", bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), source: url };
}

async function main() {
  console.log(`${subject.name} ${subject.code}, ${fromYear}-${toYear}: ${candidates.length} possible files${args["dry-run"] ? " (dry run: nothing is downloaded)" : ""}.`);
  console.log(`Into ${relative(ROOT, folder)}/`);
  const results = new Array(candidates.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < candidates.length) {
      const index = next++;
      try {
        results[index] = await fetchOne(candidates[index]);
      } catch (error) {
        results[index] = { name: pastPaperFileName(candidates[index]), outcome: "failed", detail: String(error?.message ?? error) };
      }
      done += 1;
      if (done % 25 === 0 || done === candidates.length) process.stdout.write(`  ${done}/${candidates.length} checked\n`);
      await sleep(150);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const by = (outcome) => results.filter((r) => r.outcome === outcome);
  const missing = by("missing").map((r) => r.name);
  // Group what is missing by session, e.g. "m20 ... m26" or "w26", so a gap reads as a whole sitting.
  const missingSessions = new Map();
  for (const name of missing) {
    const sitting = name.split("_")[1];
    missingSessions.set(sitting, (missingSessions.get(sitting) ?? 0) + 1);
  }

  if (!args["dry-run"]) {
    const manifestPath = join(folder, "manifest.json");
    let manifest = { subject: subject.code, files: {} };
    try {
      manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    } catch {}
    for (const r of by("downloaded")) manifest.files[r.name] = { sha256: r.sha256, bytes: r.bytes, source: r.source, fetchedAt: new Date().toISOString() };
    manifest.checkedAt = new Date().toISOString();
    manifest.notAvailable = missing;
    await mkdir(folder, { recursive: true });
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }

  console.log("");
  if (args["dry-run"]) console.log(`Available to download: ${by("available").length}`);
  else console.log(`Downloaded: ${by("downloaded").length}`);
  console.log(`Already here: ${by("had").length}`);
  console.log(`Not available: ${missing.length}${missingSessions.size ? ` (by sitting: ${[...missingSessions].map(([s, n]) => `${s} ${n}`).join(", ")})` : ""}`);
  const failed = by("failed");
  if (failed.length) {
    console.log(`Failed: ${failed.length} (run the script again to retry)`);
    for (const r of failed.slice(0, 20)) console.log(`  ${r.name}: ${r.detail}`);
    process.exitCode = 1;
  }
  // Leftover partial files from a crash are never mistaken for papers, but tidy them anyway.
  for (const r of results) {
    const leftover = join(folder, r.name.split("_")[1].replace(/^[msw]/, "20"), `${r.name}.part`);
    if (await stat(leftover).catch(() => null)) await rm(leftover);
  }
}

await main();
