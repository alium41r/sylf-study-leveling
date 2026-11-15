# ADR 0019 — Sylvie on the Workspace canvas

**Proposed for Stage 2, 14 November 2026 (until the owner reviews Stage 2).** Builds on [ADR 0006](0006-workspace-canvas-and-windows.md) (one world layer under one camera) and the [Sylvie on the canvas plan](../workspace/sylvie-canvas/plan-detailed.md), with the owner's answers in its section 12.

## Context

The owner asked for Sylvie to live on the Workspace's dot grid, writing her work there as she goes, while keeping her floating window. Her conversation already has one owner (the `system-messages/chat` route and `ChatSession`), the Workspace already has one model and one camera, and the backend rule ([backend compatibility](../expansion/README.md)) forbids a migration for this.

## Decision

1. **One conversation, two presentations.** A Sylvie window's tool state gains `presence: "window" | "canvas"`. A window starts as a window (owner, Q1). At most one Sylvie is on the canvas (`presencePatches`). She is drawn on the canvas only in the free Canvas layout on a wide screen (`canvasSylvieWindow`). In any other layout, or on a compact screen, her window shows, and nothing is lost, because both presentations read the same thread through one hook (`useSylvieConversation`, on `useSylvieTurn`).
2. **Cards are Markdown with directives**, so no migration is needed. She writes `:::card id=… title="…" near=…` … `:::` in her normal reply; `splitCards` reads it tolerantly and safely on every streamed delta. The stored message is the full Markdown. In a window, cards are titled sections. The website shows a card's title in bold and hides its directive lines (`lib/ai/sylvie/canvas-markup.ts`); it does not draw cards (owner, Q5).
3. **Card places are their own record**, not the Workspace's: `sylvieCanvas` in the Spaces store, parsed and capped by `sylvie-canvas.ts` (3 conversations, 120 places each), keyed `<messageId>:<cardId>`. Places stay on the device. The content reloads from the server.
4. **Layout is pure and stable.** Each turn is a row read left to right: question, answer, then her cards, wrapping under the answer past `ROW_WIDTH`. A row with no room left below starts a new column. A new card joins its row to the right of everything in it, is snapped to the grid, kept in the world and clear of windows and other cards, and is never placed under a card still being written. A card placed once keeps its place, unless a card above it grows into it, when it moves down just enough. A card the student dragged is never moved. A reply still arriving uses a live prefix, and its cards hand their places to the saved reply's keys.
5. **Drawn in the world layer.** Cards, branches and Sylvie's marker sit inside the canvas's one transformed world view, so moving the camera lays nothing out. Cards have no box: her words sit straight on the dot grid, with a quiet grip on each title row (owner, Stage 2). Branches between cards run only across and down, each straight run a thin strip of its own (never one SVG across the world). Their dots slide towards the card she is writing while she works, and stand still with reduced motion. Below the overview zoom, cards show only their titles.
6. **Chrome joins what is there.** A small pill below the top bar says what she is doing, with quiet word buttons: Stop (which keeps what she has written), Following/Follow and Window. The ask bar sits in the Command Center's shelf: beside the tools on their line on a wide screen (the owner's request during Stage 2), above them on a narrower one, and alone along the bottom when the tools stand upright on a side. It never floats as a second bar over the canvas. Both add to the frame's insets, so cards and windows are placed clear of them.
7. **Follow moves the camera, the student wins.** While Follow is on, the camera reveals the card she is writing (`WorkspaceModel.revealArea`, built on `revealRect`), a few times a second at most, and once more when she finishes. Any pan, pinch or wheel by the student turns Follow off.
8. **Every change to the student's data is still a signed proposal.** A proposal shows as a card with Apply and Not now, confirmed through the same single-use token as her window.

## Consequences

- Positions do not follow the student to another device. The conversation does.
- Only the most recent six turns go on the canvas (about 42 cards at the most); the window has the whole conversation.
- Copy is offered only where a clipboard exists (the web build and the desktop app).
- Measured on the Mac with 42 cards: panning keeps the same frame times as an empty canvas (p95 about 17 ms). The tablet is measured in Stage 6.

## Stage 3 addendum (15 November 2026)

9. **Steps and questions are display, never authority.** On the canvas she may show steps and end a turn on a question through the chat route's opt-in `surface: "canvas"` (`lib/ai/sylvie/canvas-tools.ts`). These tools change nothing and are not mutation tools; every change to data is still a signed proposal. A question ends her turn, as a proposal does, and the student's tap or words are sent as the next message with `answering`.
10. **What she showed is kept with her words, not in a new column.** The stored reply ends with fenced `sylf-trail` and `sylf-question` JSON trailers, which the backend read takes off her words (`readSylvieTrailers`) and the website hides. A reloaded thread draws the same step and question cards; the answer is kept under its question.
11. **Steps hang in a column under the question** (`FlowCard.below` in `layoutThread`); the row still reads on from the question to her answer and cards, and her question card ends the row. A step claims its place in the column even when the next turn is already on the canvas: that turn is pushed down rather than jumped over. Branches run down the column and on from its foot to the next turn.


## Stage 4 addendum (15 November 2026)

12. **She sees only what the student shares, when they send.** Consent is asked once and kept on the device (`sylf.sylvie.workspace-consent.v1`, owner Q2); a window can be hidden from her (`hiddenFromSylvie` in its tool state), and the "Sylvie can see" line above her ask bar always says what is shared. The `workspace` payload is built at the moment a canvas turn is sent (`sylvie-context.ts`), never without "yes", never with a hidden window, and inside fixed bounds; the server bounds it again and puts it into that turn's prompt as untrusted reference data (`lib/ai/sylvie/workspace-context.ts`). It is never stored with the conversation.
13. **Her actions on the student's windows are display only.** `openWindow` brings forward the calculator, timer or resources, or a note or PDF the turn shared; the app checks it again before acting. A card she writes `near=window:<id>` is placed beside that window (`FlowCard.beside`), level with its top.
14. **Notes are written by BlockNote, on the student's press.** "Keep as note" makes a new note whose starting blocks (`CreateOptions.starter`) BlockNote writes when it opens, as typed templates are; "Add to my note" appends at the end of an open note only after Apply, through that note's own editor. Neither is a server mutation, and nothing writes a note from a model event.

## Stage 5 addendum (15 November 2026)

15. **She searches the web whenever it helps, and shows what she read.** On the canvas only she has two read tools on the Planner's research stack (`lib/ai/sylvie/canvas-research.ts`): `searchWeb` through the configured search provider and `readWebPage` through the Planner's fetcher and its address guard. She may read only a page her searches returned in that reply, a link the student wrote, or a page she found earlier in the conversation, so no text she reads can send her to an address of its choosing. Pages and results are untrusted reference data; a search or page that fails or runs out of time fails her step with a reason, never the turn (owner, Q4).
16. **What she found is kept with her words.** `source` events while she works and a `sylf-sources` trailer in the stored reply, bounded like her steps; the website hides it. A step's pages sit on a source card to its right, level with it (`FlowCard.after`); a card that comes after them reads on to their right at the top of the row, so a turn reads question, steps and their sources, then her words. A taller source card takes the next step down with it. No image or favicon of a page is ever fetched on the device: a page is shown by its site's initial, and its link opens only when pressed.
17. **A canvas reply never carries a Markdown image.** Her images are stored as links, because the website loads images without a click (the security review's finding 1).
