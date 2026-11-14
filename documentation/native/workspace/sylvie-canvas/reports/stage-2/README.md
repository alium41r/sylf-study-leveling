# Sylvie on the canvas, Stage 2: Sylvie on the grid

**Date:** 14 November 2026
**Branch:** `native/sylvie-canvas-stage-2` (from `native/sylvie-canvas-stage-1`). Not pushed, not merged. Its first commit is the separate [maths typesetting fix](../../../../reports/2026-11-14-maths-typesetting/README.md) the owner asked for at the same time.
**Plan:** [plan-detailed.md](../../plan-detailed.md) section 5, Stage 2, with the owner's answers (section 12) and the owner's feedback during the stage (below).
**Decision record:** [ADR 0019](../../../../decisions/0019-sylvie-on-the-workspace-canvas.md).
**Server:** no route, event or migration change. The website gets only the display fallback the plan names.

## What you can do now

In the free Canvas layout, the Sylvie window has a grid button ("Put Sylvie on the canvas"). Press it and her window steps aside: the conversation's last six turns are written straight onto the dot grid, each turn a row read left to right (your question, her answer, then her cards), joined by dotted branches. Ask her more from the bar above the tools. While she writes, her marker sits by the card she is writing, the branches into that row slide, and the camera follows. Drag any card by its title row; it stays where you put it. A pan of your own stops Follow; "Follow" in the pill turns it back on. "Stop" ends her turn and keeps what she wrote. "Window" puts her back in her window. Close and reopen the app: cards are where you left them. Pick another layout and her window comes back, saying she returns to the canvas in the Canvas layout.

## Owner feedback during the stage, and what changed

| Feedback (14 November 2026) | Change |
| --- | --- |
| "The dotted lines … should have an animation (sliding …, showing that the AI is working) and should only be horizontal and vertical … like branches." | Branches are routed only across and down (`connectors.ts`, tested). Each straight run is its own thin strip, and its dots slide towards the card she is writing while she works on that row (a UI-thread transform). They stand still once she is done, and with reduced motion. |
| "Make the containers … invisible so that it seems like it's typing directly on the board, and maybe add a subtle icon for dragging." | Cards have no box, background or divider. Her words sit on the grid. Each title row has a quiet grip icon and the drag cursor. A proposal (Apply / Not now) keeps a thin accent line, because it waits on you. Content that has its own frame (drawings, charts, flashcards, quizzes, callouts) keeps it. |
| "The icons in the bar … I don't like them and they were misaligned. Make them simple/subtle." | The pill is one centred line: a small dot (breathing while she works), the status words, a hairline, then quiet word buttons: Stop, Following / Follow, Window. |

## What changed

| Piece | Where | What it does |
| --- | --- | --- |
| Canvas record | `native/packages/spaces/src/workspace/sylvie-canvas.ts` | Card places per conversation (`sylvieCanvas`, its own Spaces snapshot key, parser and caps: 3 conversations, 120 places). Pure placement: `placeCard` (on the grid, inside the world, clear of windows and cards, nearest free place when a row runs out of room) and `layoutThread` (rows, wrapping past `ROW_WIDTH`, new columns at the world's bottom, no placing under a card still being written, push-down when a card grows, the student's moves never touched). `canvasSylvieWindow` and `presencePatches` (at most one Sylvie on the canvas, only in the free layout). `createSylvieCanvasModel` writes through the Spaces store. |
| Store key | `packages/spaces/src/contracts.ts`, `store.ts` | Snapshots are keyed by Space or `sylvieCanvas`. |
| `revealArea` | `packages/spaces/src/workspace/model.ts` | The smallest camera move that shows an area clear of the chrome. Follow uses it. |
| One conversation | `spaces/workspace/tools/sylvie-conversation.ts` | The thread, messages, turn and live-copy logic, shared by the window and the canvas. `SylvieTool` now uses it and adds the grid button. |
| Canvas session | `spaces/workspace/sylvie/SylvieCanvasContext.tsx`, `turns.ts` | Builds rows (`buildTurns`), lays them out, keeps new places and pushes, hands a saved reply its live cards' places (`livePlaces`) and forgets leftovers, measures heights, follows, and offers Stop, Window, move and hide. |
| On the grid | `SylvieLayer.tsx`, `SylvieCard.tsx`, `Connector.tsx`, `connectors.ts` | Cards (boxless, grip, menu: Ask about this, Copy where there is a clipboard, Remove from the canvas), branches, Sylvie's marker, titles only below the overview zoom. All inside the canvas's one world layer. |
| Chrome | `StatusPill.tsx`, `AskBar.tsx`, `WorkspaceSpace.tsx`, `WorkspaceCanvas.tsx` | The pill under the top bar and the ask bar in the Command Center's shelf, both added to the frame's insets. The canvas reports the student's own pans, pinches and wheel moves (`onUserMove`), which stop Follow. |
| Stop keeps the words | `shell/sylvie/useSylvieTurn.ts` | `stop()` aborts the turn and keeps what she wrote on screen. |
| Website fallback | `lib/ai/sylvie/canvas-markup.ts`, `app/components/system/chat/ChatConversation.tsx` | A message written on the canvas reads as plain Markdown on the website: card directives become bold titles, `sylf-…` data blocks are hidden. Display only. Everything else on the website is unchanged. |

### Departures from the plan, and why

- **Row order is question, answer, then cards** (the plan said the answer comes last). Her intro text streams before her cards, so the answer card appears first, and placing it beside the question keeps every card where it first appeared.
- **"Keep as note" is not in the card menu yet.** It writes into the Notes library and belongs with Stage 4.
- **Images are not sent from the canvas ask bar.** They still work from her window.
- **Copy is offered only in the web build and the desktop app.** The Android build has no clipboard module, and adding one is a new dependency.

## Checks run

| Check | Result |
| --- | --- |
| Unit tests for this stage | **Pass**. `sylvie-canvas.test.ts` (record, parser, caps, renames, presence, placement, wrapping, new columns, growth room, push-down, moved cards, 42 tall cards from an off-centre start with nothing overlapping or off the world, model persistence and restart), `turns.test.ts`, `connectors.test.ts` (only across and down, flow direction). |
| Native `npm run verify` | **Pass**: typecheck, lint, 735 tests, boundaries, single copy, web build ([evidence/verify.txt](evidence/verify.txt)). |
| Desktop `sylvie-canvas` group | **Pass**, 24 of 24 ([evidence/electron-workspace-check.json](evidence/electron-workspace-check.json)): opens as a window; the grid button shows the pill and ask bar and hides the window; cards appear as she writes, with her marker; the places saved are under saved keys only; no overlaps after one turn and after six; branches exist, run only across and down, slide while she writes and stand still after; Follow shows her newest card; a dragged card stays, snapped to the grid; a pan stops Follow and the button restarts it; a restart restores places and presence; Split screen shows her window and the Canvas layout puts her back with every card in place; the overview shows titles only; 42 cards; back to a window. |
| Frame pacing with 42 cards | **Unchanged**: panning p95 17.6 ms with 42 cards against 17.2 ms on the empty canvas with her window (p50 16.7 ms both). The baseline's single long frame is the test window waking up, before any card exists. |
| Full desktop Workspace check (every group) | See [Full check](#full-check). |
| Root (website) tests, typecheck, ESLint | **Pass**: `__tests__/ai/sylvie-canvas-markup.test.ts` and the chat, maths and Sylvie suites (177 tests), `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, ESLint on the changed files. |
| Live DeepSeek | **Not needed**: no server change, and the canvas draws the same replies the window does. |
| Android tablet | **Not run**, as agreed (Stage 6). |

## Full check

FULL_CHECK_RESULT

## Visual check

From the real Electron window, driven by the check against the fixture's fixed reply (text, not a model), in [evidence/](evidence/):

- `sylvie-canvas-dark-empty.png`: just after the grid button.
- `sylvie-canvas-dark-writing.png`: mid-reply: the pill reads "Writing · Stop · Following · Window", the branch into the row is lit, her marker sits by the card she is writing, and a drawing still being written waits as "Drawing…".
- `sylvie-canvas-dark-answered.png`, `sylvie-canvas-dark-forty.png`, `sylvie-canvas-dark-overview.png`: one turn; six turns (42 cards); the overview with titles only.
- `sylvie-canvas-light.png`, `sylvie-canvas-custom.png`: light (`cozy`) and a custom accent (`voxel`, `#edca64`).
- `sylvie-canvas-split-fallback.png`: Split screen shows her window, with the note that she returns to the canvas in the Canvas layout.

SIGNED_IN_RESULT

## Known limits

- The layout keeps cards from overlapping, but a very long conversation can make the canvas wide; "Tidy up" is planned with the Stage 6 polish.
- A card's place is kept only on this device.
- Her marker and Follow animate with the theme's motion; reduced motion makes the branches still and the camera moves instant, but this has not been checked on the tablet.
