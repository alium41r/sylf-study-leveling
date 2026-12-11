#!/usr/bin/env node
/**
 * The worksheet generator's question bank: loading found questions into the database, tagging them, and reporting.
 *
 *   node scripts/resources/question-bank.mjs load --subject 9231 [--folder a-level-resources]
 *   node scripts/resources/question-bank.mjs tag --subject 9231 [--limit 20] [--retag] [--concurrency 4]
 *   node scripts/resources/question-bank.mjs review-export --subject 9231 --out <dir> [--batch 30]
 *   node scripts/resources/question-bank.mjs review-apply --subject 9231 --file <verdicts.json>
 *   node scripts/resources/question-bank.mjs finish --subject 9231
 *   node scripts/resources/question-bank.mjs status [--subject 9231]
 *
 * `review-export` writes the parts still PROPOSED after tagging into batch files, each with its question's picture and the
 * paper's concept list, for a reviewer (Claude Haiku subagents) to confirm or correct. `review-apply` stores their verdicts as
 * tagSource 'review', checked against the syllabus tree; a later `tag --retag` does not overwrite them.
 *
 * `finish` groups tagged parts into families of near-identical questions and bands each paper's parts by difficulty
 * (lib/resources/worksheets/families.ts). Run it after tagging or review; it is cheap and repeatable.
 *
 * `tag` sends each untagged question to DeepSeek Flash (Sylf's own model, lib/ai) with its paper's closed concept list, and a
 * picture of the question when it has little text or a diagram. Replies are checked against the syllabus tree
 * (lib/resources/worksheets/tagging.ts); confident tags are confirmed, the rest stay PROPOSED for review. It runs outside every
 * student quota and prints what it cost.
 *
 * `load` reads <folder>/question-bank/<code>/*.json written by segment-papers.mjs and stores each passed paper's questions and
 * parts against its library documents. Running it again refreshes crops and text but never touches tags or review status, so
 * work done on the bank is kept. Papers that did not pass their checks are skipped and listed.
 */
import { readdir, readFile } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { quietTypeScriptImports, resolveTypeScriptImports } from "./quiet-ts.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { default: nextEnv } = await import("@next/env");
nextEnv.loadEnvConfig(ROOT, false, { info() {}, error: console.error });
const { default: pg } = await import("pg");

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    subject: { type: "string" },
    folder: { type: "string", default: "a-level-resources" },
    limit: { type: "string" },
    retag: { type: "boolean", default: false },
    concurrency: { type: "string", default: "4" },
    out: { type: "string" },
    file: { type: "string" },
    batch: { type: "string", default: "30" },
  },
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

/** Confident tags go straight to worksheets; the rest wait for review. */
const CONFIRM_AT = 0.75;

async function tag() {
  if (!args.subject) usage("tag needs --subject.");
  quietTypeScriptImports();
  await resolveTypeScriptImports();
  const { deepseekJson } = await import("./deepseek.mjs");
  const { DEEPSEEK_MODELS } = await import("../../lib/ai/config.ts");
  const { syllabusPaper } = await import("../../lib/resources/syllabus/index.ts");
  const { resourceSubject } = await import("../../lib/resources/catalog.ts");
  const tagging = await import("../../lib/resources/worksheets/tagging.ts");
  const { renderRegions, closeAll } = await import("./pdf-crop.mjs");

  const model = DEEPSEEK_MODELS.flash;
  if (!process.env.DEEPSEEK_API_KEY) usage("DEEPSEEK_API_KEY is not set (.env.local).");
  const subjectName = resourceSubject(args.subject)?.name ?? args.subject;
  const files = await localPapers(resolve(ROOT, args.folder));
  const { rows: questions } = await db.query(
    `SELECT q.id, q.component, q.year, q.session, q.variant, q.number, q.text, q.regions,
            (SELECT max(o.number) FROM "ResourceQuestion" o WHERE o."documentId" = q."documentId") AS "questionCount",
            (SELECT json_agg(json_build_object('id', p.id, 'label', p.label, 'marks', p.marks) ORDER BY p.position)
               FROM "ResourceQuestionPart" p WHERE p."questionId" = q.id) AS parts
       FROM "ResourceQuestion" q
      WHERE q."subjectCode" = $1 AND q.status <> 'REJECTED'
        AND ($2 OR EXISTS (SELECT 1 FROM "ResourceQuestionPart" p WHERE p."questionId" = q.id AND p."chapterId" IS NULL))
      ORDER BY q.year DESC, q.session, q.component, q.variant, q.number
      ${args.limit ? "LIMIT " + Number(args.limit) : ""}`,
    [args.subject, args.retag],
  );
  console.log(`Tagging ${questions.length} questions with ${model}.`);
  const usage = { promptTokens: 0, completionTokens: 0, cacheHitTokens: 0, images: 0 };
  let done = 0;
  let confirmed = 0;
  let proposed = 0;
  const failed = [];

  const tagOne = async (q) => {
    const paper = syllabusPaper(args.subject, q.component);
    if (!paper) throw new Error(`No syllabus tree for ${args.subject} paper ${q.component}.`);
    const input = { subjectName, paper, text: q.text, parts: q.parts.map((p) => ({ label: p.label, marks: p.marks })) };
    const system = tagging.taggingSystemPrompt(subjectName, paper);
    const content = [{ type: "text", text: tagging.taggingUserPrompt(input) }];
    const stem = `${args.subject}_${q.session}${String(q.year).slice(2)}_qp_${q.component}${q.variant ?? ""}`;
    if (tagging.needsImage(q.text, q.parts.length) && files.has(stem)) {
      const image = await renderRegions(files.get(stem), q.regions.slice(0, 3), { scale: 1.1, quality: 72 });
      content.push({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${Buffer.from(image).toString("base64")}` } });
      usage.images += 1;
    }
    let result = { tags: [], problems: [] };
    const messages = [{ role: "user", content }];
    for (let attempt = 0; attempt < 2; attempt++) {
      const reply = await deepseekJson({ model, system, messages });
      usage.promptTokens += reply.usage?.promptTokens ?? 0;
      usage.completionTokens += reply.usage?.completionTokens ?? 0;
      usage.cacheHitTokens += reply.usage?.cacheHitTokens ?? 0;
      const next = tagging.readTags(reply.text, input);
      if (next.tags.length >= result.tags.length) result = next;
      if (!next.problems.length) break;
      messages.push({ role: "assistant", content: reply.text ?? "" }, { role: "user", content: `Problems: ${next.problems.join(" ")} Reply again with every label, using only ids from the list.` });
    }
    const position = Number(q.number) / Math.max(1, Number(q.questionCount));
    for (const t of result.tags) {
      const part = q.parts.find((p) => p.label === t.label);
      const demanding = t.skills.some((s) => s === "proof" || s === "show-that" || s === "derive") ? 1 : 0;
      // A first difficulty score from the model's estimate, the marks at stake, where the question sits in the paper and the
      // kind of work asked; banding (and later, students' own results) builds on it.
      const score = Math.min(1, Math.max(0, 0.6 * ((t.difficulty - 1) / 4) + 0.15 * (Math.min(part.marks, 8) / 8) + 0.15 * position + 0.1 * demanding));
      const status = t.confidence >= CONFIRM_AT && !result.problems.length ? "CONFIRMED" : "PROPOSED";
      await db.query(
        `UPDATE "ResourceQuestionPart" SET "conceptIds" = $2, "chapterId" = $3, "subtopicId" = $4, skills = $5, standalone = $6,
           difficulty = $7, "tagSource" = 'model', "tagModel" = $8, "tagConfidence" = $9, "taggedAt" = now(), status = $10, "updatedAt" = now()
         WHERE id = $1 AND ("tagSource" IS DISTINCT FROM 'review' OR $11)`,
        [part.id, t.conceptIds, t.chapterId, t.subtopicId, t.skills, t.standalone, score, model, t.confidence, status, args.retag],
      );
      if (status === "CONFIRMED") confirmed += 1;
      else proposed += 1;
    }
    if (result.problems.length) failed.push(`${stem} Q${q.number}: ${result.problems.join(" ")}`);
    done += 1;
    if (done % 25 === 0) process.stdout.write(`  ${done}/${questions.length}\n`);
  };

  const queue = [...questions];
  const workers = Array.from({ length: Math.max(1, Number(args.concurrency)) }, async () => {
    for (let q = queue.shift(); q; q = queue.shift()) {
      try {
        await tagOne(q);
      } catch (error) {
        failed.push(`question ${q.id}: ${error.message}`);
      }
    }
  });
  await Promise.all(workers);
  await closeAll();
  // DeepSeek Flash rates from lib/ai/config.ts (per million tokens).
  const rate = { input: Number(process.env.DEEPSEEK_FLASH_IN_PER_1M ?? 0.3), output: Number(process.env.DEEPSEEK_FLASH_OUT_PER_1M ?? 1.2), cached: Number(process.env.DEEPSEEK_FLASH_IN_CACHED_PER_1M ?? 0.006) };
  const cost = ((usage.promptTokens - usage.cacheHitTokens) * rate.input + usage.cacheHitTokens * rate.cached + usage.completionTokens * rate.output) / 1e6;
  console.log(`Tagged ${done} questions: ${confirmed} parts confirmed, ${proposed} left for review. ${usage.images} sent with a picture.`);
  console.log(`Tokens: ${usage.promptTokens} in (${usage.cacheHitTokens} cached), ${usage.completionTokens} out, about $${cost.toFixed(3)}.`);
  if (failed.length) console.log(`Problems (${failed.length}):\n  ${failed.slice(0, 40).join("\n  ")}`);
}

/** stem → path for every PDF in the local library folder. */
async function localPapers(folder) {
  const found = new Map();
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.name.endsWith(".pdf")) found.set(entry.name.slice(0, -4), path);
    }
  };
  await walk(join(folder, "past-papers"));
  return found;
}

async function reviewExport() {
  if (!args.subject || !args.out) usage("review-export needs --subject and --out.");
  quietTypeScriptImports();
  await resolveTypeScriptImports();
  const { mkdir, writeFile } = await import("node:fs/promises");
  const { syllabusPaper, conceptPlace } = await import("../../lib/resources/syllabus/index.ts");
  const { conceptList } = await import("../../lib/resources/worksheets/tagging.ts");
  const { renderRegions, closeAll } = await import("./pdf-crop.mjs");
  const out = resolve(args.out);
  await mkdir(join(out, "img"), { recursive: true });
  const files = await localPapers(resolve(ROOT, args.folder));
  const { rows } = await db.query(
    `SELECT p.id, p.label, p.marks, p.text, p."conceptIds", p.skills, p.standalone, p."tagConfidence" AS confidence,
            q.id AS "questionId", q.component, q.year, q.session, q.variant, q.number, q.text AS "questionText", q.regions
       FROM "ResourceQuestionPart" p JOIN "ResourceQuestion" q ON q.id = p."questionId"
      WHERE p."subjectCode" = $1 AND p.status = 'PROPOSED' AND p."tagSource" = 'model'
      ORDER BY q.component, q.year, q.session, q.variant, q.number, p.position`,
    [args.subject],
  );
  const components = [...new Set(rows.map((r) => r.component))];
  for (const c of components) await writeFile(join(out, `concepts-paper-${c}.txt`), conceptList(syllabusPaper(args.subject, c)) + "\n");
  const pictured = new Set();
  const items = [];
  for (const r of rows) {
    const stem = `${args.subject}_${r.session}${String(r.year).slice(2)}_qp_${r.component}${r.variant ?? ""}`;
    const image = join(out, "img", `${r.questionId}.jpg`);
    if (!pictured.has(r.questionId) && files.has(stem)) {
      await writeFile(image, await renderRegions(files.get(stem), r.regions.slice(0, 3), { scale: 1.2, quality: 75 }));
      pictured.add(r.questionId);
    }
    const name = (id) => { const p = conceptPlace(id); return p ? `${p.chapter.name} › ${p.subtopic.name} › ${p.concept.name}` : id; };
    items.push({
      id: r.id, paper: stem, part: r.label, marks: r.marks, conceptsFile: `concepts-paper-${r.component}.txt`,
      image: pictured.has(r.questionId) ? image : null, partText: r.text.slice(0, 1500), questionText: r.questionText.slice(0, 2500),
      proposed: { concepts: r.conceptIds.map((id) => ({ id, name: name(id) })), skills: r.skills, standalone: r.standalone, confidence: r.confidence },
    });
  }
  await closeAll();
  const size = Math.max(1, Number(args.batch));
  for (let i = 0; i < items.length; i += size) await writeFile(join(out, `batch-${i / size + 1}.json`), JSON.stringify(items.slice(i, i + size), null, 1));
  console.log(`${items.length} parts in ${Math.ceil(items.length / size)} batches, ${pictured.size} pictures, in ${out}.`);
}

async function reviewApply() {
  if (!args.subject || !args.file) usage("review-apply needs --subject and --file.");
  quietTypeScriptImports();
  await resolveTypeScriptImports();
  const { conceptPlace } = await import("../../lib/resources/syllabus/index.ts");
  const verdicts = JSON.parse(await readFile(resolve(args.file), "utf8"));
  if (!Array.isArray(verdicts)) usage("The verdicts file must hold an array.");
  const counts = { confirm: 0, retag: 0, reject: 0, skipped: [] };
  for (const v of verdicts) {
    const { rows: [part] } = await db.query(`SELECT id, component, "conceptIds", standalone FROM "ResourceQuestionPart" WHERE id = $1 AND "subjectCode" = $2`, [v.id, args.subject]);
    if (!part) { counts.skipped.push(`${v.id}: not found`); continue; }
    if (v.verdict === "reject") {
      await db.query(`UPDATE "ResourceQuestionPart" SET status = 'REJECTED', "tagSource" = 'review', "updatedAt" = now() WHERE id = $1`, [part.id]);
      counts.reject += 1;
      continue;
    }
    const concepts = [...new Set(v.verdict === "retag" ? v.concepts ?? [] : part.conceptIds)]
      .filter((id) => { const p = conceptPlace(id); return p && !p.concept.retired && id.startsWith(`${args.subject}.${part.component}.`); })
      .slice(0, 4);
    if (!concepts.length || !["confirm", "retag"].includes(v.verdict)) { counts.skipped.push(`${v.id}: ${v.verdict} without a valid concept`); continue; }
    const place = conceptPlace(concepts[0]);
    await db.query(
      `UPDATE "ResourceQuestionPart" SET "conceptIds" = $2, "chapterId" = $3, "subtopicId" = $4, standalone = $5, status = 'CONFIRMED',
         "tagSource" = 'review', "tagModel" = $6, "updatedAt" = now() WHERE id = $1`,
      [part.id, concepts, place.chapter.id, place.subtopic.id, typeof v.standalone === "boolean" ? v.standalone : part.standalone, v.reviewer ?? "claude-haiku"],
    );
    counts[v.verdict] += 1;
  }
  console.log(`${counts.confirm} confirmed, ${counts.retag} retagged, ${counts.reject} rejected, ${counts.skipped.length} skipped.`);
  if (counts.skipped.length) console.log("  " + counts.skipped.join("\n  "));
}

async function finish() {
  if (!args.subject) usage("finish needs --subject.");
  quietTypeScriptImports();
  await resolveTypeScriptImports();
  const { assignFamilies, assignBands } = await import("../../lib/resources/worksheets/families.ts");
  const { rows } = await db.query(
    `SELECT p.id, p.component, p."conceptIds", p.skills, p.text, p.difficulty, q.year FROM "ResourceQuestionPart" p
       JOIN "ResourceQuestion" q ON q.id = p."questionId"
      WHERE p."subjectCode" = $1 AND p."chapterId" IS NOT NULL AND p.status <> 'REJECTED'`,
    [args.subject],
  );
  const families = assignFamilies(rows.map((r) => ({ id: r.id, component: r.component, conceptIds: r.conceptIds, skills: r.skills, text: r.text, year: r.year })));
  const bands = assignBands(rows.map((r) => ({ id: r.id, component: r.component, difficulty: r.difficulty })));
  const ids = rows.map((r) => r.id);
  await db.query(
    `UPDATE "ResourceQuestionPart" p SET "familyId" = v.family, band = v.band, "updatedAt" = now()
       FROM unnest($1::uuid[], $2::text[], $3::int[]) AS v(id, family, band) WHERE p.id = v.id`,
    [ids, ids.map((id) => families.get(id) ?? null), ids.map((id) => bands.get(id) ?? null)],
  );
  const sizes = new Map();
  for (const f of families.values()) sizes.set(f, (sizes.get(f) ?? 0) + 1);
  const shared = [...sizes.values()].filter((n) => n > 1);
  console.log(`${rows.length} parts: ${sizes.size} families (${shared.length} with variants, largest ${Math.max(0, ...shared)}), bands assigned per paper.`);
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
  else if (command === "tag") await tag();
  else if (command === "finish") await finish();
  else if (command === "review-export") await reviewExport();
  else if (command === "review-apply") await reviewApply();
  else if (command === "status") await status();
  else usage();
} finally {
  await db.end();
}
