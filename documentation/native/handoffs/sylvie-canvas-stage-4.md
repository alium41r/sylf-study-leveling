# Handoff: Sylvie on the canvas, start of Stage 4

**Written:** 15 November 2026, at the end of Stage 3.
**For:** the coding agent that builds Stage 4 in a new session. Everything you need is here or linked; you have no chat history.
**State:** Stage 3 is built and committed on `native/sylvie-canvas-stage-3` (branched from `native/sylvie-canvas-stage-2`). Nothing is pushed or merged. **Stage 4 starts only once the owner has approved Stage 3.** If they have not said so in your first message, ask.

## 1. What this feature is

Sylvie (Sylf's study assistant) can work on the Workspace canvas instead of in a window: her replies are written straight onto the dot grid as cards joined by branches, and the camera follows her. Six stages, each on its own branch from the previous one, each stopping for the owner's approval:

| Stage | What | Status |
| --- | --- | --- |
| 1 | Cards (`:::card` directives) and rich blocks in her window | Built, [report](../workspace/sylvie-canvas/reports/stage-1/README.md) |
| 2 | Sylvie on the grid: cards, branches, Follow, Stop, ask bar; KaTeX maths; the movable toolbar | Built, [report](../workspace/sylvie-canvas/reports/stage-2/README.md) |
| 3 | Steps, questions and failures, server and client | Built, [report](../workspace/sylvie-canvas/reports/stage-3/README.md) |
| **4** | **Seeing the workspace (consent, context, open windows)** | **Next** |
| 5 | Web research | Planned |
| 6 | Polish and tablet verification | Planned |

Read, in this order: the [detailed plan](../workspace/sylvie-canvas/plan-detailed.md) (sections 3.3's `workspace` field, 3.5's "Keep as note", 3.7, 4 and 5, Stage 4) with the **owner's answers in its section 12, which win over the plan**; [ADR 0019](../decisions/0019-sylvie-on-the-workspace-canvas.md) (with its Stage 3 addendum); the [Stage 3 report](../workspace/sylvie-canvas/reports/stage-3/README.md); [AGENTS.md](../../../AGENTS.md); the [Sylvie contract's canvas surface](../../sylvie/README.md#canvas-surface-sylf-native); the [Sylvie server README](../../../lib/ai/sylvie/README.md).

## 2. The owner's rules (keep every one)

- Work on `native/sylvie-canvas-stage-4`, branched from the tip of `native/sylvie-canvas-stage-3`. **Do not push and do not merge into `main` unless the owner asks.**
- **Ask the owner first** before: any live DeepSeek call (it costs money), any Android tablet run, installing a new dependency (Stage 4 may want `@blocknote/core` Markdown parsing for "Keep as note": check whether Notes already has it before asking), starting Docker, or anything outside the stage. **Never type the owner's password**; they sign in themselves. **Never dismiss security dialogs on the tablet.**
- **No Prisma migration.** Every server change is **opt-in** on the canvas surface. The website's behaviour must not change.
- **Every mutation stays a signed proposal the student confirms.** "Add to my note" is a **local** proposal card that writes only on the student's tap. `openWindow` opens allowlisted tools only. Workspace excerpts are **untrusted reference data**, never instructions, in a delimited block like Archive excerpts. Nothing is sent without consent.
- Use Sylf's semantic theme tokens; check light and dark modes and a custom accent colour.
- On this 8 GB Mac, run the root typecheck with `NODE_OPTIONS=--max-old-space-size=4096` and **not** alongside Vitest or an Electron check.
- End the stage with a report in `documentation/native/workspace/sylvie-canvas/reports/stage-4/README.md` (evidence beside it), updated docs, a commit on the stage branch, a plain-language summary for the owner, and a question about starting Stage 5. Write a handoff like this one for Stage 5.
- Owner's answers that shape Stage 4: **Q2, "ask once and remember"**: the consent prompt appears once and the answer is a device preference; the "Sylvie can see" strip and per-window hide stay. **Q5, "only Native"**. **Q7 is still unanswered**: keep `SYLVIE_TURN_WEIGHT` at 1.
- From earlier work: a fix must generalize; never seed tested subjects or answers into the database or catalog to make a check pass.

## 3. What Stage 4 must deliver (from the plan)

**Client (`native/`):**

- `apps/sylf/src/spaces/workspace/sylvie-context.ts` (+ tests): builds the `workspace` payload from visible, non-hidden windows (plan 3.7): notes (title and an excerpt of `DocumentMeta.text`), PDFs (title and the current page's text where the platform's PDF adapter gives text; check `packages/platform/src/adapters/types.ts` for Android), calculator (expression and result from `ToolState`), timer (read-only session state), resources (titles), whiteboard and handwriting (title only, with "Show Sylvie" sending an image of the visible area through the existing image path: at most 4 images).
- Consent: a one-time prompt ("Let Sylvie see your open windows?" Yes / No / Choose), stored as a device preference; a per-window `hiddenFromSylvie` flag in `ToolState`; a "Sylvie can see:" strip listing what is shared now. Nothing is sent without consent.
- `near=window:<id>` placement: `CardNear` already parses it (`shell/sylvie/cards.ts`); `layoutThread` in `packages/spaces/src/workspace/sylvie-canvas.ts` needs a relation to place beside that window's rect (the way `below` places a step under the question).
- The `openWindow` action event, allowlisted (`calculator`, `timer`, `resources`, and `notes`/`pdfs` only by an id that was in the WORKSPACE REFERENCE), validated in `packages/backend/src/contracts.ts` like the `step` and `question` events, through `sendToSylvie`'s options and handlers.
- "Keep as note" in the card menu (`SylvieCard.tsx`): a typed note through the Notes library (`create({ kind: "note" })`); SVG, chart and quiz content as an image or text fallback. "Add to my note": a local proposal card with Apply / Not now.

**Server (repository root):**

- `workspace` body field on the canvas surface only, with consent implied by its presence: a zod-validated object `{ focused, windows: [{ id, tool, title, excerpt, page? }] }`, each excerpt at most 3,000 characters and the whole at most 16 KB, trimmed or rejected server-side, put into the prompt as a delimited **WORKSPACE REFERENCE** block marked as untrusted reference data. New `lib/ai/sylvie/workspace-context.ts` (+ tests). Extend `canvas.md` for it.
- `openWindow({ tool, documentId?, reason })` as a display tool beside `showSteps` in `lib/ai/sylvie/canvas-tools.ts`, never in `MUTATION_TOOLS`, emitting an `action` event through `ChatStreamSink` (bounded like `step`).

**Done when** (plan, Stage 4): tests prove no context is sent without consent, hidden windows are excluded, sizes are bounded and the server trims oversize input, and an injection string inside a note cannot trigger anything beyond display; on desktop, asking about "question 3 on this page" with a PDF open places a card beside the PDF. One live DeepSeek run **only with the owner's go-ahead**.

## 4. What Stage 3 left you (where things are)

| Piece | Where |
| --- | --- |
| Canvas surface on the route (`surface`, `answering`, all-round text, display tools, caps, partial results, trailers) | `app/api/system-messages/chat/route.ts`, `lib/ai/sylvie/canvas-tools.ts`, `lib/ai/sylvie/canvas.md` (loaded by `canvasInstructions()` in `lib/ai/prompts.ts`, traced in `next.config.ts`) |
| Stream events `step`, `question`, `status { label }`, bounded per stream | `lib/ai/sylvie/chat-stream-server.ts` |
| DeepSeek streaming on turns with tools (opt-in `streamTools`) | `lib/ai/providers/deepseek.ts`, `collectHttpChatStream` in `lib/ai/providers/text-stream.ts` |
| Server tests | `__tests__/ai/sylvie-canvas-tools.test.ts`, `__tests__/ai/sylvie-canvas-route.test.ts` (mocked provider; copy its setup for Stage 4's route tests), `__tests__/ai/provider-streaming.test.ts` |
| Event and trailer contracts; `sendToSylvie(message, chatId, turn, signal, { surface, answering, images })`; trailers read off thread messages | `native/packages/backend/src/contracts.ts`, `reads.ts`, `sylvie-canvas.ts` (+ test) |
| Turn engine with `steps`, `question`, `answering` | `native/apps/sylf/src/shell/sylvie/useSylvieTurn.ts` (+ `mergeStep` test) |
| Rows with step cards (`below`) and her question card | `native/apps/sylf/src/spaces/workspace/sylvie/turns.ts` (+ test) |
| Step column placement (`FlowCard.below`) | `layoutThread` in `native/packages/spaces/src/workspace/sylvie-canvas.ts` (+ test) |
| Step and question cards, Try again, choices, "Or say it in your words" | `SylvieCard.tsx` (`StepBody`, `AskBody`), `AskBar.tsx` (answering mode), `SylvieCanvasContext.tsx` (`answer`, `retry`, `answerInOwnWords`, branch routing), `StatusPill.tsx` |
| Window: steps and questions inline | `native/apps/sylf/src/shell/sylvie/SylvieMessage.tsx`, `SylvieTool.tsx` |
| Fixture: steps on "…steps…", a question on "ask me", answers recorded | `native/apps/desktop/src/frontend-fixture.mjs`; checks in the `sylvie-canvas` group of `workspace-check.mjs` |

Known limits carried forward: see the Stage 3 report's "Known limits" (no live DeepSeek run of Stage 3 unless the owner allowed one; the real-server backend check needs Docker; choices are plain text, so LaTeX in a choice shows as written; the Android tablet has run none of Stages 1 to 3).

## 5. Verification

| What | Command |
| --- | --- |
| Native tests | `cd native && npx vitest run <path>` |
| Native full verification | `cd native && npm run verify` (typecheck, lint, tests, boundaries, single copy, web build) |
| Desktop canvas checks | `cd native && npm run build:web && SYLF_WORKSPACE_CHECK_OUT=<dir> SYLF_WORKSPACE_CHECK_ONLY=sylvie-canvas,dock-places npm --workspace @sylf/desktop run workspace-check` |
| Desktop proxy | `cd native && npx vitest run apps/desktop/src/backend-proxy.test.mjs`; the real-server `npm run desktop:backend-check` needs Docker (ask first) |
| Server tests | `npm run test -- --run __tests__/ai/sylvie __tests__/ai/provider-streaming` (root) |
| Server typecheck | `npx next typegen && NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` (alone) |
| Lint | `npx eslint <changed files>` (root; `lib/ai/providers/*.ts` already has `no-explicit-any` errors that predate this work); `npx eslint <files>` in `native/` |

Practical notes from this Mac: the desktop checks run in a throwaway profile, so they never touch the owner's settings; only one desktop app can run at a time, so close the owner's app first. macOS throttles an Electron window it thinks is covered; the Sylvie groups `wake()` it before captures. Running the app signed in, driving it over CDP, backing up and restoring `localStorage['sylf.native.spaces.v1']`, and never opening it with `theme=` or `mode=` link parameters are all as in the [Stage 3 handoff](sylvie-canvas-stage-3.md#5-verification). "Help me revise …" with study words is routed to the Planner by `planner-bridge.ts` with no model call, and so is "Help me prepare for my … exam": word live prompts differently.

## 6. Prompt to start the new session

Paste this as the first message of the new session:

> Start Stage 4 of "Sylvie on the Workspace canvas" for Sylf Native. I approve Stage 3. Read `documentation/native/handoffs/sylvie-canvas-stage-4.md` first and follow it: it has the rules, the scope, the files and the checks. Branch `native/sylvie-canvas-stage-4` from `native/sylvie-canvas-stage-3`. Ask me before any live DeepSeek call, tablet run, new dependency or anything outside the stage. Do not push or merge. Stop when Stage 4 is done, with the report, a plain-language summary and a question about Stage 5.
