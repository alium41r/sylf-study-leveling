# Planner documentation

[**Current resumption handoff — 1 November 2026**](SESSION_HANDOFF_2026-11-01.md) transfers the complete upgrade status, user complaints/priorities, Research/streaming fixes and preservation constraints. The 2 November resumption update closes its missing full PostgreSQL gate with 649 passes; real-model workflow success remains a separate milestone.

**Latest continuation — 3 November** records the preview persistence correction, exact DeepSeek JSON-recovery diagnosis, overdue-task recovery and simpler frontend. Autonomous live verification continues under reconciled existing spending authority; Research has handed off to Strategy. Scripted passing checks remain distinct from a successful real-model journey.

[**Planning Studio — current contract**](STUDIO.md) and **implementation report, 13 November 2026**: the blueprint's planning kernel, model gateway, versioned plan store, projection into Quests and the Native Planning Studio, beside the existing planner behind `SYLF_PLANNING_STUDIO`. Verified on random instances, disposable PostgreSQL and the real Electron app with DeepSeek V4.1 Flash; the hosted migration, the flag and tablet verification wait for the owner.

**Drag and drop, and Month — 14 November 2026**: sessions drag smoothly by their whole body across days and times, and a drop always lands where the student puts it (only the clock bounds it); the plan reflows around it. A Month view shows every session by day, with drag between days.

**Syllabus matching — 14 November 2026**: every exam or course request is decided by DeepSeek over an indexed search of the checked catalog and the shared library (terms in a GIN-indexed column); its choice is checked against what it identified, so Further Mathematics never gets the Mathematics syllabus. Library keys keep every paper, and the whole request reaches planning rather than its first 60 characters.

**Planner quality review — 13 November 2026**: 19 varied plans (school boards in four countries, IB, JEE, USMLE, CFA, AWS, books, skills, assignments, tests tomorrow) generated with DeepSeek, scored automatically and by hand over nine rounds; mean manual score 4.8 → 8.7 of 10. Plans now use the time a student offers, hold "minutes a day" on every day (a full paper takes a day of its own), plan a test tomorrow tonight, pace assignments to their date, and double-check syllabi against the official unit list.

**Shared syllabus library and plan feedback — 13 November 2026**: named syllabi are researched with care and double-checked the first time anyone plans them, saved in a shared library (migration `20261113200000_syllabus_library`, not yet applied to the hosted database) and reused instantly after; every plan asks "Is this plan right?", and a "no" re-checks the syllabus and proposes an improved plan; the preset picker is a dropdown.

**Presets, research and long plans — 13 November 2026**: Auto, Exam, Whole course, Topic mastery, Skill, Assignment and Reading presets; a composer with optional prompts (hours a day becomes a per-plan cap); research when the model is unsure of a course; plans up to a year; the settings sheet fixed and the interface trimmed. Six real generations across education areas are assessed in the report.

**Syllabus-first exam planning — 13 November 2026**: exams in the Planning Studio are planned from their syllabus (Sylf's checked catalog, the student's list or one model call), compiled into a topic-by-topic study path with mixed reviews, timed papers and a light final day, and projected into quests that carry each session's aim and key points. Native gains the composer, stage rail and study guide. Verified by tests, disposable PostgreSQL and two real Electron runs; tablet checks and merging wait for the owner.

**Planner blueprint proposal — 13 November 2026** is a research-phase design for the next planner: DeepSeek V4.1 Flash edits a typed work model, a deterministic solver schedules it, verifiers gate every result, and repairs run without model calls. It uses the 7 November end-to-end run as its baseline and sets out a staged roadmap. Nothing in it is approved or implemented.

Reports are task history, including files named `FINAL` or `ARCHITECTURE`. Most were untracked when organized on 2 October 2026, so Git cannot establish their chronology. The sequences below follow explicit phase labels and reconciliation statements in their contents; file timestamps are supporting evidence only.

## Planner V2 target

[**AI-first Phase A foundation contract**](AI_FIRST_FOUNDATION.md) defines implemented artifact retention, correspondence, compiler-version boundaries, refinement/recovery metadata, resource admission and calendar semantics. Its Phase B plan orders the remaining headless pipeline work. The four-role runtime is not activated by Phase A.

**Phase B Step 1** stabilizes the retained PostgreSQL baseline, pins server-owned compiler admission, dispatches versions within the existing worker/compiler and adds owned historical strategy/translation/review readers. Role calls, aggregate continuation accounting, v2 publication/apply and the full AI workflow remain gated. Public admission/provider routing remains unchanged.

[**AI-first Planner implementation handoff**](AI_FIRST_PLANNER_HANDOFF.md) preserves the approved redesign and quality-first priority, complete four-role workflow, retained invariants and original Phase A → B → C roadmap. Its pre-implementation status is historical; the Phase A foundation above records subsequent work. Proposed thresholds and role configurations remain distinct from approval.

[Planner V2 target architecture](PLANNER_TARGET_ARCHITECTURE.md) is the decision-complete specification for the proposed redesign, incorporating the audit and pre-implementation review. Final architecture review records readiness and the first implementation phase. These documents describe the target, not implemented capabilities. The 2 October audit remains the primary evidence for the current system's failures and guarantees.

The 25 October AI-first intelligence architecture proposal preserves the detailed design and its pre-approval status. The subsequent user approval and precise implementation scope are recorded in the handoff above. Natural strategy authoring, faithful translation into the existing compiler, calendar-aware deterministic scheduling and substantive independent review/refinement are the approved direction. The subsequent step reports below identify which headless capabilities are implemented. The proposal identifies required changes to planning artifacts, checkpoints and resource policy while retaining execution guarantees.

**Phase B Step 2** implements explicit role resources through the existing meter, durable root accounting/continuation, exact response recovery and versioned SQL safeguards. That step retained the Research activation barrier; Step 3 below replaces it. No paid calls or production cutover are included.

**Phase B Step 3** implements durable Research & Understanding, consequential clarification/continuation, context/source verification and a retained pre-calendar dossier. V2 research prefers DeepSeek Search with existing backends retained as fallbacks; v1 selection and production admission remain unchanged. Step 4 handoff covers real calendar capacity. Later roles/publication remain gated; no paid qualification or SQL deployment occurred.

**Phase B Step 4** implements accepted study windows, cache-only Calendar capacity, immutable research/capacity lineage, live revalidation and versioned refresh, and joint interval witnesses in the existing allocator. Production admission and all v2 strategy/publication/apply gates remain unchanged. Step 5 handoff covers natural strategy and faithful translation.

**Phase B Step 5** implements complete natural Strategy Documents, faithful compact translation, exact provider/input correspondence, protected/replaceable work, real allocation and recovery after Calendar changes. It uses the existing compiler, meter and durable lifecycle. Candidates remain unreviewed; independent review/refinement and confirmation/publication remain gated. Step 6 handoff defines the next boundary.

**Phase B Steps 6–8 — complete headless journey** implements independent review/refinement, versioned reviewed publication and separate atomic confirmation under a trusted complete-journey policy pin. Offline technical qualification passes with every retained baseline case preserved. The report records measured gates, intermediate failures and the required Phase C live educational-quality qualification. Production admission/routing, deployment and Phase 3 UI remain unchanged.

**Phase C qualification preparation** records the refreshed technical baseline, non-generating DeepSeek reachability/account preflight, proposed rubric, 12-case bank and one dated two-subject pilot. The preparation/rehearsal is unpaid; live execution and the proposed spending ceiling await explicit approval. It establishes no live educational-quality or consistency claim.

**Corrected C01 qualification preparation** preserves the first stopped live experiment, corrects civil weekday correspondence and versioned Research attribution/local school-mock interpretation, and verifies the new packet with unpaid PostgreSQL rehearsals and regression gates. A new live experiment requires fresh spending approval; prior uncertain spending remains retained.

## Student workspace — original Phase 3

The Research efficiency and streaming correction documents the LUMS failure diagnosis, versioned LOW-effort Research/translation, exact validation feedback, and incremental provider display. It preserves the redesigned frontend and independent native-app work.

The user has **deferred formal Phase C educational qualification** and requested manual testing through Sylf. [Student workspace contract and activation](STUDENT_WORKSPACE.md) and the 29 October implementation report describe the explicitly gated interface connected to the existing AI-first journey. Incomplete drafts remain inspectable; executable confirmation still requires the existing approved, current candidate and atomic ApplyService. This is not a claim of successful real-model qualification. The stopped corrected C01 run remains preserved.

## Current implementation

Planner V2 Phase 0: Contracts and Evidence contains the execution-writer inventory, pure v2 contracts, audit regression fixtures, migration/runtime requirements and reproducible PostgreSQL gate. It does not activate V2 or begin Phase 1.

Planner V2 Phase 1: Durable Core records the implemented intent/attempt/revision persistence, worker recovery, canonical apply, coordinated writers and reviewed duration/lineage adoption. Its gate evidence distinguishes local integrity qualification from repository build blockers and hosted release requirements. Educational intelligence/compiler and the new student workspace remain later phases.

There is no single verified current prose specification. Start with [Planner contracts](../../lib/planner/contracts.ts), [Plan Brief](../../lib/planner/intake/brief.ts), [readiness](../../lib/planner/intake/readiness.ts), and [brief-to-input mapping](../../lib/planner/intake/to-input.ts). Follow [server services](../../lib/planner/server/), [research services](../../lib/planner/research/), [Copilot](../../lib/planner/copilot/), and [Planner routes](../../app/api/planner/).

Frontend entry points are [Classic Planner](../../app/components/AiPlannerPanel.tsx), [Planner workspace](../../app/components/planner/PlannerWorkspace.tsx), [Quick Plan](../../app/components/planner/quick-plan/QuickPlan.tsx), and the [System Planner tab](../../app/system/components/PlannerTab.tsx). See [Planner tests](../../__tests__/planner/) and the [PostgreSQL harness](../../scripts/test/test-planner-postgres.mjs) for executable contracts. This index does not promote older rollout gates, model choices, quotas, or UI descriptions to current truth.

Planner V2 Phase 2 progress records the ordered intelligence/compiler rebuild. Step 2 implements bounded authoritative model context and shared metered providers. Step 3 implements headless assistant authorization, bounded research/source verification, private documents and atomic adoption. Step 4 implements policy-aware LearningBlueprint generation, deterministic allocation and one bounded educational adaptation. Step 5 implements grounded independent quality, one repair/verification and supervised compiler orchestration into sealed candidates through RevisionService. The existing worker now has educational handlers under its durable-core deployment flag. Step 6 adds the existing generation branch, atomic admission, compiler-to-ApplyService and maximum-envelope technical qualification. Actual live qualification remains an acceptance blocker. The Phase 2 completion record states INCOMPLETE and records the exact Phase 3 handoff; no deployment flag or hosted system has changed.

## Development sequences

Step 6 interface revision — Changeset 1 records compact model-facing blueprint output, deterministic canonical assembly, offline complexity measurements and the Changeset 2 handoff. The canonical contracts/execution owners remain unchanged; this revision does not certify live educational qualification.

Step 6 controlled intelligence diagnostics preserves the five-category bank after Changesets 1–3. Revision 2 limits the initial run to eight reasoning and twelve fixed-review requests, DeepSeek V4.1 Flash only, with a USD 0.40 ceiling and an unpaid tested spending/sleep guard. The approved initial execution and independent evaluation made ten calls before the two review truncations triggered the arm stop. Reasoning has six confirmed passes, one evidence failure and one pending criterion judgment; reviewer accuracy is unassessable. No live qualification is claimed, and further work awaits user review.

The approved reviewer Low comparison made the same two fixed-review calls with only `reasoning_effort: "low"` changed, under a separate USD 0.02 ceiling. The defective plan received a correct, strictly validated blocker; the sound-plan review again exhausted 4,096 tokens with no verdict. The pair gate failed, so further diagnostics await user review. Production routing, original evidence, prompts and strict validation remain frozen; the prepared protocol remains an immutable pre-run record.

The free study-plan experiment preserves preparation for two fresh student scenarios with natural-prose versus current compact-interface generation, matched High reasoning and 32,768-token diagnostic allowances, at most four Flash calls and a USD 0.20 ceiling. The approved execution report records a first-request transport exception and mandatory whole-run stop: no provider response, three calls skipped, and USD 0.0421074 retained as an unsettled allowance rather than a measured charge. Independent AI assessment finds educational quality and the interface comparison unassessable. Further execution requires a new decision; production budgets and live qualification remain unchanged.

| Sequence | Reports in reading order | Relationship |
| --- | --- | --- |
| Modes foundation | 0 architecture, 1, 2, 2.5 intelligence A1, 3 roadmap, 4 mastery, 5 replanning, 6 quality | Distinct implementation phases; Phase 0 is an architecture snapshot, not a current contract. |
| Experience upgrade | 0 architecture, 1 Quick Plan, Classic/Modes coexistence, 2 import/research, 2.1 DeepSeek/search, 3 comparison/preparedness, 3.1 provenance, 4 Copilot, 4.1 live verification, 5 quality | Coexistence explicitly replaces Phase 1's gating/navigation claims; 2.1 changes the earlier research provider; 3.1 and 4.1 close specific gaps. Phase 5 preserves unique findings and its device-QA limitation. |
| Adaptive research upgrade | 2 engine, 2.1 build closure, 3 final | These reports describe extension and later closure of an existing Phase 1 baseline. No separate upgrade Phase 1 report was found; no chronology is invented for it. |
| Frontend/setup work | Plan Designer, 30 September frontend restructure | Designer capability and later layout/setup implementation are separate reports, not duplicate finals. |

None of these sequences was merged or deleted. Later closure reports qualify earlier claims, while each phase retains its original reasoning and results.

## Versioned requirements and archived design input

- [Modes PRD v1.0](specifications/Sylf_AI_Planner_Modes_PRD_260924_003225.pdf): draft product/design requirements dated 24 September 2026.
- [Intelligence Addendum v1.0](specifications/Sylf_AI_Planner_Intelligence_Addendum_v1.0.pdf): additive draft requirements dated 25 September 2026.
- [Experience & Research Addendum v1.0](specifications/Sylf_AI_Planner_Experience_Research_Addendum_v1.0.md): requirements/implementation input dated 26 September 2026, additive to the earlier foundation.
- Archived frontend UX guide/redesign specification: pre-implementation diagnosis and proposed design. The Designer report read this input; the 30 September report documents a subsequent setup/layout restructure. Keep the proposals for rationale, and check implementation before applying them.

These versioned inputs are neither disposable output nor verified descriptions of every current feature.

## Evidence and functional locations

| Evidence | Associated work and location rule |
| --- | --- |
| Browser QA, results, app sanity | Experience/adaptive research and later sanity work share this refreshable output. Writers remain in [Planner browser verification](../../scripts/verify/verify-planner-browser.mjs) and [app sanity verification](../../scripts/verify/verify-app-sanity.mjs). Onboarding and appearance captures are also present. |
| [Phase 5 corpus JSON](corpus/planner-phase5-corpus-results.json) | Generated by [interpretation corpus tests](../../__tests__/planner/interpretation-corpus.test.ts). The writer owns `documentation/planner/corpus/`. |
| Planner/research corpus and measurements | `plan-designer-corpus.json`, `research-planner-corpus.json`, `research-thinking-cost.json`, and `research-fetch-concurrency.json` are produced by existing tests there. Preserved and indexed rather than migrated. |
| Mastery smoke, rebalance smoke | Existing opt-in test output paths in ignored `scratch/`; retained for reproduction. |
| PRD extraction, addendum extraction | Existing PDF text extracts retained in place. The original PDFs above are the versioned design documents. |

New task reports belong in `documentation/planner/reports/<task-or-phase>/`, with that run's evidence beside them. Do not assume refreshable shared output proves the exact state of an older report.

Step 6 interface revision — Changeset 2 records literal evidence grounding, bounded rejected-response recovery, durable accountable review correction/withdrawal, a simpler independent rubric and the explicit conversation handoff. Its labelled offline diagnostics do not certify model educational accuracy; Changeset 3 and live qualification remained pending at that checkpoint.

Step 6 interface revision — Changeset 3 records targeted educational corrections, deterministic complete-proposal assembly, preserved split lineage/protected execution and versioned checkpoint recovery. The three interface changesets are implemented; controlled model diagnostics and live Phase 2 qualification remain outstanding.
