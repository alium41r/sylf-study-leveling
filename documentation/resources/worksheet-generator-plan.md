# Worksheet generator: plan

Status: **G1 to G6 built** for Further Mathematics 9231 (11 December 2026); G7 (self-marking and mastery input) and G8 (other subjects) are next. This is the build order and design; the current contract stays in [README.md](README.md), which is updated as each step lands.

## What it does

A student picks chapters, how many questions, how much practice, how hard and which layout. The generator assembles real Cambridge past-paper questions into one spacious worksheet they can print or write on in the reader. Students who would rather say it in words ask Sylvie, and the same engine builds the worksheet.

## Decision: one code engine, with Sylvie as a second way to ask

Two designs were weighed:

- **A. A code generator:** deterministic selection over a tagged question bank.
- **B. A Sylvie generator:** the model reads a bank of question identities and returns the list itself.

**Chosen: A as the only thing that selects and builds, with Sylvie in front of it as a natural-language way to fill in the request.**

| | Code engine (A) | Sylvie picks questions (B) | Chosen hybrid |
| --- | --- | --- | --- |
| Correct counts, marks, coverage | guaranteed and tested | best effort; can miscount, miss a concept or invent an id | guaranteed (engine) |
| Same request gives the same worksheet (needed for ink sync and Redo) | yes, seeded | no | yes |
| Cost and speed | free, under 100 ms | one model call per worksheet, seconds, counts against AI quota | free by default; one small call only when asking Sylvie |
| Works when AI is down or the quota is used up | yes | no | yes (builder) |
| Understands "hard vectors, 10 questions, like the 2024 one" | no | yes | yes (Sylvie writes the request) |
| Scales to a bank of 10,000+ questions | yes | no; the bank doesn't fit in a prompt | yes; Sylvie sees chapter and concept names, never the bank |

How the hybrid works:

1. Sylvie gets a tool, `build_worksheet`, whose input is exactly the builder's request: subject, papers, chapters, concepts, difficulty, number of questions, practice level, template.
2. She fills it in from what the student says and the student's mastery, and the engine validates it like any builder request.
3. She may also pass up to 10 `prefer` question ids from a short candidate list the engine gives her (for "like the 2024 one"). The engine treats them as hints, never as the answer.
4. Sylvie never sees the whole bank and can't add a question that isn't in it. The worksheet she returns opens in the same preview, where the student can change anything.

Every question has a complete **identity** (below), so both front doors, and any future feature (Sylf Native, a planner task "do worksheet X", daily quests), use the same bank and the same engine.

## Built for every subject, not one

Further Mathematics is the first subject, not the shape of the system. Nothing in the engine, builder, templates, APIs or Sylvie's tool names a subject, a paper number or a question style. A subject joins by adding data and, at most, one layout profile:

| Plug-in | What a new subject supplies | Where |
| --- | --- | --- |
| **Syllabus tree** | chapters, subtopics, concepts, paper lengths and marks | `lib/resources/syllabus/<code>.ts`, registered in `index.ts` |
| **Question style** | per paper: `structured` (numbered questions, parts, `[n]` marks), `multiple-choice` (40 one-mark items, four options, a key) or `practical` (tables, apparatus, long answers) | the paper entry in the tree |
| **Layout profile** | how its papers mark question starts, parts, marks, furniture and mark-scheme rows, as data (column positions, patterns, totals) | `lib/resources/segment/profiles.ts` |
| **Tagging prompt** | nothing new: the closed concept list comes from the tree | — |

The rules that keep it adaptable:

- **One identity for every question**, whatever its subject or style. A multiple-choice item is a question with one part, one mark and a one-letter mark scheme; a practical question is a structured question with `skills: practical`. The engine only reads identities.
- **The engine selects over concepts, marks and difficulty bands**, never subject-specific fields. Practice weighting, coverage, families and the slider work the same for Physics Paper 1 as for Further Pure.
- **Templates read the style.** Multiple-choice questions pack several to a page with an answer grid and a key at the end; structured questions keep their full working space.
- **Mixed-subject worksheets are possible** (a "Maths and Physics" revision sheet) because identities carry their subject; the builder starts with one subject but the engine does not assume it.
- **Every subject passes the same checks** before its questions reach students: marks add up, numbering is complete, every part has a mark scheme, and tags come from its own closed list.
- **Tests run over every registered subject**, so adding one either passes the shared suite or fails loudly.

## The question identity

Every question part in the bank carries:

| Field | Example |
| --- | --- |
| `id` | stable UUID |
| `source` | `9231/12 · May/June 2021 · Q4(b)(ii)` and its document ids |
| `subject`, `paper` | `9231`, `1` |
| `chapter` | `9231.1.4` "Matrices" |
| `subtopic` | `9231.1.4.2` "Inverses and determinants" |
| `concepts` | 1–4 concept ids, the first being primary |
| `difficulty` | **Easy / Medium / Hard / Challenging** (stored as a 1–4 band from a measured score, see Difficulty) |
| `marks` | 5 |
| `skills` | `show-that`, `proof`, `sketch`, `solve`, `calculate`, `interpret`, `hypothesis-test`, `explain` |
| `family` | groups near-identical questions across years (used to spread practice, never to forbid it) |
| `regions` | where the question and its mark scheme sit on their pages |
| `status` | `PROPOSED` / `CONFIRMED` |

## 1. Chapter and concept trees

Three levels per paper, written as checked data from the published syllabus:

- **Chapter**, e.g. 9231 P1 "Roots of polynomial equations". This is what the main interface shows.
- **Subtopic:** a syllabus heading. Shown under **Advanced**.
- **Concept:** one learning outcome a question can test. Shown under **Advanced** as the finest choice; it is also what coverage and mastery work on.

The trees live in `lib/resources/syllabus/<code>.ts`, are pure, and are shared with Native. They have stable ids (`9231.1.4.2.1`). 9231 comes first:

- **P1:** roots of polynomials, rational functions and graphs, summation of series, matrices, polar coordinates, vectors, proof by induction.
- **P2:** hyperbolic functions, matrices, differentiation, integration, complex numbers, differential equations.
- **P3:** projectiles, equilibrium of a rigid body, circular motion, Hooke's law, linear motion under a variable force, momentum.
- **P4:** continuous random variables, inferential statistics, χ² tests, non-parametric tests, probability generating functions.

## 2. Finding the questions (segmentation)

`scripts/resources/segment-papers.mjs` is deterministic, with no model involved:

1. Read text with positions using pdf.js.
2. Question starts are bold numbers in the left margin; part starts are `(a)` and `(i)` at their indents; mark brackets `[n]` sit at the right edge.
3. Each question's regions run from its start to the next, cut at page breaks, as `{ page, x, y, w, h }` in PDF units. Answer lines and working space stay with the question.
4. Headers, footers, barcodes, blank and "additional page" sheets are dropped.
5. Mark-scheme tables (Question | Answer | Marks | Guidance) are keyed by the question column, so each part gets its mark-scheme regions.
6. **Self-check:** a paper is accepted automatically only when part marks add up to the paper total (75 for P1/P2, 50 for P3/P4), the numbering is complete, and every part has a matching mark-scheme row. Anything else goes to review.

## 3. Tagging

- **How:** a script sends each question's text and a rendered image of its region to **DeepSeek Flash**, Sylf's own model, through the existing `lib/ai` provider, with a strict JSON schema and the closed concept list for that paper. Flash reads images, so diagrams count. It returns chapter, subtopic, concepts, skills, difficulty prior and confidence. Ingest only, outside student quotas; the whole 9231 bank costs well under a dollar at Flash rates.
- **Families** are clustered afterwards from concept sets and wording, so the engine knows which questions are variants of each other.
- **Review:**
  - Confident tags are confirmed automatically; the rest go to a review page, crop beside tags, one key to accept.
  - Uncertain tags are checked by small, cheap Claude Haiku subagents in batches, each looking at a question's crop and its proposed tags; only their disagreements reach a full review. Claude never tags the bank question by question.
  - Only `CONFIRMED` parts reach students.

## 4. Difficulty

Each part gets a score, then a band (Easy, Medium, Hard, Challenging) by quartile within its paper:

1. **Prior:** the model's estimate, marks, position in the paper (later questions run harder), and skill (proofs and "show that" run harder).
2. **Paper difficulty** from published grade boundaries: a sitting with a lower A boundary was harder, so its questions shift up.
3. **Measured facility** from students' self-marking, which outweighs the prior once there are enough attempts.

**Chapter difficulty** is the marks-weighted average of its questions, shown as three dots beside each chapter.

## 5. The builder

### Main screen (chapters only)

- **Paper** chips.
- **Chapters:** a grid of chapter chips with difficulty dots and a small mastery bar.
  - "All" and "Clear" quick actions.
  - **Random N chapters**: pick how many and let the generator choose them, weakest first once mastery exists.
- **Questions:** a stepper, 5–40, default 12.
- **Practice:** a slider from 0 to 10 (below).
- **Difficulty:** Mixed / Easy / Medium / Hard / Challenging.
- **Template:** three picture cards (below).
- **Advanced:** a disclosure. Opening it shows each chosen chapter's subtopics and their concepts as checkboxes, plus years, sittings and "include older syllabus".
- A live line, e.g. "42 questions available", then **Generate**.

### Practice slider, 0 to 10

The slider decides how the question budget **N** is spread over the concepts of the chosen chapters. Coverage always comes first: every concept of the selection gets one question before any concept gets a second, as long as N allows.

```
level 0       one question per concept, different families, the widest spread: a test of the whole chapter
level 5       about half the extra budget goes to repeats, on the most-examined concepts
level 10      every concept still appears once; the rest of the budget repeats the most-examined concepts,
              2–4 variants from the same family across different years, back to back
```

The computation is pure and tested:

1. **Coverage pass:**
   - **Enough room** (N ≥ concepts): one question per concept, preferring questions that cover several concepts at once (weighted set cover), so coverage takes fewer than one question per concept where it can.
   - **Too small** (N < concepts): the most-examined concepts get one each, and the preview says which concepts were left out.
2. **Practice pass:** the remaining budget is shared between concepts in proportion to `frequency^(level/5) × (1 − mastery)`.
   - Level 0 makes every concept equal and puts the spare budget into other concepts' second questions, from different families.
   - Higher levels favour frequently examined and weak concepts.
3. **Repeats:** a concept's repeats come from its family first (the same kind of question, different years), then from other families.
   - Level 10 allows up to 4 per family.
   - Lower levels cap at `1 + floor(level / 3)` per family.
4. **Never the identical question twice** in one worksheet. Repetition means practising the same thing again, not reprinting a page.

### Engine details

- **Pool:**
  - confirmed parts in the chosen chapters or concepts, years, sittings and difficulty;
  - whole questions by default, because parts build on each other;
  - a part is used alone only when tagged `standalone`, labelled "from Q4".
- **Fit:** within a concept's share, questions are ranked by difficulty match, then novelty (not attempted recently), then newer sittings.
- **Determinism:** the same request and seed give the same worksheet. **Shuffle** changes the seed; **Swap** on one question takes the next best that keeps the same concept.
- **Feasibility:** before generating, the builder says when the pool can't meet the request, e.g. "Only 7 Challenging questions in Vectors. Use Mixed?".
- **Reasons:** each chosen question carries why it's there (first for this concept, practice, weak spot), shown as a small icon in the preview.
- **Tests:**
  - unit tests for each step;
  - property tests over the real 9231 bank:
    - every concept is covered when N allows;
    - repeats grow with the slider;
    - no question appears twice;
    - the same seed gives the same output;
    - counts are exact.

## 6. Templates and layout

Three templates, all spacious:

| Template | Order |
| --- | --- |
| **Questions** | each question, one after another, with its working space |
| **Questions, then answers** | all questions first; mark schemes at the end of each chapter section, or at the end of the worksheet (a toggle) |
| **Question, answer, question…** | each question with its working space, then its mark scheme straight after, so a student can check at once |

- **Spacious by design:**
  - every question keeps the full answer space from the original paper;
  - questions printed without lines get a ruled working area sized to their marks (about 3 lines per mark, at least half a page for 6+ marks);
  - wide margins, a question never split across pages unless the original was, and mark schemes on their own page block so they can be folded or hidden.
- **PDF:**
  - built in a pdf-lib worker from clipped vector regions of the cached source papers, so text stays sharp;
  - each question carries a small label: source, chapter, difficulty;
  - a quiet cover strip shows title, questions, marks and time.
- **Reader and saving:** the worksheet opens in the Resources reader with ink kept against its id, and is saved under **My worksheets**.

## 7. Mastery and self-marking

- **Self-marking:** after a worksheet, each part has a mark stepper pre-set to full marks.
- **Model:** Elo-style per concept.
  - Expected score `p = 1/(1+e^(b−θ))`, then update `θ ← θ + K(s − p)`.
  - K shrinks with evidence, and uncertainty grows again with time.
- **Unknown is not weak**, as in `lib/planner/preparedness.ts`. The planner's per-topic confidence seeds it when given.
- **Uses:** mastery drives "Random N chapters", the practice weighting and the mastery bars.
- **Storage:** private `QuestionAttempt` and `ConceptMastery` tables, RLS on, owner-only.

## 8. Data model (new tables)

- `PaperQuestion`: document, number, regions, mark-scheme regions, marks, status, segmentation confidence.
- `QuestionPart`: question, label, regions, mark-scheme regions, marks, chapter, subtopic, concepts, skills, family, difficulty score and band, tag source and confidence, standalone.
- `PaperDifficulty`: document, grade boundaries, offset.
- `QuestionStats`: anonymous aggregate facility per part.
- `GeneratedWorksheet`: user, title, request, seed, ordered part ids, template, generator version.
- `QuestionAttempt` and `ConceptMastery`.
- **Access:** RLS on all of them, no `anon`/`authenticated` grants, and every API behind `requireResourcesAccess` plus ownership checks.

## 9. APIs

- `GET /api/resources/worksheets/options?subject=&paper=`: the chapter, subtopic and concept tree with counts, difficulty and the student's mastery.
- `POST /api/resources/worksheets`: runs the engine, saves, returns parts with reasons.
- `GET /api/resources/worksheets`, `GET /api/resources/worksheets/[id]`, `POST /api/resources/worksheets/[id]/marks`.
- **Sylvie:** the `buildWorksheet` tool (with `getWorksheetTopics`) calls the same server function, with the AI quota charged only for the conversation.
- **As built:** `PATCH` and `DELETE` on `/api/resources/worksheets/[id]` edit and remove a worksheet; the marks route comes with G7. See [README.md](README.md#worksheets).

## Build order

| Step | Delivers | Proof |
| --- | --- | --- |
| **G1. Trees** | 9231 P1–P4 chapter, subtopic and concept trees | unique and stable ids, tests |
| **G2. Segmentation** | Script and question bank tables | all 156 question papers pass the marks-sum check or are queued; crops checked visually |
| **G3. Tagging and difficulty** | DeepSeek Flash tagging, Haiku checks of uncertain tags, families, grade boundaries, review | confidence report, 50-part spot check |
| **G4. Engine** | Coverage and practice passes, pool, determinism | unit and property tests on the real bank |
| **G5. Builder and PDF** | Main screen, Advanced, three templates, preview with swap, My worksheets | browser check at desktop and phone; exact crops and spacing |
| **G6. Sylvie** | `build_worksheet` tool on the same engine | tool contract tests; quota accounting unchanged for builder use |
| **G7. Self-marking and mastery** | Mark steppers, mastery model, mastery bars | simulated-student and ownership tests |
| **G8. Other subjects** | Trees, segmentation and tagging per subject as papers are imported | same checks |

## Risks

- **Segmentation:** questions with diagrams or tables spanning pages need multi-region crops. The marks-sum check catches most failures; review catches the rest.
- **Tag accuracy:** closed concept lists, confidence and review keep errors visible. Worksheets store part ids, so fixing a tag never breaks a saved worksheet.
- **Small pools:** Further Maths has 13 sittings × 3 variants, and variants are often near-identical. Level 10 practice will draw heavily on those variants, which is the point; the preview shows when a concept has run out of fresh questions.
- **Rights:** as for the library: private, signed-in, approved accounts only.
