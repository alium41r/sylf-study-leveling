#!/usr/bin/env node
/**
 * Finds every question, its parts, marks and mark-scheme rows in a subject's past papers, using lib/resources/segment/.
 *
 *   node scripts/resources/segment-papers.mjs --subject 9231 [--folder a-level-resources] [--only 9231_s21_qp_12]
 *   node scripts/resources/segment-papers.mjs --subject 9231 --compare   # after changing lib/resources/segment/
 *
 * `--compare` segments again in memory and reports every paper whose questions, parts, marks, scheme labels or pass/fail
 * differ from the stored results, writing nothing: run it for each subject already in the bank after a segmenter change.
 *
 * Reads question papers and their mark schemes from the local library folder, checks each against its paper's total from
 * the syllabus tree, and writes one JSON file per paper to <folder>/question-bank/<code>/, plus a summary. Nothing is sent
 * anywhere; a later step loads accepted papers into the database. A paper passes when its marks add up, its numbering is
 * complete and every part has mark-scheme rows whose totals agree; anything else is listed for review.
 *
 * Crops are then tidied against each page's picture (lib/resources/segment/refine.ts): mark-scheme crops snap to their table's
 * ruled lines, and no crop edge runs through ink.
 */
import { readdir, mkdir, writeFile } from "node:fs/promises";
import { join, resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { quietTypeScriptImports, resolveTypeScriptImports } from "./quiet-ts.mjs";

quietTypeScriptImports();
await resolveTypeScriptImports();
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { readPdfText } = await import("./pdf-text.mjs");
const { inkReader } = await import("./pdf-ink.mjs");
const { segmentQuestionPaper, segmentMarkScheme, pairMarkScheme, refineSchemeRegions, refineQuestionRegions, splitSharedEdges } = await import("../../lib/resources/segment/index.ts");
const { parsePastPaperName } = await import("../../lib/resources/filenames.ts");
const { syllabusPaper } = await import("../../lib/resources/syllabus/index.ts");

const { values } = parseArgs({ options: { subject: { type: "string" }, folder: { type: "string", default: "a-level-resources" }, only: { type: "string" }, compare: { type: "boolean", default: false } } });
if (!values.subject) {
  console.error("Usage: node scripts/resources/segment-papers.mjs --subject <code> [--folder a-level-resources] [--only <file stem>]");
  process.exit(2);
}
const folder = resolve(ROOT, values.folder);

async function* pdfs(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* pdfs(path);
    else if (entry.name.endsWith(".pdf")) yield path;
  }
}

const papers = [];
const files = new Map();
for await (const path of pdfs(join(folder, "past-papers"))) files.set(basename(path, ".pdf"), path);
for (const [stem, path] of files) {
  const name = parsePastPaperName(`${stem}.pdf`);
  if (!name || name.subjectCode !== values.subject || name.fileType !== "qp" || !name.component) continue;
  if (values.only && stem !== values.only) continue;
  papers.push({ stem, path, name, ms: files.get(stem.replace("_qp_", "_ms_")) ?? null });
}
papers.sort((a, b) => a.stem.localeCompare(b.stem));

/** Tidies every crop of a paper in place: question crops against the question paper's pages, scheme crops against the mark scheme's. */
async function tidyCrops(paper, questions, schemes) {
  const qpRegions = questions.flatMap((q) => [q.regions, ...q.parts.flatMap((p) => [p.regions, p.context ?? []])]);
  const qpInk = await inkReader(paper.path);
  await qpInk.load(new Set(qpRegions.flat().map((r) => r.page)));
  // A lead-in and the part after it share their boundary: move it as one, then tidy each edge.
  splitSharedEdges(qpRegions, qpInk.map);
  for (const list of qpRegions) list.splice(0, list.length, ...refineQuestionRegions(list, qpInk.map));
  await qpInk.close();
  if (!paper.ms) return;
  const entries = [...schemes.values()].flat();
  const msInk = await inkReader(paper.ms);
  await msInk.load(new Set(entries.flatMap((e) => e.regions.map((r) => r.page))));
  // One entry can be listed under several parts; tidy each once.
  for (const entry of new Set(entries)) entry.regions = refineSchemeRegions(entry.regions, msInk.map);
  await msInk.close();
}

const out = join(folder, "question-bank", values.subject);

if (values.compare) {
  const { readFile } = await import("node:fs/promises");
  const shape = (questions, schemeOf) =>
    JSON.stringify(questions.map((q) => [q.label, q.marks, q.text, q.parts.map((p) => [p.label, p.marks, p.text, (schemeOf(p) ?? []).map((e) => e.label)])]));
  let same = 0;
  const changed = [];
  for (const paper of papers) {
    let stored;
    try { stored = JSON.parse(await readFile(join(out, `${paper.stem}.json`), "utf8")); } catch { changed.push(`${paper.stem}: no stored result`); continue; }
    const spec = syllabusPaper(values.subject, paper.name.component);
    const qp = segmentQuestionPaper(await readPdfText(paper.path), { expectedTotal: spec?.marks });
    const ms = paper.ms ? segmentMarkScheme(await readPdfText(paper.ms)) : { entries: [], issues: [{ code: "mark-scheme-missing" }] };
    const paired = pairMarkScheme(qp.questions, ms.entries);
    const passed = qp.issues.length + ms.issues.length + paired.issues.length === 0;
    if (passed !== stored.passed) changed.push(`${paper.stem}: ${stored.passed ? "passed" : "failed"} before, ${passed ? "passes" : "fails"} now`);
    else if (shape(qp.questions, (p) => paired.schemes.get(p.label)) !== shape(stored.questions, (p) => p.markScheme)) changed.push(`${paper.stem}: questions or parts differ`);
    else same += 1;
  }
  console.log(`${same} of ${papers.length} papers segment as stored.${changed.length ? `\n  ${changed.join("\n  ")}` : ""}`);
  process.exit(0);
}

await mkdir(out, { recursive: true });
const summary = { subject: values.subject, generatedAt: new Date().toISOString(), papers: 0, passed: 0, questions: 0, parts: 0, review: [] };
for (const paper of papers) {
  const spec = syllabusPaper(values.subject, paper.name.component);
  const qp = segmentQuestionPaper(await readPdfText(paper.path), { expectedTotal: spec?.marks });
  const ms = paper.ms ? segmentMarkScheme(await readPdfText(paper.ms)) : { entries: [], issues: [{ code: "mark-scheme-missing", message: "No mark scheme file." }] };
  const paired = pairMarkScheme(qp.questions, ms.entries);
  await tidyCrops(paper, qp.questions, paired.schemes);
  const issues = [...qp.issues, ...ms.issues, ...paired.issues];
  const record = {
    stem: paper.stem,
    markScheme: paper.ms ? basename(paper.ms, ".pdf") : null,
    subject: values.subject,
    component: paper.name.component,
    variant: paper.name.variant,
    session: paper.name.session,
    year: paper.name.year,
    totalMarks: qp.totalMarks,
    expectedTotal: spec?.marks ?? null,
    passed: issues.length === 0,
    issues,
    questions: qp.questions.map((q) => ({
      ...q,
      markScheme: q.parts.length ? null : (paired.schemes.get(q.label) ?? []).map((e) => ({ label: e.label, regions: e.regions, total: e.total })),
      parts: q.parts.map((p) => ({ ...p, markScheme: (paired.schemes.get(p.label) ?? []).map((e) => ({ label: e.label, regions: e.regions, total: e.total })) })),
    })),
  };
  await writeFile(join(out, `${paper.stem}.json`), JSON.stringify(record, null, 1));
  summary.papers += 1;
  summary.questions += qp.questions.length;
  summary.parts += qp.questions.reduce((n, q) => n + Math.max(1, q.parts.length), 0);
  if (record.passed) summary.passed += 1;
  else summary.review.push({ stem: paper.stem, issues: issues.map((i) => i.message) });
  process.stdout.write(`${record.passed ? "ok    " : "REVIEW"} ${paper.stem}  ${qp.questions.length} questions, ${qp.totalMarks}/${spec?.marks ?? "?"} marks${record.passed ? "" : `  ${issues[0].message}`}\n`);
}
await writeFile(join(out, "_summary.json"), JSON.stringify(summary, null, 1));
console.log(`\n${summary.passed}/${summary.papers} papers passed; ${summary.questions} questions, ${summary.parts} parts. Results in ${out}`);
