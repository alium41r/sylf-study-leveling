# Sylvie on the canvas, Stage 3: steps, questions and failures

**Date:** 15 November 2026
**Branch:** `native/sylvie-canvas-stage-3` (from `native/sylvie-canvas-stage-2`). Not pushed, not merged.
**Plan:** [plan-detailed.md](../../plan-detailed.md) section 3.3, 3.4, 3.5 and Stage 3, with the owner's answers (section 12): **Q3 "only the steps"**, so there is no reasoning card, setting, body field or event; **Q7 unanswered**, so a canvas turn weighs 1, like any other.
**Decision record:** [ADR 0019](../../../../decisions/0019-sylvie-on-the-workspace-canvas.md), Stage 3 addendum.
**Server:** an opt-in `surface: "canvas"` on the existing chat route. No Prisma migration. A window or website turn is exactly what it was.

## What you can do now

When Sylvie is on the canvas and a job has several parts, she shows her steps first: small cards in a column under your question, each saying how it is going (To do, Searching, Reading, Thinking, Done, or Didn't work in red with a short reason). The pill at the top says what she is working on ("Working on Find the forces"). A step that did not work has **Try again**, which asks her for that step again in the same conversation.

When she needs something only you know (your exam board, your level, a date), she asks one question as a card at the end of her reply, with up to five choices and **Or say it in your words**. Tap a choice and it is sent as your answer; your answer stays under her question ("You answered: AQA"). "Or say it in your words" moves the keyboard to the ask bar, which says **Answer** instead of Send until you send it (the cross makes it an ordinary message again).

Close and reopen the app, or switch to her window: the steps, the failed step and its Try again, the questions and your answers are all still there. Her window shows them inline, as a short list above her reply and a question box after it.

## What changed

### Server (repository root)

| Piece | Where | What it does |
| --- | --- | --- |
| Canvas tools and bounds | `lib/ai/sylvie/canvas-tools.ts` (new) | `showSteps`, `updateStep`, `askStudent`: display only, never in `MUTATION_TOOLS`, never through the executor. Cleans and bounds everything the model sends (slug ids, one line each, at most 8 steps, 64 step updates, 5 choices, one question), settles steps when the turn ends, writes and reads the `sylf-trail` / `sylf-question` trailers, records an answer under its question, and turns trailers into one plain line in the model's history. `SYLVIE_TURN_WEIGHT` (1 and 1) is the Q7 hook. |
| Canvas instructions | `lib/ai/sylvie/canvas.md` (new), `lib/ai/prompts.ts` (`canvasInstructions()`), `next.config.ts` (traced) | Card syntax and the fences her renderers accept, step discipline, when to ask rather than assume, and the safety rules. Appended only on the canvas surface. |
| Route | `app/api/system-messages/chat/route.ts` | Reads `surface` and `answering` from JSON and multipart bodies. On the canvas: the three tools are offered, text streams on every round and the text of every round is stored, `askStudent` ends the turn like a proposal, 12 rounds instead of 5, 90 s per round, 20 s per read, 180 s per attempt, a round that runs out after she started keeps what she finished (unfinished steps fail, "I ran out of time before finishing every step."), model-written `sylf-` fences are removed, at least 8,192 output tokens, telemetry stages `sylvie_canvas` and `sylvie_canvas_followup`. `answering` counts only for the newest reply's own unanswered question: the model is told, the answer is kept, and the cheap-answer and introduction shortcuts are skipped. |
| Events | `lib/ai/sylvie/chat-stream-server.ts` | `step`, `question` and `status { label }`, bounded again per stream (8 step ids, 72 step events, one question), and reset by a fallback attempt. |
| Streaming with tools | `lib/ai/providers/deepseek.ts`, `lib/ai/providers/text-stream.ts` (`collectHttpChatStream`), `lib/ai/providers/types.ts` (`streamTools`) | DeepSeek only buffered turns that offer tools, and every canvas turn offers them, so without this her canvas replies would have arrived all at once. With the opt-in, visible text streams while tool calls and the reasoning channel are collected whole and never forwarded. Off for every other caller. Other adapters send a round's words whole when it ends. |
| Website | nothing new | `canvas-markup.ts` already hides every `sylf-…` fence; a test now feeds it a reply with both trailers. |

### Client (`native/`)

| Piece | Where | What it does |
| --- | --- | --- |
| Contracts | `packages/backend/src/contracts.ts` | `sylvieStepEventSchema`, `sylvieStepSchema`, `sylvieQuestionSchema` (zod, the server's bounds, one line each). Anything else is dropped. |
| Trailers | `packages/backend/src/sylvie-canvas.ts` (new, + test) | `readSylvieTrailers` takes the trailers off a stored reply and returns its checked steps and question. `chatMessages` does this for every reply, so no screen sees the JSON. |
| Sending | `packages/backend/src/reads.ts` | `sendToSylvie(message, chatId, turn, signal, { surface, answering, images })`, with `onStep` and `onQuestion`. A window turn sends exactly the old body. A canvas turn waits up to 245 s (the server's deadline is 240 s; the default stream timeout is 120 s). |
| Turn engine | `apps/sylf/src/shell/sylvie/useSylvieTurn.ts` | `steps`, `question` and `answering` state, cleared on a new turn and on `reset`; `send(text, images, { answering })`; `mergeStep` (+ test). |
| Rows | `apps/sylf/src/spaces/workspace/sylvie/turns.ts` | Step cards (`step`, hung `below` the question, each next one below the step before) and her question card (`ask`) ending the row, answerable only while it is the newest message. An answer card that only repeats her question is left out. |
| Placement | `packages/spaces/src/workspace/sylvie-canvas.ts` | `FlowCard.below`: a card in a column under another card of its row. It adds to the row's height but never leads the row, and it claims its place even when the next turn is already on the canvas, which is pushed down rather than jumped over. |
| Cards and chrome | `SylvieCard.tsx` (`StepBody`, `AskBody`), `SylvieCanvasContext.tsx` (`answer`, `retry`, `answerInOwnWords`, branches down the column), `AskBar.tsx` (answering mode), `StatusPill.tsx` ("Working on …" while a step is under way) | |
| Window | `apps/sylf/src/shell/sylvie/SylvieMessage.tsx`, `SylvieTool.tsx` | Steps inline above her words (with Try again) and her question after them (with its choices while it is the newest message). |
| Desktop | `apps/desktop/src/frontend-fixture.mjs`, `backend-proxy.test.mjs`, `workspace-check.mjs` | The fixture streams fixed steps (one fails) for "…steps…", a fixed question for "ask me", records answers in the trailer as the server does, and answers "Retry the step …". The proxy test proves the new body fields and events pass through unchanged. The `sylvie-canvas` check group has the Stage 3 steps below. |

### Departures from the plan, and why

- **No reasoning card, setting, field or event**, as the owner answered (Q3).
- **Steps hang under the question**, not as their own row before the answer: the answer still sits beside the question where it first appears (the Stage 2 row order), and the column keeps every step next to the question it belongs to.
- **The window can answer her question too** (its choices are buttons there while it is the newest message). It is the same conversation, and a question with dead buttons would read as broken. The server honours `answering` on either surface; without the field nothing changes.
- **A turn that ends on a question stores the question as its words** when she wrote nothing else, so the website (which hides trailers) still shows what she asked. The canvas and the window leave out an answer that only repeats the question.
- **When a turn ends, steps she was still on become Done** if she finished her reply, **Didn't work ("Not finished")** if the turn was cut short, and **To do** if she is waiting on your answer or an Apply. Steps she never started stay To do. `canvas.md` asks her to mark every step herself.
- **DeepSeek's adapter changed** (opt-in streaming with tools); the plan did not foresee that the provider buffers every turn that offers tools.
- **Step and question words are plain**: titles and question text are drawn as inline Markdown (maths typeset), but a choice is a button label, so LaTeX in a choice would show as written. `canvas.md` asks for plain words.

## Checks run

| Check | Result |
| --- | --- |
| Server: new tests | **Pass.** `sylvie-canvas-tools.test.ts` (15: only three tools and none in `MUTATION_TOOLS`, surface and answering parsing, weight 1, steps and labels, bounds on steps, statuses, updates and choices, a question streamed only when the turn ends on it, a proposal dropping a question, honest settling, trailers written, read, hidden on the website, answered once, turned into one line of history, model-written trailers removed, sink-level bounds and reset). `sylvie-canvas-route.test.ts` (12, mocked provider: a window turn identical with no field, `surface: "window"`, a wrong value or `answering`, in streamed events, prompt, tools, telemetry stage and stored reply; canvas tools refused on a window turn; canvas instructions, tools and stages; every round streamed and stored, with a round from an adapter that cannot stream; `askStudent` ends the turn after one model call; a mutation on the canvas is a signed proposal, never run; 12 rounds then words; a later round running out keeps what finished, fails the unfinished step, keeps the charge; failing as before when nothing started; one quota unit; answers told to the model, kept, shortcuts skipped; a wrong answer id ignored; model-written trailers removed). `provider-streaming.test.ts` (DeepSeek streams a turn with tools only with the opt-in; tool arguments and reasoning never reach the text). |
| Server: existing Sylvie, chat, provider and route suites | **Pass**, unchanged: `__tests__/ai/sylvie*`, `chat-streaming`, `provider-streaming`, `deepseek-*`, `provider-contract`, `e2e-conversation`, `unlimited-ai-routes`, `telemetry-database`. |
| Server typecheck and lint | **Pass**: `npx next typegen && NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`; ESLint on the changed files (the `no-explicit-any` errors in `lib/ai/providers/deepseek.ts` and `types.ts` predate this stage: 9 and 8 before and after). |
| Native: new tests | **Pass.** Trailers and event checks, and `sendToSylvie`'s body, timeout and dropped events (`packages/backend/src/sylvie-canvas.test.ts`, 7); rows with steps, the question card, repeats left out, answerable only when newest, live steps and question, **a reloaded thread redrawn from the stored trailers**, live places handed over (`turns.test.ts`, 6 new); the step column, the answer beside the question, the next turn below, a step that claims its column and pushes the next turn, growth (`sylvie-canvas.test.ts`, 2 new); `mergeStep` (2). |
| Native `npm run verify` | **Pass**: typecheck, lint, 761 tests (1 skipped, as before; 743 at the end of Stage 2), boundaries (no violations), single copy, web build ([evidence/verify.txt](evidence/verify.txt)). |
| Desktop proxy | **Pass**: `backend-proxy.test.mjs` (35, 1 skipped as before) with the new case: `surface` and `answering` reach the server unchanged, and `step`, `status { label }` and `question` events come back byte for byte. The real-server `npm run desktop:backend-check` was **not run**: it needs a disposable PostgreSQL in Docker, and Docker is not running on this Mac. That check exercises a generic stream path, not Sylvie's events, so the unit test is the direct proof here. |
| Desktop `sylvie-canvas` and `dock-places` groups | **Pass, 59 of 59** on the final build ([evidence/electron-workspace-check.json](evidence/electron-workspace-check.json)). See [Desktop check](#desktop-check). |
| Live DeepSeek | **Not run.** It needs your go-ahead (it costs money). See [Not done](#not-done-and-known-limits). |
| Android tablet | **Not run**, as agreed (Stage 6). |

## Desktop check

The `sylvie-canvas` group keeps its 28 Stage 2 checks and adds 16 for this stage, against the fixture's fixed steps and question (text, not a model):

- **Steps while she works**: step cards appear as she streams them, with Searching while the pill reads "Working on Find the forces" ([evidence/sylvie-canvas-dark-steps-working.png](evidence/sylvie-canvas-dark-steps-working.png)).
- **Saved under the reply, in a column**: once saved, the step cards have the reply's keys (`14:step-forces`), sit at the question's x, one under another below the question, and say Done, Done and Didn't work with the reason "The example would not load". Branches run down the column; nothing overlaps.
- **Try again** sends "Retry the step Fetch a worked example" in the same conversation, and the new turn's step reads Done.
- **A question with choices**: "Ask me which exam board I'm on" gets her question card with AQA, Edexcel and OCR, and no answer card repeating it. Tapping AQA puts "You answered: AQA" under the question at once, removes the choices, and is sent as an answer (the fixture records it as the server does, and replies "I'll use AQA").
- **Or say it in your words** moves the keyboard to the ask bar, whose placeholder becomes "Your answer…" and whose button says Answer; "WJEC" sent from there is kept under the second question.
- **A restart redraws** the three steps with their statuses, the retried step, and both answers, from the stored replies' trailers, with no choices offered on answered questions and nothing overlapping.
- **Her window** shows the steps (with Try again) and both questions with their answers inline, and no `sylf-` text anywhere.

Panning with 42 cards held 60 Hz (p95 16.8 ms against 17.6 ms with her window and no cards). The `dock-places` group passes 16 of 16.

Two things found on the way:

1. **The first run laid the steps out along the row** rather than in a column: the canvas session passed only each card's key and size to `layoutThread`, so the `below` link never arrived. Fixed in `SylvieCanvasContext.tsx`; the check that caught it (`sylvieStepsHangInAColumnUnderTheQuestion`) passes.
2. **`dockGrowsUnderPointer` failed twice** (the toolbar grew to 42 pt instead of 60 under the pointer): its capture showed the toolbar still at rest although it had switched to grown, which is macOS throttling the check's window while it is covered, as the Stage 2 report describes for the Sylvie groups. The `dock-places` group now raises its window before hovering, as the Sylvie groups do, and passes. No toolbar code changed in this stage. One other run stalled at its first frame-timing step for the same reason and was stopped and run again.

## Full verification

| Where | What | Result |
| --- | --- | --- |
| `native/` | `npm run verify` | Pass ([evidence/verify.txt](evidence/verify.txt)) |
| Root | `__tests__/ai/sylvie*`, `chat-streaming`, `provider-streaming`, `deepseek-*`, `provider-contract`, `e2e-conversation`, `unlimited-ai-routes`, `telemetry-database`, `message-api-security` | 263 passed, 3 skipped (as before) |
| Root | `npx next typegen && NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` | Pass |
| Root | ESLint on the changed files | Pass, apart from the existing `no-explicit-any` errors in `lib/ai/providers/deepseek.ts` and `types.ts` |
| Desktop | `sylvie-canvas`, `dock-places` | 59 of 59 |

## Visual check

From the real Electron window, driven by the check, in [evidence/](evidence/):

- `sylvie-canvas-dark-steps-working.png`: mid-turn: Find the forces Searching, the others To do, the pill reading "Working on Find the forces".
- `sylvie-canvas-dark-steps.png`: the column under "Show me your steps for slopes": two Done, one Didn't work with its reason and Try again.
- `sylvie-canvas-dark-question.png`, `sylvie-canvas-dark-question-answered.png`: her question with its choices and "Or say it in your words"; then answered, "You answered: AQA", and her reply in the next turn. The retried step and its answer are above it.
- `sylvie-canvas-dark-steps-after-restart.png`: the same column after a restart, drawn from the stored reply.
- `sylvie-canvas-light-steps.png`, `sylvie-canvas-custom-steps.png`, `sylvie-canvas-light.png`, `sylvie-canvas-custom.png`: light (`cozy`) and a custom accent (`voxel`, `#edca64`): Done in the accent, Didn't work in the theme's critical colour, answered questions in Sylf's colours.
- `sylvie-window-dark-steps-inline.png`: her window with the steps inline and Try again.

Step titles may wrap to two lines beside their status word (the light theme's wider font cut "Fetch a worked example" on one line in an earlier run).

## Not done, and known limits

- **No live DeepSeek run yet.** The stage's last check is one real canvas turn with your go-ahead. Everything above uses a mocked provider or the desktop fixture's fixed text, so how willingly the model uses steps and questions, and whether DeepSeek's streamed tool calls arrive as tested, is not proven until then.
- The real-server desktop backend check needs Docker (see above).
- A choice that the model writes with LaTeX shows the LaTeX as written.
- The answer you are sending shows under her question at once, and again as the first card of the next turn (that is the conversation as it was sent).
- Steps are kept with her reply only when the turn succeeds; a turn that fails before she starts keeps none, as before.
- Nothing has run on the Android tablet (Stage 6, ask first).
- In the check's crowded canvas (six fast rounds of seven cards, then more turns near the world's edge), the steps turn's answer card was placed below the step column rather than beside its question, because earlier rows already filled that space. Stage 2's own evidence shows the same crowding (rows' questions stacked at the left edge); in an uncrowded row the answer sits beside the question with the steps under it (the Try again turn, and the unit tests). "Tidy up" for crowded canvases is Stage 6.
