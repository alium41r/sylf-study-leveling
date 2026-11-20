# Handoff: Sylvie on the canvas, after Stage 6 (the full inspection)

**Written:** 19 November 2026, at the end of Stage 6.
**For:** the agent that continues this feature in a new session. You have no chat history; everything is here or linked.
**State:** Stage 6 is done on the Mac. On 20 November 2026, at the owner's request, Stages 1 to 6 were merged into local `main` together with the unified Timer and Focus Space (`merge_focus_timer_versions`) and the Settings redesign (`redesign_sylf_settings_page`); `main` before the merges is kept as `backup/main-before-merge-2026-11-20`. Not pushed. Work from `main`.

## 1. Where things stand

| Stage | What | Status |
| --- | --- | --- |
| 1 to 5 | Cards and blocks; Sylvie on the grid; steps and questions; seeing the workspace; web research | Built, then inspected live in Stage 6 |
| 6 | The full live inspection, every error fixed, and the owner's requests made during it | Done on the Mac: [report](../workspace/sylvie-canvas/reports/stage-6/README.md), [inventory](../workspace/sylvie-canvas/reports/stage-6/inventory.md) |

Read first: the Stage 6 report (its "Not fixed" and "For you to decide" sections are your to-do list), the inventory, [ADR 0019](../decisions/0019-sylvie-on-the-workspace-canvas.md) with all its addenda (18 to 23 are Stage 6), the [Sylvie contract's canvas surface](../../sylvie/README.md#canvas-surface-sylf-native), [AGENTS.md](../../../AGENTS.md).

## 2. What Stage 6 added (so you do not rebuild it)

- **Branches she chooses.** `branch=<words>` on a `:::card` (`native/apps/sylf/src/shell/sylvie/cards.ts`, unquoted multi-word values run to the next attribute). `turns.ts` numbers each card in its branch (`CanvasCard.branch`) and sizes cards by content (`contentWidth`). `layoutThread` (`native/packages/spaces/src/workspace/sylvie-canvas.ts`) lays each branch out as a line (`FlowCard.lane`), keeps it level and in order, widens a card still being written (`widened`, kept by `widenCards`), and settles each turn before placing the next. `treeBranches` (`apps/sylf/src/spaces/workspace/sylvie/connectors.ts`) joins a branch's head to the question with a shared seed (one shared line) and each next card to the one before it; `Connector.tsx` draws dashes.
- **The world.** `WORLD` 22,400 × 14,560; `HOME_AREA` the old 5,600 × 3,640 (home camera, empty Fit). `placeCard` searches near the start first.
- **Side icons.** `StatusPill.tsx`: Follow and back-to-a-window at the top right, each in a centred view (the design system's `Tooltip` wrapper is `alignSelf: flex-start`).
- **The pickers.** `shell/sylvie/choices.ts` and `SylvieChoices.tsx` (thinking Low, Medium or High, Low by default and sent with every message, kept on the device under `sylf.sylvie.thinking.v1`; skills per window, in memory). Sent by `useSylvieConversation` → `useSylvieTurn` → `reads.sendToSylvie` (`sylvieChoices`). Server: `lib/ai/sylvie/turn-options.ts` (allowlists, `thinkingOptions`, `canvasRoundMs`, `skillsInstruction`). Owner, 19 November 2026: no Auto; Medium and High will be for Pro users once the Pro plans and user hierarchy exist. Do not lock them before the owner asks.
- **New blocks.** ```` ```steps ```` (`blocks/StepsBlock.tsx`) and ```` ```plot ```` (`blocks/PlotBlock.tsx`, `blocks/plot-scale.ts`, `formula.ts`); both also become words in a note (`note-blocks.ts`). Dividers (`---`) are a `rule` block. `latexSafeJson` keeps LaTeX backslashes in payload JSON. Quiz choices are shuffled by `choiceOrder`.
- **Server, canvas only.** `canvas.md` rewritten subject-neutral (guarded by `__tests__/ai/sylvie-canvas-instructions.test.ts`); `repeatsEarlier` and the route's `roundState` drop a round that restates her reply; closing a step returns `ALREADY_WRITTEN`.
- **Proposals, every surface.** `earlierProposalNote` (`lib/ai/sylvie/action-server.ts`) tells her an earlier proposal came from a tool call; `capabilities.md` says words are never a proposal. Fixed her window writing proposals as words (1.11), verified live.

## 3. What is left

1. **Decided on 19 November:** no Auto, Low by default; proposals in her window fixed; the tablet later. **Still open:** the canvas turn's weight (Q7).
2. **The tablet (X.5)**, not now (owner, 19 November 2026); only when the owner asks: follow the [tablet checklist](tablet-checklist.md). Never dismiss Avast One or Google Play Protect dialogs, never type the owner's password, never change device settings.
3. **Not yet shown live:** 2.13 pan pacing with many cards, 2.15 the website showing a canvas conversation (needs the owner signed in on the website), 3.7 a turn running out of time, 5.14 and 5.15, X.3 a screen-reader walk, X.4 reduced motion, 6.12 a shuffled quiz on a live reply.
4. **Model quality** that code cannot fix: claims from snippets she did not read (5.10), occasional content slips even with thinking (report, "Not fixed").

## 4. How to run it live (what worked)

- **Server:** the `.claude/launch.json` entry used in Stage 6 was temporary and is gone. Add one locally (never commit it) running `npm run dev` on port 3000; to log model and page requests, start it with `NODE_OPTIONS=--import=<a fetch-logging hook>` (Stage 6 kept one in `scratch/stage-6-live/driver/fetch-log-hook.mjs`, git-ignored).
- **App:** `cd native && SYLF_BACKEND_ORIGIN=http://localhost:3000 npm --workspace @sylf/desktop run start -- --remote-debugging-port=9223 --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --disable-background-timer-throttling --disable-features=CalculateNativeWinOcclusion`. Without the last four flags the window pauses when covered and debugging-port input hangs. Rebuild the bundle (`npm run build:web`) after client changes, then reload the page.
- **Driving it:** the debugging port (Runtime.evaluate, Input.insertText, Input.dispatchMouseEvent, Page.captureScreenshot). Screenshots are at the window's device pixel ratio (2.15 on this Mac). A file chooser is answered with `Page.setInterceptFileChooserDialog` and `DOM.setFileInputFiles`. The app's fetches go through the desktop proxy (`sylf://app/api/...`), so a page-side `fetch("http://localhost:3000/…")` fails.
- **The owner's data:** back up `localStorage` before driving the app, restore it afterwards, and never restore an IndexedDB backup (the owner's notes live there). Never open the app with `theme=` or `mode=` link parameters. Close the app with `Browser.close` before a desktop check: only one Electron app runs at a time.
- **The daily limit:** the owner's account is limited to 10 Sylvie turns a day. In Stage 6 they allowed it to be lifted on the local server only (`SYLF_UNLIMITED_AI_USER_IDS` in `.env`); that was undone. Ask again before lifting it.
- **Prompts cost money:** show the owner the list first, and ask before going past it.

## 5. Checks (all passing at the end of Stage 6)

| Command | Result |
| --- | --- |
| `cd native && npx vitest run` | 852 passed, 1 skipped |
| `npm run test -- --run __tests__/ai __tests__/planner/source-fetch-security` | 723 passed, 3 skipped |
| `cd native && npx tsc -p tsconfig.json --noEmit` | Clean |
| `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` (root, alone) | Clean |
| ESLint on every changed file | Clean |
| `SYLF_WORKSPACE_CHECK_ONLY=dock-places,sylvie-blocks,sylvie-canvas,sylvie-workspace,sylvie-research npm run desktop:workspace-check` | 121 of 121 |
| `npm run desktop:workspace-check` (every group) | 393 of 393 |
