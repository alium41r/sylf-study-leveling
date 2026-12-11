# Worksheet generator: plan

Status: **proposal, awaiting approval** (11 December 2026). Nothing here is built yet. Once approved, this becomes the build order; the current contract stays in [README.md](README.md).

## What it does

A student picks what they want to practise. The generator assembles real Cambridge past-paper questions into one printable, writable worksheet, with its mark scheme. Each worksheet has a purpose:

| Mode | Icon | Promise |
| --- | --- | --- |
| **Practice** | `Target` | Questions on the topics and subtopics I choose, at the difficulty I choose. |
| **Weak spots** | `Crosshair` | Questions on what I keep losing marks on, plus a few checks on what Sylf doesn't know about me yet. |
| **Cover** | `Layers` | Every concept in a chapter tested at least once, with no two questions testing the same thing the same way. |
| **Drill** | `Repeat` | High-volume practice on the question types that come up most often, so no routine mark is lost in the exam. |
| **Mock** | `Timer` | A paper-shaped worksheet: the real paper's length, mark spread and difficulty curve, from mixed sittings. |

All five are the same engine with different weights (see Selection). The interface stays one builder screen.

## What it depends on, and what doesn't exist yet

Today the library is whole PDFs. The generator needs a **question bank**: every question located on its page, tagged with what it tests, and paired with its mark scheme. That bank is most of the work, so it comes first.

```
PDF (qp, ms) ──► segment ──► questions + parts, page regions, marks
                               │
syllabus concept tree ─────────┼──► tag (topic, subtopic, concepts, skills, difficulty, archetype)
grade thresholds ──────────────┘        │
                                        ▼
                                  review queue ──► CONFIRMED bank ──► generator ──► worksheet PDF
                                                                          ▲              │
                                              mastery per concept ◄───────┴── self-marking
```

## 1. Syllabus concept trees

Three levels per paper, written as checked data from the published syllabus, the same way `lib/planner/catalog/syllabi.ts` is:

- **Topic**, e.g. 9231 P1 "Roots of polynomial equations".
- **Subtopic**: a syllabus heading.
- **Concept**: one learning outcome a question can test, e.g. "Form an equation whose roots are a transformation of the original roots".

Concepts are what coverage, weakness and anti-repetition work on. Topics are too coarse for that ("Integration" hides about 12 different skills).

- **Where:** `lib/resources/syllabus/<code>.ts`, pure and shared with Native. Stable ids (`9231.1.1.3`) so tags and student history survive a syllabus edit.
- **9231 first**, since its papers are the only ones imported:
  - P1: roots of polynomials, rational functions and graphs, summation of series, matrices, polar coordinates, vectors, proof by induction.
  - P2: hyperbolic functions, matrices (eigenvalues), differentiation, integration, complex numbers, differential equations.
  - P3: projectiles, equilibrium of a rigid body, circular motion, Hooke's law, variable-force linear motion, momentum.
  - P4: continuous random variables, inferential statistics, χ² tests, non-parametric tests, probability generating functions.
- **Then the other five subjects**, each as its papers are imported. The planner catalog's 9709 and 9702 units seed their topic level.
- **Topic weight and difficulty:** each topic keeps the planner's `weight` and `difficulty` (1–3). Measured values (below) replace them once there is data.

## 2. Segmentation: finding the questions

A script, `scripts/resources/segment-papers.mjs`, run by Claude at ingest. It is deterministic, with no model involved.

1. **Read text with positions** from each question paper using pdf.js (already pinned at 6.4.299).
2. **Find question starts:** bold numbers in the left margin column (`1`, `2`, …). Part starts are `(a)`, `(b)`, `(i)`, `(ii)` at their indents.
3. **Find mark brackets** `[n]` at the right edge. Each closes a part and gives its marks.
4. **Regions:** from a question's start to the next one's, cut at page breaks. Each piece is `{ page, x, y, width, height }` in PDF units, so a crop is exact at any zoom. Answer lines and the space below a part belong to it, because students need the space to write.
5. **Drop the furniture:** headers, footers, barcodes, "This document has N pages", blank pages and "Additional page" sheets.
6. **Mark scheme:** CAIE schemes since 2020 are tables (Question | Answer | Marks | Guidance). Rows are keyed by the question column (`3(b)(ii)`), so each part gets its own mark-scheme regions.
7. **Self-checks.** A paper is accepted automatically only if all of these hold, otherwise it goes to review:
   - the parts' marks add up to the paper total (75 for P1/P2, 50 for P3/P4);
   - every question number is present, in order;
   - every part in the question paper has a mark-scheme row, and the marks agree.

The unit of selection is the **whole question**, because its parts build on each other. A part is marked `standalone` only when it reads on its own. Drill and Weak spots may then use it alone, labelled "from Q4".

## 3. Tagging: what each question tests

Each part gets:

| Tag | Values | Used by |
| --- | --- | --- |
| `topic`, `subtopic` | from the tree | filters |
| `concepts` | 1–4 concept ids, the first being primary | Cover, Weak spots, anti-repetition |
| `skills` | `show-that`, `proof`, `sketch`, `solve`, `calculate`, `interpret`, `hypothesis-test`, `explain` | variety, Drill |
| `archetype` | a short canonical label, e.g. "sum of squares of roots via substitution" | anti-repetition, Drill frequency |
| `difficulty` | 1–5, see Difficulty | every mode |
| `marks` | from the bracket | size, Mock |
| `crossTopic` | other topics a question leans on | warnings, Mock |

- **How:**
  - A tagging script sends each question's extracted text and a rendered image of its region (for diagrams) to a vision model through the existing `lib/ai` provider layer, with a strict JSON schema.
  - The model must choose from the closed concept list for that paper and give a confidence.
  - It runs once per question at ingest, outside student quotas. That's about 1,100 questions and 3,000 parts for the 156 Further Maths papers.
- **Review:** everything is written as `PROPOSED`. A small admin page lists low-confidence tags and segmentation failures first, with the crop beside the tags; accepting is one key. Claude does a review pass after each import. Only `CONFIRMED` questions, or those above a confidence threshold you set, reach students.
- **Archetypes** are clustered after tagging. Questions whose archetype labels and concept sets nearly match (the same structure across years) share an `archetypeId`. This is what stops "the same question five times".

## 4. Difficulty, measured rather than guessed

Each part's difficulty blends signals. The blend shifts as real data arrives:

1. **Prior:** the model's 1–5 estimate, its marks, its position in the paper (later questions run harder), and its skill (proofs and "show that" run harder).
2. **Paper difficulty from grade thresholds.** Every sitting publishes the A and E boundaries. A paper whose A boundary is 52/75 was harder than one at 61/75, so every question in it shifts accordingly. The fetch script already supports `--with-reports`; the grade thresholds get imported.
3. **Measured facility.** Once students self-mark, each part's average share of marks earned is its facility. With enough attempts it outweighs the prior.

**Chapter difficulty**, shown as three dots on each topic, is the marks-weighted average difficulty of that topic's questions. It's general, not personal; personal difficulty is mastery (below).

## 5. Mastery: what "weak" means

Per student and concept, a light Elo-style model (one rating each for student ability and question difficulty):

- The student has an ability **θ** per concept; each part has a difficulty **b** on the same scale.
- After a self-marked part:
  - expected score: `p = 1 / (1 + e^(b − θ))`;
  - observed score: `s = marks earned / marks available`;
  - update: `θ ← θ + K·(s − p)`.
  - **K** shrinks as evidence grows, so early results move fast and later ones steady.
  - A part spreads its update over its concepts, weighted to the primary one.
- **Decay:** an estimate's uncertainty grows again with time since it was last practised, which surfaces spaced review naturally.
- **Unknown is not weak**, the planner's rule (`lib/planner/preparedness.ts`):
  - a concept with too little evidence is *unknown*;
  - Weak spots never treats it as weak, but adds one or two short check questions so it becomes known.
- **Seeds:**
  - the planner's per-topic confidence, when the student gave one;
  - an optional quick rating in the builder (three faces per topic, skippable).
- **Storage:**
  - `QuestionAttempt`: user, part, marks, max, time, source worksheet;
  - `ConceptMastery`: a cache of θ, evidence count and last seen, recomputable from attempts.
  - Both private, with RLS and owner-only access, like the other Resources tables.

## 6. Selection: the engine

Pure TypeScript in `lib/resources/worksheets/`. It is deterministic for a given (request, seed), so a worksheet is stored as its question list and rebuilt the same everywhere. "Shuffle" changes only the seed.

### Pool
Confirmed questions matching subject, papers, topics or subtopics, year range and sittings.

- Questions the student did in the last N days are excluded, unless their concept is due for review.
- Older-syllabus questions (before 2020 for 9231) are excluded unless the student asks for them.

### Score
Each candidate question gets a score; each mode sets the weights:

```
score(q) = w_rel  · relevance(q)        overlap of q's concepts with the selected ones
         + w_gain · modeGain(q, chosen) marginal value given what's already chosen (below)
         + w_fit  · difficultyFit(q)    peaks where the expected score p ≈ 0.6–0.75 (stretch, not crush)
         + w_new  · novelty(q)          never attempted > attempted long ago > recently
         + w_freq · examFrequency(q)    how often its archetype appears across sittings
         − w_rep  · repetition(q, chosen) same archetype, same concept and skill, same sitting
```

### Modes as weights and gains

| Mode | modeGain | Notes |
| --- | --- | --- |
| Practice | none | relevance and the chosen difficulty band dominate |
| Weak spots | Σ over concepts of `(1 − mastery) × confidence in that estimate` | plus 1–2 probe questions on unknown concepts; ends on an easier confidence question |
| Cover | number of **not-yet-covered** concepts q covers | weighted set cover with greedy marginal gain, which is near-optimal for this kind of problem. Second pass: a concept already covered by one skill gains a little from a question testing it another way (a proof after a calculation). Stops when every concept is covered or the budget runs out, then reports any gaps. |
| Drill | examFrequency × (1 − mastery) | repetition penalty relaxed **within** an archetype (2–3 variants from different years), never across all of them; routine high-frequency types first |
| Mock | fit to the paper's mark distribution | builds a mark profile matching the real paper (question count, marks per question, rising difficulty), filled from different sittings; the clock is the paper's time |

### Constraints
- **Size:** total marks within ±10% of the target. Time uses the paper's own rate (9231 P1/P2: 120 min for 75 marks; P3/P4: 90 min for 50).
- **Caps:** at most 2 questions per archetype (Drill: 3), and at most 40% of marks from one topic unless only one is selected.
- **Feasibility:** if the pool can't meet the request (too narrow, too hard, too small), the builder says so before generating. For example: "Only 14 marks match. Widen the years?"

### Algorithm
1. Greedy: repeatedly add the highest-scoring question, recomputing marginal gains each round.
2. Then a few rounds of swaps, replacing one question with an outside one when that raises the total and keeps the constraints.
3. Order: Cover and Practice by syllabus order then difficulty; Weak spots and Drill easy to hard; Mock as the real paper.

Every chosen question keeps a **reason** shown as a small icon on the preview (concept covered, weak spot, often examined, review due), so a student can see why it's there.

### Tests
- Unit tests for each scorer and constraint.
- **Property tests over the real 9231 bank:**
  - Cover reaches 100% of a chapter's concepts whenever the pool allows;
  - no worksheet breaks the archetype cap;
  - the same seed gives identical output;
  - Weak spots never calls an unknown concept weak;
  - marks stay within ±10%.
- A simulated student with known abilities, checking that Weak spots finds their weak concepts within a few worksheets.

## 7. The worksheet itself

- **PDF:** built in a pdf-lib worker, patterned on `lib/notes/pdf-export.worker.ts`.
  - Each question region is drawn as clipped vector content from the cached source paper, so text stays sharp and no images are made.
  - Regions are packed onto A4 pages, never splitting a question across pages unless it was split in the original.
  - Each question carries a small source label (`9231/12 · M/J 21 · Q4`).
  - A cover strip gives title, marks and time.
- **Mark scheme:** off, appended at the end, or a separate document, built the same way from the mark-scheme regions.
- **Reader:** opens like any library document, with ink kept against the worksheet's id, and the mark scheme side by side.
- **Self-marking:** after a worksheet, each part gets a mark stepper, pre-set to full marks, so marking is a few taps. Saving updates mastery. It is optional, but Weak spots only gets smarter with it.
- **Saved:** a **My worksheets** list (title, mode icon, marks, score once marked) and **Redo with new questions**.

## 8. Interface

Minimal text, lucide icons, Aloft tokens, squircles, the same visual language as the rest of Resources.

```
Worksheet generator ─ Further Mathematics          [My worksheets]

  ( Target )  ( Crosshair )  ( Layers )  ( Repeat )  ( Timer )      ← 5 squircle mode tiles, one word each
   Practice    Weak spots     Cover       Drill       Mock

  Paper   [1] [2] [3] [4]                                         ← chips

  Topics  ▸ ☑ Roots of polynomials        ●●○   ▮▮▮▯ mastery      ← tree, dots = chapter difficulty
          ▾ ☐ Matrices                    ●●●   ?    (unknown)
              ☑ Inverse and determinant
              ☐ Transformations
          …

  Level   [ Mixed | Easier | Exam | Harder ]                       ← segmented
  Size    [ 20 | 40 | 60 | 90 min ]
  Years   2020 ━━━━━━━━●━━ 2026
  Answers [ Off | At end | Separate ]

                          38 questions · 290 marks available   [ Generate ]
```

- **Mode-specific:** Weak spots and Mock hide the topic tree; Weak spots picks topics itself, and Mock uses the whole paper. Cover allows one topic at a time.
- **Preview:** cards with the question's own crop as a thumbnail, its marks, reason icon and source, plus **Swap** (next best fit) and **Remove**. Then **Shuffle** and **Open**.
- **Phone:** the same flow stacked, with the topic tree in a sheet.
- **States:** a subject with no tagged bank shows the tiles disabled with "Coming soon", as the past-paper cards do now.

## 9. Data model (new tables, one migration)

- `ResourceConcept` (optional; the tree can stay as code with ids only in the database).
- `PaperQuestion`:
  - document, number, regions, mark-scheme document and regions;
  - total marks, status (`PROPOSED`/`CONFIRMED`), segmentation confidence.
- `QuestionPart`:
  - question, label (`b(ii)`), regions, marks, mark-scheme regions;
  - tags: concepts, skills, archetypeId, difficulty prior, crossTopic;
  - tag source, confidence, `standalone`.
- `PaperDifficulty`: document, grade boundaries, derived offset.
- `QuestionStats`: part, attempts, average facility. An anonymous aggregate, never per user.
- `GeneratedWorksheet`: user, title, mode, request JSON, seed, ordered part ids, generator version, mark-scheme option.
- `QuestionAttempt` and `ConceptMastery`, as in Mastery.
- **Access:** RLS on every table, no `anon`/`authenticated` grants, and every API behind `requireResourcesAccess` plus ownership checks.

## 10. APIs

- `GET /api/resources/worksheets/options?subject=&paper=`: the concept tree with counts, chapter difficulty, the student's mastery and pool size. Drives the live counter.
- `POST /api/resources/worksheets` with `{ mode, subject, papers, concepts, level, minutes, years, answers, seed? }`: runs the engine, saves, and returns the worksheet with reasons. Rate limited.
- `GET /api/resources/worksheets` and `GET /api/resources/worksheets/[id]`: mine only.
- `POST /api/resources/worksheets/[id]/marks`: self-marking, which updates mastery in one transaction.
- **Source files:** the composer fetches source PDFs through the existing signed file route, so the daily open cap applies, and a worksheet's source papers count once.

## Build order (each step shippable)

| Step | Delivers | Proof |
| --- | --- | --- |
| **G1. Concept trees** | 9231 P1–P4 trees, tests that ids are unique and stable | catalog tests |
| **G2. Segmentation** | Script, `PaperQuestion`/`QuestionPart`, mark-scheme pairing, admin review page | All 156 Further Maths question papers pass the marks-sum check or are queued; spot crops checked visually |
| **G3. Tagging and difficulty** | Tagging script, archetype clustering, grade-threshold import, review queue | Confidence report; sample review of 50 random parts |
| **G4. Engine** | `lib/resources/worksheets/` with five modes, constraints and determinism | Unit and property tests over the real bank |
| **G5. Builder and PDF** | Builder UI, preview with swap, composer worker, reader hand-off, My worksheets | Browser check at desktop and phone, light and dark; exact crops |
| **G6. Self-marking and mastery** | Mark steppers, attempts, mastery model, Weak spots fully live, review-due logic | Simulated-student test; ownership tests |
| **G7. Other subjects** | Trees, segmentation and tagging per subject as their papers are imported | Same checks per subject |

## Decisions for you before the build

1. **Which model tags questions.** My recommendation is Gemini through the existing `lib/ai` provider, because it reads diagrams cheaply and is already configured; I review the low-confidence results. The alternative is me tagging in-session, which is slower and much more costly for about 3,000 parts.
2. **Who confirms tags.** My recommendation is that I confirm high-confidence tags automatically and queue the rest. The stricter alternative is that you approve every question in the review page.
3. **Self-marking.** My recommendation is optional, with full marks pre-set. Without it, Weak spots relies only on planner confidence and quick ratings.
4. **Grade thresholds and examiner reports.** I recommend fetching them for 9231 (`fetch-papers.mjs --with-reports`). They improve difficulty and later "common mistakes" hints.

## Risks

- **Segmentation:** questions with diagrams or tables spanning pages need multi-region crops. The marks-sum check catches most failures, and review catches the rest.
- **Tag accuracy:** a closed concept list plus confidence plus review keeps errors visible. Tags can be fixed after release without rebuilding worksheets, because worksheets store part ids.
- **Small pools:** Further Maths has about 13 sittings × 3 variants. Variants within a sitting are often near-identical, so archetype clustering matters more than the raw count.
- **Rights:** as for the library: private, signed-in, approved accounts only.
