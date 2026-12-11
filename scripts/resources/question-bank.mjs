#!/usr/bin/env node
/**
 * The worksheet generator's question bank: loading found questions into the database, tagging them, and reporting.
 *
 *   node scripts/resources/question-bank.mjs load --subject 9231 [--folder a-level-resources]
 *   node scripts/resources/question-bank.mjs status [--subject 9231]
 *
 * `load` reads <folder>/question-bank/<code>/*.json written by segment-papers.mjs and stores each passed paper's questions and
 * parts against its library documents. Running it again refreshes crops and text but never touches tags or review status, so
 * work done on the bank is kept. Papers that did not pass their checks are skipped and listed.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { default: nextEnv } = await import("@next/env");
nextEnv.loadEnvConfig(ROOT, false, { info() {}, error: console.error });
const { default: pg } = await import("pg");

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: { subject: { type: "string" }, folder: { type: "string", default: "a-level-resources" } },
});
const [command] = positionals;

function usage(message) {
  if (message) console.error(message);
  console.error("Usage: node scripts/resources/question-bank.mjs load --subject <code> [--folder a-level-resources] | status [--subject <code>]");
  process.exit(2);
}
if (!process.env.DIRECT_URL) usage("DIRECT_URL is not set (.env.local).");
const db = new pg.Pool({ connectionString: process.env.DIRECT_URL, max: 2 });

const findDocument = async (client, record, fileType) => {
  const { rows } = await client.query(
    `SELECT id FROM "ResourceDocument" WHERE kind = 'PAST_PAPER' AND "subjectCode" = $1 AND year = $2 AND session = $3
       AND component IS NOT DISTINCT FROM $4 AND variant IS NOT DISTINCT FROM $5 AND "fileType" = $6`,
    [record.subject, record.year, record.session, record.component, record.variant, fileType],
  );
  return rows[0]?.id ?? null;
};

const regionsOf = (scheme) => (scheme ?? []).flatMap((entry) => entry.regions);

async function load() {
  if (!args.subject) usage("load needs --subject.");
  const dir = join(resolve(ROOT, args.folder), "question-bank", args.subject);
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json") && !f.startsWith("_")).sort();
  let papers = 0, questions = 0, parts = 0;
  const skipped = [];
  for (const file of files) {
    const record = JSON.parse(await readFile(join(dir, file), "utf8"));
    if (!record.passed) { skipped.push(`${record.stem}: ${record.issues[0]?.message ?? "did not pass"}`); continue; }
    const client = await db.connect();
    try {
      const paperId = await findDocument(client, record, "qp");
      if (!paperId) { skipped.push(`${record.stem}: not in the library database (run library.mjs import first)`); continue; }
      const schemeId = await findDocument(client, record, "ms");
      await client.query("BEGIN");
      for (const q of record.questions) {
        const { rows } = await client.query(
          `INSERT INTO "ResourceQuestion" (id, "documentId", "markSchemeId", "subjectCode", component, year, session, variant, number, marks, regions, text, "updatedAt")
           VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
           ON CONFLICT ("documentId", number) DO UPDATE SET "markSchemeId" = EXCLUDED."markSchemeId", marks = EXCLUDED.marks,
             regions = EXCLUDED.regions, text = EXCLUDED.text, "updatedAt" = now()
           RETURNING id`,
          [paperId, schemeId, record.subject, record.component, record.year, record.session, record.variant, q.number, q.marks, JSON.stringify(q.regions), q.text],
        );
        const questionId = rows[0].id;
        // A question without parts is one part, so the generator only ever handles parts.
        const units = q.parts.length
          ? q.parts.map((p) => ({ label: p.label, marks: p.marks, regions: p.regions, context: p.context, scheme: regionsOf(p.markScheme), text: p.text }))
          : [{ label: q.label, marks: q.marks, regions: q.regions, context: [], scheme: regionsOf(q.markScheme), text: q.text }];
        for (const [position, unit] of units.entries()) {
          await client.query(
            `INSERT INTO "ResourceQuestionPart" (id, "questionId", "subjectCode", component, label, position, marks, regions, context, "schemeRegions", text, "updatedAt")
             VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())
             ON CONFLICT ("questionId", label) DO UPDATE SET position = EXCLUDED.position, marks = EXCLUDED.marks, regions = EXCLUDED.regions,
               context = EXCLUDED.context, "schemeRegions" = EXCLUDED."schemeRegions", text = EXCLUDED.text, "updatedAt" = now()`,
            [questionId, record.subject, record.component, unit.label, position, unit.marks, JSON.stringify(unit.regions), JSON.stringify(unit.context), JSON.stringify(unit.scheme), unit.text],
          );
          parts += 1;
        }
        questions += 1;
      }
      await client.query("COMMIT");
      papers += 1;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw new Error(`${record.stem}: ${error.message}`);
    } finally {
      client.release();
    }
  }
  console.log(`Loaded ${papers} papers: ${questions} questions, ${parts} parts.`);
  if (skipped.length) console.log(`Skipped ${skipped.length}:\n  ${skipped.join("\n  ")}`);
}

async function status() {
  const { rows } = await db.query(
    `SELECT p."subjectCode", p.component, count(*)::int AS parts, count(*) FILTER (WHERE p."chapterId" IS NOT NULL)::int AS tagged,
            count(*) FILTER (WHERE p.status = 'CONFIRMED')::int AS confirmed, sum(p.marks)::int AS marks
       FROM "ResourceQuestionPart" p ${args.subject ? `WHERE p."subjectCode" = $1` : ""}
      GROUP BY 1, 2 ORDER BY 1, 2`,
    args.subject ? [args.subject] : [],
  );
  if (!rows.length) return console.log("The question bank is empty.");
  for (const r of rows) console.log(`${r.subjectCode} paper ${r.component}: ${r.parts} parts (${r.marks} marks), ${r.tagged} tagged, ${r.confirmed} confirmed`);
}

try {
  if (command === "load") await load();
  else if (command === "status") await status();
  else usage();
} finally {
  await db.end();
}
