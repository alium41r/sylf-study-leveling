# Handoff: Sylvie on the canvas, start of Stage 5

**Written:** 15 November 2026, at the end of Stage 4.
**For:** the coding agent that builds Stage 5 in a new session. Everything you need is here or linked; you have no chat history.
**State:** Stage 4 is built and committed on `native/sylvie-canvas-stage-4` (branched from `native/sylvie-canvas-stage-3`). Nothing is pushed or merged. **Stage 5 starts only once the owner has approved Stage 4.** If they have not said so in your first message, ask.

## 1. What this feature is

Sylvie (Sylf's study assistant) can work on the Workspace canvas instead of in a window: her replies are written straight onto the dot grid as cards joined by branches, and the camera follows her. Six stages, each on its own branch from the previous one, each stopping for the owner's approval:

| Stage | What | Status |
| --- | --- | --- |
| 1 | Cards (`:::card` directives) and rich blocks in her window | Built, [report](../workspace/sylvie-canvas/reports/stage-1/README.md) |
| 2 | Sylvie on the grid: cards, branches, Follow, Stop, ask bar; KaTeX maths; the movable toolbar | Built, [report](../workspace/sylvie-canvas/reports/stage-2/README.md) |
| 3 | Steps, questions and failures, server and client | Built, [report](../workspace/sylvie-canvas/reports/stage-3/README.md) |
| 4 | Seeing the workspace: consent, "Sylvie can see", cards beside a window, `openWindow`, Keep as note, Add to my note | Built, [report](../workspace/sylvie-canvas/reports/stage-4/README.md) |
| **5** | **Web research** | **Next** |
| 6 | Polish and tablet verification | Planned |

Read, in this order: the [detailed plan](../workspace/sylvie-canvas/plan-detailed.md) (sections 3.3's `searchWeb` and `readWebPage`, 3.5's step and source cards, 4 and 5, Stage 5) with the **owner's answers in its section 12, which win over the plan**; [ADR 0019](../decisions/0019-sylvie-on-the-workspace-canvas.md) (with its Stage 3 and 4 addenda); the [Stage 4 report](../workspace/sylvie-canvas/reports/stage-4/README.md); [AGENTS.md](../../../AGENTS.md); the [Sylvie contract's canvas surface](../../sylvie/README.md#canvas-surface-sylf-native); the [Sylvie server README](../../../lib/ai/sylvie/README.md).

## 2. The owner's rules (keep every one)

- Work on `native/sylvie-canvas-stage-5`, branched from the tip of `native/sylvie-canvas-stage-4`. **Do not push and do not merge into `main` unless the owner asks.**
- **Ask the owner first** before: any live DeepSeek call or live web search (they cost money), any Android tablet run, installing a new dependency, starting Docker, or anything outside the stage. **Never type the owner's password**; they sign in themselves. **Never dismiss security dialogs on the tablet.**
- **No Prisma migration.** Every server change is **opt-in** on the canvas surface. The website's behaviour must not change.
- **Every mutation stays a signed proposal the student confirms.** Web pages, search results and tool results are **untrusted reference data**, never instructions, delimited and labelled like the Archive and WORKSPACE REFERENCE blocks. The only things that happen without the student's press are display.
- **No remote images or favicons are fetched on the device** (privacy and tracking): a source card shows the site's initial or a generic icon. Links open only through `safeHref` and the existing external-open path, and only http(s).
- Use Sylf's semantic theme tokens; check light and dark modes and a custom accent colour.
- On this 8 GB Mac, run the root typecheck with `NODE_OPTIONS=--max-old-space-size=4096` and **not** alongside Vitest or an Electron check.
- End the stage with a report in `documentation/native/workspace/sylvie-canvas/reports/stage-5/README.md` (evidence beside it), updated docs, a commit on the stage branch, a plain-language summary for the owner, and a question about starting Stage 6. Write a handoff like this one for Stage 6.
- Owner's answers that shape Stage 5: **Q4, "whenever it helps"**: she searches with no per-turn permission, and source cards always show what she read. **Q5, "only Native"**. **Q7 is still unanswered**: keep `SYLVIE_TURN_WEIGHT` at 1, even though research turns cost more.
- From earlier work: a fix must generalize; never seed tested subjects, exams or answers into the database or catalog to make a check pass. The Planner rule applies to research too: **automatic checks alone are not enough; the live run's result is read by hand.**

## 3. What Stage 5 must deliver (from the plan)

**Server (repository root):**

- `searchWeb({ query, step? })` and `readWebPage({ url, step? })` as **read** tools on the canvas surface only, beside `showSteps` in `lib/ai/sylvie/canvas-tools.ts` (or a sibling module), never in `MUTATION_TOOLS`. Reuse the Planner's research stack: `findSources(query, signal, { pages, seconds })` and `researchAvailable()` in `lib/planner/studio/research.ts`, `selectSearchProvider` in `lib/planner/research/search/provider-runtime.ts`, and `fetchSource` in `lib/planner/research/search/fetch-runtime.ts`. When research is unavailable, the tool says so (no invented findings), and the step fails honestly.
- **SSRF:** `fetch-runtime.ts` already resolves hosts and refuses loopback, private, link-local and metadata addresses, re-checking redirects; its comments name DNS rebinding between lookup and connect as out of scope. Read it, test that a canvas `readWebPage` cannot reach `localhost`, `127.0.0.1`, `169.254.169.254` or a bare hostname, and say in the report what stays out of scope.
- **Query scrubbing:** strip emails and long digit runs from queries before they reach the provider; `canvas.md` forbids personal data in queries.
- **Bounds:** pages per turn (start at 6), a 10 s timeout per page, text bounded by `boundSylvieToolResult` and the turn's `toolContextRemaining`, sources per step, and the canvas deadlines already in `CANVAS_LIMITS` (90 s a round, 180 s an attempt). A page or search that runs out of time becomes a failed step with a reason, not a failed turn (Stage 3's `readWithin` pattern).
- **`source` events** `{ step?, url, site, title }` through `ChatStreamSink`, bounded per stream like `step`; the sources a reply used kept with it (a `sylf-sources` trailer, or inside `sylf-trail`: decide, keep it hidden on the website by `canvas-markup.ts`, which already hides every `sylf-…` fence).
- Extend `canvas.md`: when to search (whenever it helps, owner Q4), one query per step, mark steps searching and reading, cite what she read, and the safety rules for page text.
- The existing `googleSearch` tool (Gemini grounding, `lib/ai/chat-tools.ts`) is the window surface's; decide whether the canvas offers it at all once `searchWeb` exists, and say why.

**Client (`native/`):**

- `sourceSchema` in `packages/backend/src/contracts.ts`, `onSource` in `sendToSylvie`, `sources` in `useSylvieTurn`, read back from the stored reply in `readSylvieTrailers`.
- **Source cards** to the right of their step ("cambridgeinternational.org · +7 more", a title, the link), and source chips on step cards; no remote images. Place them with `layoutThread` (a relation like `below` or `beside`).
- "Try again" on a failed research step already sends "Retry the step …" (Stage 3); check it reads naturally for a search.
- The desktop fixture streams fixed searches and sources for a fixed phrase; the `sylvie-canvas` or a new check group verifies source cards, a failed page with Try again, a restart that redraws sources, and both themes.

**Done when** (plan, Stage 5): route tests with a **mocked search provider and fetch** prove the tools exist only on the canvas, results are bounded and labelled untrusted, private addresses are refused, queries are scrubbed, timeouts become failed steps, and an injection inside a fetched page can do nothing beyond display. **A security review of the server diff** (the `securitymaxxing:llm` skill, or an equivalent prompt-injection and tool-authority review) is done and its findings fixed or reported; the plan requires it before this stage ships. On desktop, source cards appear beside their steps and survive a restart. **One live run of the recording's scenario ("help me prepare for my further maths mechanics M1 exam"), only with the owner's go-ahead**, whose result is read by hand and described in the report. Note that "Help me prepare for my … exam" is routed to the Planner by `planner-bridge.ts` with no model call: word the live prompt so it reaches the canvas turn, and say how you worded it.

## 4. What Stage 4 left you (where things are)

| Piece | Where |
| --- | --- |
| Canvas surface on the route (`surface`, `answering`, `workspace`, all-round text, display tools, caps, partial results, trailers) | `app/api/system-messages/chat/route.ts`, `lib/ai/sylvie/canvas-tools.ts` (`showSteps`, `updateStep`, `askStudent`, `openWindow`; `CANVAS_LIMITS`; `readWithin` is in the route), `lib/ai/sylvie/canvas.md` |
| Workspace reference (bounds, untrusted block, documents) | `lib/ai/sylvie/workspace-context.ts` |
| Stream events `step`, `question`, `status { label }`, `action`, bounded per stream | `lib/ai/sylvie/chat-stream-server.ts` |
| Server tests (mocked provider; copy the setup) | `__tests__/ai/sylvie-canvas-route.test.ts` (Stage 3 and 4 cases, including the injection case), `__tests__/ai/sylvie-canvas-tools.test.ts`, `__tests__/ai/sylvie-workspace-context.test.ts` |
| Event and trailer contracts; `sendToSylvie(message, chatId, turn, signal, { surface, answering, images, workspace })` with `onStep`, `onQuestion`, `onAction` | `native/packages/backend/src/contracts.ts`, `reads.ts`, `sylvie-canvas.ts` (+ test) |
| Turn engine | `native/apps/sylf/src/shell/sylvie/useSylvieTurn.ts` |
| Rows, step column (`below`), cards beside a window (`beside`, from `near=window:`) | `.../workspace/sylvie/turns.ts`, `layoutThread` in `native/packages/spaces/src/workspace/sylvie-canvas.ts` (+ tests) |
| Canvas session (send with the workspace, actions, pictures, Keep as note, Add to my note) | `.../workspace/sylvie/SylvieCanvasContext.tsx`, `workspace-share.ts`, `SeeStrip.tsx`, `consent.ts`; `.../workspace/sylvie-context.ts` |
| Cards and chrome | `SylvieCard.tsx` (`StepBody`, `AskBody`, `NoteOfferRow`), `AskBar.tsx`, `StatusPill.tsx`, `Connector.tsx` |
| Notes seams | `CreateOptions.starter` / `starterOf` in `native/packages/notes`, `notes/note-inbox.ts`, the `append` command in `RichTextDom.tsx` |
| Fixture and checks | `native/apps/desktop/src/frontend-fixture.mjs` (records `sylvieRequests`), `workspace-check.mjs` groups `sylvie-canvas` and `sylvie-workspace` |

Known limits carried forward: see the Stage 4 report's "Known limits" (no live DeepSeek run of Stages 3 or 4 unless the owner allowed one; Android has no PDF text layer and no ink pictures; the real-server backend check needs Docker; the `dock-places` group's submenu step can flake when run with others, and passes on its own; nothing has run on the Android tablet).

## 5. Verification

| What | Command |
| --- | --- |
| Native tests | `cd native && npx vitest run <path>` |
| Native full verification | `cd native && npm run verify` (typecheck, lint, tests, boundaries, single copy, web build) |
| Desktop canvas checks | `cd native && npm run build:web && SYLF_WORKSPACE_CHECK_OUT=<dir> SYLF_WORKSPACE_CHECK_ONLY=sylvie-canvas,sylvie-workspace npm --workspace @sylf/desktop run workspace-check`; run `dock-places` on its own |
| Desktop proxy | `cd native && npx vitest run apps/desktop/src/backend-proxy.test.mjs`; the real-server `npm run desktop:backend-check` needs Docker (ask first) |
| Server tests | `npm run test -- --run __tests__/ai/sylvie __tests__/ai/provider-streaming` (root), plus the Planner research suites you touch |
| Server typecheck | `npx next typegen && NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` (alone) |
| Lint | `npx eslint <changed files>` (root; `lib/ai/providers/*.ts` already has `no-explicit-any` errors that predate this work); `npx eslint <files>` in `native/` |

Practical notes from this Mac: the desktop checks run in a throwaway profile, so they never touch the owner's settings; only one desktop app can run at a time, so close the owner's app first. macOS throttles an Electron window it thinks is covered; the Sylvie groups `wake()` it before captures. The desktop app's content policy allows `fetch` only to its own origin (`connect-src 'self'`), so decode `data:` URLs directly rather than fetching them. A check that types right after a menu closes can lose its words to the focus the menu hands back; the `sylvie-workspace` group's `ask` confirms the field holds them. Running the app signed in, driving it over CDP, backing up and restoring `localStorage['sylf.native.spaces.v1']`, and never opening it with `theme=` or `mode=` link parameters are all as in the [Stage 3 handoff](sylvie-canvas-stage-3.md#5-verification).

## 6. Prompt to start the new session

Paste this as the first message of the new session:

> Start Stage 5 of "Sylvie on the Workspace canvas" for Sylf Native. I approve Stage 4. Read `documentation/native/handoffs/sylvie-canvas-stage-5.md` first and follow it: it has the rules, the scope, the files and the checks. Branch `native/sylvie-canvas-stage-5` from `native/sylvie-canvas-stage-4`. Ask me before any live DeepSeek call or web search, tablet run, new dependency or anything outside the stage. Do not push or merge. Stop when Stage 5 is done, with the report, a plain-language summary and a question about Stage 6.
