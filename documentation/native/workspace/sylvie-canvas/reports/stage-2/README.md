# Sylvie on the canvas, Stage 2: Sylvie on the grid

**Date:** 14 November 2026
**Branch:** `native/sylvie-canvas-stage-2` (from `native/sylvie-canvas-stage-1`). Not pushed, not merged. Its first commit is the separate [maths typesetting fix](../../../../reports/2026-11-14-maths-typesetting/README.md) the owner asked for at the same time.
**Plan:** [plan-detailed.md](../../plan-detailed.md) section 5, Stage 2, with the owner's answers (section 12) and the owner's feedback during the stage (below).
**Decision record:** [ADR 0019](../../../../decisions/0019-sylvie-on-the-workspace-canvas.md).
**Server:** no route, event or migration change. The website gets only the display fallback the plan names.

## What you can do now

In the free Canvas layout, the Sylvie window has a grid button ("Put Sylvie on the canvas"). Press it and her window steps aside: the conversation's last six turns are written straight onto the dot grid, each turn a row read left to right (your question, her answer, then her cards), joined by dotted branches. Ask her more from the bar beside the tools. While she writes, her marker sits by the card she is writing, the branches into that row slide, and the camera follows. Drag any card by its title row; it stays where you put it. A pan of your own stops Follow; "Follow" in the pill turns it back on. "Stop" ends her turn and keeps what she wrote. "Window" puts her back in her window. Close and reopen the app: cards are where you left them. Pick another layout and her window comes back, saying she returns to the canvas in the Canvas layout.

The toolbar (Command Center) can now rest anywhere along the bottom (left, centre or right) or stand upright on the left or right side: Layout menu → **Move the toolbar**. With a mouse or trackpad it rests small and grows while the pointer is over it, like the Mac's Dock.

## Owner feedback during the stage, and what changed

| Feedback (14 November 2026) | Change |
| --- | --- |
| "The dotted lines … should have an animation (sliding …, showing that the AI is working) and should only be horizontal and vertical … like branches." | Branches are routed only across and down (`connectors.ts`, tested). Each straight run is its own thin strip, and its dots slide towards the card she is writing while she works on that row (a UI-thread transform). They stand still once she is done, and with reduced motion. |
| "Make the containers … invisible so that it seems like it's typing directly on the board, and maybe add a subtle icon for dragging." | Cards have no box, background or divider. Her words sit on the grid. Each title row has a quiet grip icon and the drag cursor. A proposal (Apply / Not now) keeps a thin accent line, because it waits on you. Content that has its own frame (drawings, charts, flashcards, quizzes, callouts) keeps it. |
| "The icons in the bar … I don't like them and they were misaligned. Make them simple/subtle." | The pill is one centred line: a small dot (breathing while she works), the status words, a hairline, then quiet word buttons: Stop, Following / Follow, Window. |
| "Can you run real Sylvie calls and check the output in … workspace mode?" | Three real replies were drawn on the canvas, signed in (see [Signed-in check](#signed-in-check)). They found raw LaTeX in card titles and in bold text, history placed before its heights were known, and a branch drawn between turns in different columns. All three are fixed. |
| "Move the Ask Sylvie bar … to the right side or the left side of the toolbar", "shift the toolbar … to the left side as a vertical toolbar or to the right side", "to the left or right side horizontally in the bottom", and "when the user isn't focused on the toolbar … shrink it, kind of like … the app dock". | The ask bar sits beside the tools on their line: to their right when they are centred or on the left, to their left when they are on the right. Above them only when the window is narrower than 900 pt, and alone along the bottom when the tools stand on a side. The Layout menu's **Move the toolbar** offers bottom centre, bottom left, bottom right, left side and right side, remembered on this device. With a pointer the toolbar rests at two thirds of its size and grows under the pointer or keyboard focus; it stays full size while one of its menus is open, and on touch. Moving from the tools to the ask bar leaves the tools as they are, so the ask bar never slides from under the pointer. Single window and Tile windows still tuck the tools behind the bottom handle, and a compact screen keeps them along the bottom. |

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
| Conversation records | `sylvie-canvas.ts` (`renameThread`), `SylvieCanvasContext.tsx` | A record made while her conversations are still loading, or while she shows as a window, can no longer replace the places a conversation already has. Found by the full check: coming back from Split screen with an older conversation open laid her cards out afresh and lost a card the student had moved. No record is made while loading, and a rename onto a conversation that has a record keeps that record (tested). |
| Stop keeps the words | `shell/sylvie/useSylvieTurn.ts` | `stop()` aborts the turn and keeps what she wrote on screen. |
| Website fallback | `lib/ai/sylvie/canvas-markup.ts`, `app/components/system/chat/ChatConversation.tsx` | A message written on the canvas reads as plain Markdown on the website: card directives become bold titles, `sylf-…` data blocks are hidden. Display only. Everything else on the website is unchanged. |
| Maths in titles and bold text | `shell/rich-text/parse.ts`, `Spans.tsx`, `RichText.tsx`, `SylvieCard.tsx`, `SylvieMessage.tsx` | Bold and italic keep the maths, code and links inside them (`styled()`), and card titles, headings and table headers are drawn as inline Markdown, so `$y = x^2\sin x$` in a title is typeset. Screen readers get the spoken maths. Tested in `parse.test.ts`. |
| Toolbar places | `packages/spaces/src/workspace/windows.ts` (`DOCK_PLACES`, `dock`, `setDockPlace`), `model.ts` (`setDock`) | Where the Command Center rests, parsed with a default of the bottom, kept on this device, tested in `workspace.test.ts`. |
| Toolbar layout | `CommandCenter.tsx`, `DockShelf.tsx`, `WorkspaceSpace.tsx`, `dock-hover.ts`, `AskBar.tsx`, design system `Tooltip` (`side`) | The Command Center lies along the bottom or stands upright (tool strip, Marker, menus and tooltips turn with it, and a tool is lifted out toward the canvas), the shelf places it and the ask bar, and the frame's insets follow, so Fit, reveals and the Split and Assistant panes stay clear. `useMagnify` scales only the drawing and shrinks its margins with it. |

### Departures from the plan, and why

- **Row order is question, answer, then cards** (the plan said the answer comes last). Her intro text streams before her cards, so the answer card appears first, and placing it beside the question keeps every card where it first appeared.
- **"Keep as note" is not in the card menu yet.** It writes into the Notes library and belongs with Stage 4.
- **Images are not sent from the canvas ask bar.** They still work from her window.
- **Copy is offered only in the web build and the desktop app.** The Android build has no clipboard module, and adding one is a new dependency.
- **The toolbar work is not Sylvie's**, but the owner asked for it during this stage, and it moves her ask bar, so it is on this branch.
- **Near the world's bottom a reply reads on to the right**, past the row width, rather than wrapping where there is no room. Found by the full check: with an older conversation on the canvas, a new turn's last cards were placed to the left of its question. A new column of rows also needs room for a card beside its question now (both in `layoutThread`, tested).
- **A card a turn pushed down is not saved there.** Pushes are worked out again from the saved places each time, so a place is saved only when a card first appears or when you move it. Saving pushes made places drift as heights were measured.

## Checks run

| Check | Result |
| --- | --- |
| Unit tests for this stage | **Pass**. `sylvie-canvas.test.ts` (record, parser, caps, renames, presence, placement, wrapping, new columns, growth room, push-down, moved cards, 42 tall cards from an off-centre start with nothing overlapping or off the world, model persistence and restart), `turns.test.ts`, `connectors.test.ts` (only across and down, flow direction). |
| Native `npm run verify` | **Pass**: typecheck, lint, 743 tests (1 skipped, as before), boundaries, single copy, web build ([evidence/verify.txt](evidence/verify.txt)). |
| Desktop `sylvie-canvas` group | **Pass**, 28 of 28 ([evidence/electron-workspace-check.json](evidence/electron-workspace-check.json)): opens as a window; the grid button shows the pill and ask bar and hides the window; the ask bar sits beside the tools on their line, at least 400 pt wide; crossing from the tools to the ask bar keeps the tools grown and the ask bar still, and arriving from the canvas does not grow them; with the tools on the left side the ask bar keeps the bottom, clear of them; cards appear as she writes, with her marker; the places saved are under saved keys only; no overlaps after one turn and after six; branches exist, run only across and down, slide while she writes and stand still after; Follow shows her newest card; a dragged card stays, snapped to the grid; a pan stops Follow and the button restarts it; a restart restores places and presence; Split screen shows her window and the Canvas layout puts her back with every card in place; the overview shows titles only; 42 cards; back to a window. |
| Desktop `dock-places` group (new) | **Pass**, 15 of 15 ([evidence/dock-places-check.json](evidence/dock-places-check.json)): the toolbar rests small (40 pt high against 60), grows under the pointer from the edge it rests on, settles back, and stays grown while its menu is open; bottom left, bottom right, left side and right side, each chosen from the Layout menu and saved; Fit keeps a window clear of a side toolbar; a side toolbar grows from its side; on a short window an upright toolbar stays on screen and its tools scroll; the place survives a restart; a compact window keeps it along the bottom; back to the bottom centre. The existing `dock` group still passes with the toolbar resting small. |
| Frame pacing with 42 cards | **Unchanged**: in the full check, panning p95 18.6 ms with 42 cards against 18.7 ms with her window and no cards (p50 16.7 ms both, 60 Hz display). The pan is now measured over open canvas beside her window and returns to where it started, so it moves nothing a later step aims at. |
| Full desktop Workspace check (every group) | See [Full check](#full-check). |
| Root (website) tests, typecheck, ESLint | **Pass**: `__tests__/ai/sylvie-canvas-markup.test.ts` and the chat, maths and Sylvie suites (177 tests), `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, ESLint on the changed files. |
| Live DeepSeek | **Not needed**: no server change, and the canvas draws the same replies the window does. |
| Android tablet | **Not run**, as agreed (Stage 6). |

## Full check

**Pass, 336 of 336**, every group in one run, on the final build ([evidence/full-check/electron-workspace-check.json](evidence/full-check/electron-workspace-check.json)). Canvas pan, zoom and window drag p95 18.7, 18.7 and 18.1 ms; no console errors.

The first two full runs did not pass, and what they found is fixed:

1. The run stopped in `sylvie-canvas`: the earlier `sylvie-blocks` group leaves a conversation in Sylvie's window, and the canvas group's pacing measurement wheeled over that window, scrolled the canvas up, and its next click landed on the timer. Fixed in the check: the measurement pans over open canvas and returns to its start.
2. With that conversation on the canvas, two checks failed for real reasons. Coming back from Split screen laid her cards out afresh (fixed: see "Conversation records" above), and near the world's bottom a turn's last cards were placed left of its question (fixed: see the departures above). The Follow check itself treated the rightmost card as the newest, which an earlier turn can be; it now looks at the newest turn's cards.
3. `windowsRetainNoNodes` failed once and passes alone: DOM node counts after opening and closing windows sit at two levels (264 and 448 here; 252 and 431 in the November runs), and the higher level first appeared in round 4 instead of round 1. Nothing climbs, so nothing leaks; the check's early window is now four rounds. `dragPansCanvas` and `closeButtonCloses` failed once in that run and pass in every run since, alone and in the full run.

## Visual check

From the real Electron window, driven by the check against the fixture's fixed reply (text, not a model), in [evidence/](evidence/):

- `sylvie-canvas-dark-empty.png`: just after the grid button.
- `sylvie-canvas-dark-writing.png`: mid-reply: the pill reads "Writing · Stop · Following · Window", the branch into the row is lit, her marker sits by the card she is writing, and a drawing still being written waits as "Drawing…".
- `sylvie-canvas-dark-answered.png`, `sylvie-canvas-dark-forty.png`, `sylvie-canvas-dark-overview.png`: one turn; six turns (42 cards); the overview with titles only.
- `sylvie-canvas-light.png`, `sylvie-canvas-custom.png`: light (`cozy`) and a custom accent (`voxel`, `#edca64`).
- `sylvie-canvas-split-fallback.png`: Split screen shows her window, with the note that she returns to the canvas in the Canvas layout.
- `sylvie-canvas-dark-ask-beside.png`, `sylvie-canvas-dark-tools-left.png`: the ask bar beside the resting toolbar; the toolbar upright on the left with the ask bar along the bottom.
- `dock-place-*.png`: the toolbar resting and hovered along the bottom, its menu, bottom left, bottom right, left side (resting and hovered), right side, right side on a short window with its tools scrolling, and right side in dark mode after a restart.

## Signed-in check

The owner asked for real Sylvie calls on the canvas (14 November 2026) and approved them. Three DeepSeek replies (`deepseek-flash`), through the local web server and the desktop app's own signed-in session, each sent from the canvas ask bar and read on the canvas by a script and by eye:

| Call | What was asked | What the canvas showed |
| --- | --- | --- |
| Maths | Differentiate $y = x^2 \sin x$ step by step, as cards: worked steps, a line chart of $y$, three flashcards and a two-question quiz | Display maths typeset in every step, the chart drawn, flashcards and quiz working, no code fallbacks. **Found:** raw LaTeX in two card titles ("Worked steps: differentiate $y = x^2\sin x$") and inside bold text ("**5. Quick check at $x=0$.**"). [evidence/live-maths-before-fix.png](evidence/live-maths-before-fix.png) |
| Plain | Speed and velocity, with an example, no cards asked for | One answer card beside the question, inline maths typeset. [evidence/live-plain.png](evidence/live-plain.png) |
| Drawing | A water-cycle diagram as an SVG card, each stage in one line | The sanitized drawing in Sylf's colours, the list, and a Tip callout. [evidence/live-drawing.png](evidence/live-drawing.png) |

Reopening the conversation (earlier turns placed as history) found two more problems: history was placed before the cards' heights were measured, so tall cards could overlap the ones below; and a branch was drawn between the first cards of turns that sit in different columns, as a stepped line across the canvas ([evidence/live-history-before-fix.png](evidence/live-history-before-fix.png)).

Fixed, and covered by tests or checks:

- Card titles, headings and table headers are drawn as inline Markdown, and bold and italic keep the maths inside them (`parse.test.ts`: "maths inside bold and italic").
- History waits until every card it places has been measured (or 900 ms, whichever comes first) before anything is saved, and only measured cards report heights.
- A turn's first card joins the turn above only when they share a column; a turn that starts a new column starts a new branch (`TRUNK_REACH` in `SylvieCanvasContext.tsx`).

The live run's "branches slide" reading was false: macOS throttles the app's animations while its window is covered, and the script was driving the app from behind other windows. The fixture check, which raises its window, shows the slide.

After the fixes, the same signed-in conversation reopened on the canvas (no new model calls): titles with maths are typeset (none of the 21 cards' titles contains a `$` or a backslash; the maths title reads as MathML), the two questions in one column are joined by one straight trunk, and the toolbar rests small with the ask bar beside it ([evidence/live-after-fixes.png](evidence/live-after-fixes.png)). The owner's Workspace record was backed up before the live runs and restored afterwards.

## Known limits

- The layout keeps cards from overlapping, but a very long conversation can make the canvas wide; "Tidy up" is planned with the Stage 6 polish.
- A card's place is kept only on this device.
- The toolbar's rest-and-grow is for a mouse or trackpad; on touch it stays full size, and that has not been checked on the tablet. In one check screenshot (`dock-place-right-short.png`) a tooltip opened just before the toolbar moved stayed where the toolbar had been; it has not been reproduced by hand.
- Her marker and Follow animate with the theme's motion; reduced motion makes the branches still and the camera moves instant, but this has not been checked on the tablet.
