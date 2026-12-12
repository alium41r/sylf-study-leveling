# Adding a subject to Resources, end to end

The runbook for taking a Cambridge International A Level subject from nothing to published past papers, a tagged question bank and working worksheets. Further Mathematics 9231 and Computer Science 9618 were both done this way. The design behind each step is in the [Resources README](README.md); this page is the order of work, the commands and what went wrong before.

Agents: the project skill `.claude/skills/resources-add-subject/SKILL.md` points here. The owner has given standing permission to run every step, the paid ones included, when they ask for a subject.

## Before you start

- **Secrets stay in `.env.local`.** The scripts need `DIRECT_URL`, the `R2_*` values and `DEEPSEEK_API_KEY`. Never print, echo or pass them through a tool parameter, never commit `.env.local`, and never put a PDF in `public/` or in git (`a-level-resources/` is ignored). The R2 bucket stays private.
- **One database.** Local and production share it, so `import`, `publish`, `load`, `tag` and `review-apply` change what students see. Everything is imported as a draft and nothing reaches a student until `publish`; tags reach worksheets only when `CONFIRMED`.
- **This Mac has 8 GB of RAM.** Run one heavy script at a time, Vitest with `--maxWorkers=1 --exclude ".claude/**"`, and long scripts in the background.
- **Money.** Downloading, importing and segmenting are free. Tagging calls DeepSeek Flash and prints its cost (9618's 886 questions cost $0.37). The review uses Claude Haiku subagents when there are many uncertain parts; a few dozen can be reviewed directly.

## 1. Catalog and download

1. **Catalog.** The subject must be in `RESOURCE_SUBJECTS` in `lib/resources/catalog.ts` (code, slug, name, level and its papers with names). The six CAIE STEM subjects are already there.
2. **Series.** Add the subject's components, variants and file types to `SERIES` in `scripts/resources/fetch-papers.mjs`. Check the syllabus for which papers it sets and whether it has inserts (`in`) or source files (`sf`), as Computer Science does.
3. **Download:**
   ```bash
   node scripts/resources/fetch-papers.mjs --subject <code> --dry-run
   node scripts/resources/fetch-papers.mjs --subject <code> --from <first syllabus year>
   ```
   Files land in `a-level-resources/past-papers/<code>-<slug>/<year>/` with Cambridge names (`9618_s23_qp_21.pdf`). Re-running finishes an interrupted download. Start at the first year of the current syllabus (9231 from 2020, 9618 from 2021); older papers follow a different syllabus and the tree will not fit them.

## 2. Add the papers to Sylf

```bash
node scripts/resources/library.mjs import --dry-run
node scripts/resources/library.mjs import
node scripts/resources/library.mjs publish --subject <code> --kind past-papers
node scripts/resources/library.mjs status
```

`import` uploads each PDF to R2 keyed by SHA-256 and records it as a draft; it is safe to repeat. `publish` makes the subject's papers visible at `/resources/past-papers/<slug>` and in the Focus page's Resources tool.

## 3. Write the syllabus tree

Create `lib/resources/syllabus/<code>.ts` with `buildPaper(...)` per component (see `9231.ts` and `9618.ts`) and register it in `SYLLABI` in `lib/resources/syllabus/index.ts`. The worksheet builder appears for a subject as soon as its tree is registered, so do not deploy the tree before the bank is loaded and tagged.

- **Source it from the published syllabus** for the edition you downloaded (`edition`, `firstYear`). Each paper gets its real `minutes` and `marks`; segmentation checks every paper against `marks`.
- **Chapters** are what students pick, so keep them to the syllabus's main topics (6 to 9 per paper). **Concepts** are single learning outcomes phrased as something a question asks a student to do.
- **Ids are positional and append-only.** Once questions are tagged, never reorder or delete; add at the end of a list, or mark a concept `retired`.
- **Skills** (`SKILLS` in `lib/resources/worksheets/tagging.ts`) are shared by every subject and also append-only. Add a skill only at the end, and only when no existing one fits the subject's command words.
- Run `npm run test -- --run --maxWorkers=1 __tests__/lib/resources` afterwards.

## 4. Segment the papers

```bash
node scripts/resources/segment-papers.mjs --subject <code> --only <code>_s23_qp_11   # one paper per component first
node scripts/resources/segment-papers.mjs --subject <code>                            # then all (background, ~10–20 min)
```

It writes `a-level-resources/question-bank/<code>/<stem>.json` and `_summary.json`. A paper passes when its marks add up to the tree's total, its numbering is complete and every part has mark-scheme rows. **Try one paper of each component before the full run**: every new subject has so far shown a layout the segmenter had not met. To see what it read, print the lines around a failing part with `documentLines` from `lib/resources/segment/lines.ts` and the raw items from `scripts/resources/pdf-text.mjs`.

Layouts already handled, so a new failure is something else:

| Symptom | Cause | Where it is handled |
| --- | --- | --- |
| "Part … has no mark bracket" on a part whose answer space fills the page | The `[n]` sits below the footer line's top edge, or shares a row with the last dotted answer line | `documentLines` keeps a lone `[n]` (or dots then `[n]`) in the footer zone (`lines.ts`) |
| Marks add up to more than the paper's total | A trace table's heading ends in `Mix[4]`, or array index columns read `[1] [2] [3] [4]` | `MARK` ignores a bracket glued to a name, and `INDEX_ROW` ignores a run of brackets (`question-paper.ts`) |
| Questions stop early; later ones fold into the last found | A page was taken for the cover: a table row ending in the single word "instructions" | Only the capitalised `INSTRUCTIONS` heading counts (`COVER_HEADING`) |
| Marks short by one part near the end | "BLANK PAGE" with "Question 8(d) starts on page 18." was not blank, so it ended the paper | A page holding only those pointers is blank |
| "No mark scheme rows for 3(b)(iii)" | The scheme's own typo, `3(b(iii)` | The label reader restores the missing `)` (`mark-scheme.ts`) |
| Mark-scheme crops cut through table rows | Ruled tables | `refine.ts` snaps to the table's lines |
| Fractions or superscripts sliced between a lead-in and its first part | Shared edge | `splitSharedEdges` in `refine.ts` |

Fix a segmenter problem in `lib/resources/segment/` so it stays subject-neutral (it reads position and reading order, never subject content), add a test beside the existing ones in `__tests__/lib/resources/segment.test.ts`, and re-run. Then prove the fix changed nothing for the subjects already in the bank; it writes nothing:

```bash
node scripts/resources/segment-papers.mjs --subject 9231 --compare
``` Papers that still fail are skipped by `load` and listed; a handful is acceptable.

## 5. Load, tag, review, finish

```bash
node scripts/resources/question-bank.mjs load --subject <code>
node scripts/resources/question-bank.mjs tag --subject <code> --limit 10      # look at the result first
node scripts/resources/question-bank.mjs tag --subject <code> --concurrency 4 # then the rest (background)
node scripts/resources/question-bank.mjs status --subject <code>
```

- **`load`** needs the papers imported (step 2). It refreshes crops and text when run again and never touches tags.
- **`tag`** sends each question to DeepSeek Flash with its paper's closed concept list (and a picture where the text is thin). Tags at confidence 0.75 or more are `CONFIRMED`; the rest stay `PROPOSED`.
- **Review the `PROPOSED` parts:**
  ```bash
  node scripts/resources/question-bank.mjs review-export --subject <code> --out <scratchpad>/review-<code>
  ```
  Each `batch-N.json` holds parts with their proposed tags, text and picture path, beside `concepts-paper-<n>.txt`. Give batches to Claude Haiku subagents (several in parallel); each writes a verdicts file, an array of `{ "id", "verdict": "confirm" | "retag" | "reject", "concepts"?: [ids], "standalone"?: bool, "reviewer": "claude-haiku" }`, then:
  ```bash
  node scripts/resources/question-bank.mjs review-apply --subject <code> --file <verdicts.json>
  ```
  `retag` concepts must come from the same paper's list. `reject` drops a part that is not a real question (an instruction line, a cover-page item).
- **`finish`** groups near-identical parts into families and sets difficulty bands per paper. Run it last, and again after any re-tag:
  ```bash
  node scripts/resources/question-bank.mjs finish --subject <code>
  ```

## 6. Check, then ship

- **Tests and types:** `npm run test -- --run --maxWorkers=1 --exclude ".claude/**" __tests__/lib/resources __tests__/api/resources __tests__/app/resources`, then typecheck and `npx eslint lib/resources scripts/resources`.
- **In the browser** (signed in as an approved account): `/resources/worksheet-generator/<slug>` shows every paper's chapters with question counts; generate a worksheet from two chapters, open it and check the crops (question and mark scheme) and the index drawer. Never open `/focus` on the owner's account: it starts a real session.
- **Docs:** update the "Trying it" and worksheets sections of [README.md](README.md) and the table above if you taught the segmenter something new.
- **Deploy:** commit on the working branch. If the owner wants it live, merge it onto `origin/main` without moving the local `main` (another worktree may have it checked out):
  ```bash
  git fetch -q origin && t=$(git merge-tree --write-tree origin/main HEAD) && m=$(git commit-tree "$t" -p origin/main -p HEAD -m "Merge: <what>") && git push -q origin "${m}:refs/heads/main"
  ```
  `merge-tree` stops with conflicts instead of writing a tree; resolve them on the branch first. Vercel builds `main` for production; confirm the deployment for that commit is `READY`.

## Subjects so far

| Subject | Papers | Bank | Notes |
| --- | --- | --- | --- |
| Further Mathematics 9231 | 312 | Tagged, Haiku-reviewed | The first subject; segmenter written for it. |
| Computer Science 9618 | 282 files, 118 question papers | 886 questions, 3,017 parts, all confirmed (DeepSeek $0.37; 15 uncertain parts reviewed by hand) | Five segmenter fixes (see the table above); skills `define`, `describe`, `trace`, `write-code`, `draw` added. The review showed three gaps in the first tree, appended as concepts: IDE features and good practice in Paper 2, assembly language in Paper 3. Expect a first tree to miss topics a paper examines outside its own syllabus section. |
