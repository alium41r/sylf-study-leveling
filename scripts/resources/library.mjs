#!/usr/bin/env node
/**
 * The Resources library from this computer: uploads PDFs to the private R2 bucket, records them, and publishes them.
 *
 *   node scripts/resources/library.mjs import [folder] [--dry-run]   # default folder: a-level-resources/
 *   node scripts/resources/library.mjs publish --subject 9231 [--kind past-papers] [--year 2021] [--dry-run]
 *   node scripts/resources/library.mjs unpublish --subject 9231 [...]
 *   node scripts/resources/library.mjs status
 *
 * Folder layout (see a-level-resources/README.md):
 *   past-papers/<subject>/<year>/9231_s21_qp_12.pdf   Cambridge file names; subject, session, year, paper and type come from the name
 *   topicals/<code or slug>/<title>.pdf
 *   notes/<code or slug>/<title>.pdf
 *
 * Import is safe to repeat: a file is identified by its SHA-256, so one already uploaded or recorded is skipped, and an
 * interrupted run is finished by running it again. Everything is imported as a draft; students see nothing until publish.
 * Needs R2_* and DIRECT_URL in .env.local.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { quietTypeScriptImports } from "./quiet-ts.mjs";

// lib/resources/server/r2.ts is server-only; Node loads it under the react-server condition, so re-run with it.
if (!process.execArgv.includes("--conditions=react-server")) {
  const run = spawnSync(process.execPath, ["--conditions=react-server", ...process.execArgv, fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: "inherit" });
  process.exit(run.status ?? 1);
}

quietTypeScriptImports();
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { default: nextEnv } = await import("@next/env");
nextEnv.loadEnvConfig(ROOT, false, { info() {}, error: console.error });
const { default: pg } = await import("pg");
const { PDFDocument } = await import("pdf-lib");
const { r2Config, presignR2, pdfObjectKey } = await import("../../lib/resources/server/r2.ts");
const { placeLibraryFile } = await import("../../lib/resources/filenames.ts");
const { resourceSubject } = await import("../../lib/resources/catalog.ts");

const MAX_BYTES = 200 * 1024 * 1024; // the database's limit
const CONCURRENCY = 3;
const KINDS = { "past-papers": "PAST_PAPER", topicals: "TOPICAL", notes: "NOTE" };

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    "dry-run": { type: "boolean", default: false },
    subject: { type: "string" },
    kind: { type: "string" },
    year: { type: "string" },
    all: { type: "boolean", default: false },
  },
});
const [command, folderArg] = positionals;

function usage(message) {
  if (message) console.error(message);
  console.error("Usage: node scripts/resources/library.mjs import [folder] [--dry-run] | publish|unpublish --subject <code> [--kind past-papers|topicals|notes] [--year YYYY] [--dry-run] | status");
  process.exit(2);
}

/** A small pool, so the import's workers can query at the same time. */
function database() {
  if (!process.env.DIRECT_URL) usage("DIRECT_URL is not set (.env.local).");
  return new pg.Pool({ connectionString: process.env.DIRECT_URL, max: CONCURRENCY });
}

/** A path for messages: relative to the repository when inside it. */
const shown = (path) => {
  const inside = relative(ROOT, path);
  return inside && !inside.startsWith("..") ? inside : path;
};

// ─── Import ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Every PDF under the folder, skipping hidden files, partial downloads and links (which could point anywhere). */
async function listPdfs(folder) {
  const found = [];
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(".pdf")) found.push(path);
    }
  };
  await walk(folder);
  return found.sort();
}

/** What a file is, from where it sits and what it is called; a string says why it cannot be placed. */
const classify = (folder, path) =>
  placeLibraryFile(relative(folder, path).split(sep), (codeOrSlug) => resourceSubject(codeOrSlug));

async function readPdf(path) {
  const info = await stat(path);
  if (info.size === 0 || info.size > MAX_BYTES) return { problem: `Size ${info.size} bytes is outside 1 byte to 200 MiB.` };
  const bytes = await readFile(path);
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") return { problem: "Not a PDF (it does not start with %PDF-)." };
  let pageCount;
  try {
    pageCount = (await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })).getPageCount();
  } catch (error) {
    return { problem: `The PDF could not be read: ${error.message}` };
  }
  if (pageCount < 1 || pageCount > 1000) return { problem: `It has ${pageCount} pages; 1 to 1000 are allowed.` };
  return { bytes, pageCount, sha256: createHash("sha256").update(bytes).digest("hex") };
}

async function r2Request(config, method, key, body) {
  let lastError;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (attempt) await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
    try {
      const url = presignR2(config, method, key, { expiresSeconds: 300 });
      const response = await fetch(url, {
        method,
        body,
        headers: body ? { "content-type": "application/pdf", "content-length": String(body.length) } : undefined,
        signal: AbortSignal.timeout(300_000),
      });
      await response.body?.cancel();
      if (response.status >= 500 || response.status === 429) {
        lastError = new Error(`R2 answered ${response.status}`);
        continue;
      }
      return response.status;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function importFolder() {
  const folder = resolve(folderArg ?? join(ROOT, "a-level-resources"));
  const dryRun = args["dry-run"];
  const config = r2Config();
  if (!config && !dryRun) usage("R2 is not configured (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET in .env.local).");
  const files = await listPdfs(folder);
  console.log(`${files.length} PDFs in ${shown(folder)}${dryRun ? " (dry run: nothing is uploaded or recorded)" : ""}.`);

  const db = database();
  const report = { imported: [], alreadyThere: [], unplaced: [], problems: [] };
  let next = 0;
  let done = 0;

  const importOne = async (path) => {
    const file = relative(folder, path);
    const place = classify(folder, path);
    if (typeof place === "string") return report.unplaced.push({ file, reason: place });
    const pdf = await readPdf(path);
    if (pdf.problem) return report.problems.push({ file, reason: pdf.problem });

    const known = await db.query(`select id from "ResourceDocument" where sha256 = $1`, [pdf.sha256]);
    if (known.rowCount) return report.alreadyThere.push({ file });
    if (place.kind === "PAST_PAPER") {
      const taken = await db.query(
        `select "sourceName" from "ResourceDocument" where kind = 'PAST_PAPER' and "subjectCode" = $1 and year = $2 and session = $3
           and component is not distinct from $4 and variant is not distinct from $5 and "fileType" = $6`,
        [place.subjectCode, place.year, place.session, place.component, place.variant, place.fileType],
      );
      if (taken.rowCount) return report.problems.push({ file, reason: `A different file is already recorded for this paper (${taken.rows[0].sourceName}).` });
    }
    if (dryRun) return report.imported.push({ file, title: place.title, pages: pdf.pageCount });

    const key = pdfObjectKey(pdf.sha256);
    const head = await r2Request(config, "HEAD", key);
    if (head === 404) {
      const put = await r2Request(config, "PUT", key, pdf.bytes);
      if (put !== 200) return report.problems.push({ file, reason: `Upload failed: R2 answered ${put}.` });
    } else if (head !== 200) {
      return report.problems.push({ file, reason: `R2 answered ${head} when checking for the file.` });
    }
    try {
      await db.query(
        `insert into "ResourceDocument" (id, kind, status, title, sha256, bytes, "pageCount", "subjectCode", session, year, component, variant, "fileType", "sourceName", "updatedAt")
         values (gen_random_uuid(), $1, 'DRAFT', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now())`,
        [place.kind, place.title, pdf.sha256, pdf.bytes.length, pdf.pageCount, place.subjectCode, place.session, place.year, place.component, place.variant, place.fileType, basename(path).slice(0, 255)],
      );
    } catch (error) {
      if (error.code === "23505") return report.alreadyThere.push({ file });
      throw error;
    }
    report.imported.push({ file, title: place.title, pages: pdf.pageCount });
  };

  const worker = async () => {
    while (next < files.length) {
      const path = files[next++];
      try {
        await importOne(path);
      } catch (error) {
        const missing = error.code === "42703" || error.code === "42P01";
        report.problems.push({ file: relative(folder, path), reason: missing ? `${error.message}: apply the pending migrations first.` : error.message });
      }
      done += 1;
      if (done % 25 === 0 || done === files.length) console.log(`  ${done}/${files.length}`);
    }
  };
  try {
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  } finally {
    await db.end();
  }

  const reportPath = join(folder, "import-report.json");
  await writeFile(reportPath, `${JSON.stringify({ at: new Date().toISOString(), dryRun, ...report }, null, 2)}\n`);
  console.log("");
  console.log(`${dryRun ? "Would import" : "Imported as drafts"}: ${report.imported.length}`);
  console.log(`Already in the library: ${report.alreadyThere.length}`);
  console.log(`Could not place: ${report.unplaced.length}`);
  console.log(`Problems: ${report.problems.length}`);
  for (const item of [...report.unplaced, ...report.problems].slice(0, 15)) console.log(`  ${item.file}: ${item.reason}`);
  if (report.unplaced.length + report.problems.length > 15) console.log("  ...");
  console.log(`Full list: ${shown(reportPath)}`);
  if (!dryRun && report.imported.length) console.log("Students see none of it until you run: node scripts/resources/library.mjs publish --subject <code>");
  if (report.problems.length) process.exitCode = 1;
}

// ─── Publish, unpublish, status ───────────────────────────────────────────────────────────────────────────────────

function filters() {
  const where = [];
  const params = [];
  if (args.subject) {
    const subject = resourceSubject(args.subject);
    if (!subject) usage(`Unknown subject "${args.subject}".`);
    params.push(subject.code);
    where.push(`"subjectCode" = $${params.length}`);
  } else if (!args.all) {
    usage("Name a --subject, or pass --all to include every subject.");
  }
  if (args.kind) {
    const kind = KINDS[args.kind] ?? Object.values(KINDS).find((k) => k === args.kind);
    if (!kind) usage(`--kind must be ${Object.keys(KINDS).join(", ")}.`);
    params.push(kind);
    where.push(`kind = $${params.length}`);
  }
  if (args.year) {
    if (!/^\d{4}$/.test(args.year)) usage("--year must be a year.");
    params.push(Number(args.year));
    where.push(`year = $${params.length}`);
  }
  return { where, params };
}

async function setStatus(to) {
  const from = to === "PUBLISHED" ? "DRAFT" : "PUBLISHED";
  const { where, params } = filters();
  const condition = [`status = '${from}'`, ...where].join(" and ");
  const db = database();
  try {
    if (args["dry-run"]) {
      const { rows } = await db.query(`select count(*)::int as n from "ResourceDocument" where ${condition}`, params);
      console.log(`Would ${to === "PUBLISHED" ? "publish" : "unpublish"} ${rows[0].n} documents.`);
      return;
    }
    const set = to === "PUBLISHED" ? `status = 'PUBLISHED', "publishedAt" = now()` : `status = 'DRAFT', "publishedAt" = null`;
    const result = await db.query(`update "ResourceDocument" set ${set}, "updatedAt" = now() where ${condition}`, params);
    console.log(`${to === "PUBLISHED" ? "Published" : "Unpublished"} ${result.rowCount} documents.`);
  } finally {
    await db.end();
  }
}

async function status() {
  const db = database();
  try {
    const { rows } = await db.query(
      `select coalesce("subjectCode", '-') as subject, kind, status, count(*)::int as n, coalesce(sum(bytes), 0)::bigint as bytes
         from "ResourceDocument" group by 1, 2, 3 order by 1, 2, 3`,
    );
    if (!rows.length) return console.log("The library is empty.");
    for (const row of rows) {
      const name = resourceSubject(row.subject)?.name ?? row.subject;
      console.log(`${name.padEnd(20)} ${row.kind.padEnd(11)} ${row.status.padEnd(10)} ${String(row.n).padStart(5)}  ${(Number(row.bytes) / 1024 / 1024).toFixed(1)} MB`);
    }
  } finally {
    await db.end();
  }
}

try {
  if (command === "import") await importFolder();
  else if (command === "publish") await setStatus("PUBLISHED");
  else if (command === "unpublish") await setStatus("DRAFT");
  else if (command === "status") await status();
  else usage(command ? `Unknown command "${command}".` : undefined);
} catch (error) {
  // 42703 / 42P01: a column or table this script needs is not in the database yet.
  if (error.code === "42703" || error.code === "42P01") {
    console.error(`The database is missing part of the Resources schema (${error.message}). Apply the pending migrations first: node scripts/db/apply-migration.mjs --status`);
  } else {
    console.error(error.message ?? error);
  }
  process.exitCode = 1;
}
