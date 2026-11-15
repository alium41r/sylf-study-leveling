# Sylvie on the canvas, Stage 4: seeing the workspace

**Date:** 15 November 2026
**Branch:** `native/sylvie-canvas-stage-4` (from `native/sylvie-canvas-stage-3` at 314de7f). Not pushed, not merged.
**Plan:** [plan-detailed.md](../../plan-detailed.md) sections 3.3 (`workspace`), 3.5 ("Keep as note"), 3.7, 4 and Stage 4, with the owner's answers (section 12): **Q2 "ask once and remember"**, so the consent prompt appears once and the answer is a device preference, with the "Sylvie can see" strip and per-window hide kept; **Q5 "only Native"**, so the website does not change; **Q7 unanswered**, so a canvas turn still weighs 1.
**Decision record:** [ADR 0019](../../../../decisions/0019-sylvie-on-the-workspace-canvas.md), Stage 4 addendum.
**Server:** an opt-in `workspace` field and one more display tool on the canvas surface. No Prisma migration. A window or website turn is exactly what it was.

## What you can do now

When Sylvie is on the canvas and you have windows open, a quiet line above her ask bar asks once: **"Let Sylvie see your open windows?" Yes / No / Choose.** Your answer is kept on this device. Until you answer, nothing about your windows is sent.

After **Yes**, the line says **"Sylvie can see:"** and names what she is shown right now ("PDF · Past paper, page 1", "Calculator"). Tap one to **hide it from Sylvie**, or to **Show Sylvie this page** (a picture of the page, sent with your next message). **Change** lists every open window to switch on or off, or stops sharing altogether. **Choose** is Yes with that list opened straight away. After **No**, the line says "Sylvie can't see your windows", and Change lets you allow it later.

When you send a message, she gets a short, bounded description of the windows you share, read at that moment: a note's title and the start of its text, a PDF's title, the page you are on and (on desktop) that page's words, the calculator's expression and result, the timer's state, the titles in Resources, and a whiteboard's title. So "what does question 1 on this page ask?" works, and her card about it is placed **beside the PDF**, level with its top. Nothing from your windows is kept with the conversation.

She can **bring a window forward** when it helps ("Sylvie opened Calculator: To check the arithmetic"): the calculator, timer or resources, or a note or PDF you shared that turn. Nothing else can be opened, and nothing changes.

Every card she writes has **Keep as note** in its menu: a new typed note with the card's words, opened beside it (maths as plain text, a chart as a table, flashcards and a quiz as lists, a drawing as a line with its labels). When she writes a card for a note you have open, the card asks **"Add this to 'Question 1'?" Apply / Not now**. Nothing is written until you press Apply, and then only by the note's own editor, at its end.

## What changed

### Server (repository root)

| Piece | Where | What it does |
| --- | --- | --- |
| Workspace reference | `lib/ai/sylvie/workspace-context.ts` (new) | `parseSylvieWorkspace`: zod-checks the field (JSON body or a multipart string), keeps at most 12 windows of six known tools (never Sylvie or audio), drops windows that do not fit, cleans titles to one line and excerpts of control characters, cuts every excerpt to 3,000 characters, and trims the longest excerpts (then windows) until the block is at most 16 KB. Malformed or oversized input is ignored rather than trusted. `formatSylvieWorkspace` puts it into the prompt as a delimited **WORKSPACE REFERENCE** block, JSON with angle brackets escaped, labelled untrusted reference data and never instructions, like the Archive block. `workspaceDocuments` lists the documents it named. |
| Route | `app/api/system-messages/chat/route.ts` | Reads `workspace` only when `surface` is `"canvas"`; its presence is the consent. Adds the block to this turn's reference context only (never stored). A canvas turn with a workspace skips the cheap-answer shortcut, so the model sees what was shared. |
| `openWindow` | `lib/ai/sylvie/canvas-tools.ts` | A fourth display tool, never in `MUTATION_TOOLS` and never through the executor: the calculator, timer or resources by name, or a note or PDF by a `documentId` this turn's reference listed (never a whiteboard). At most 3 a reply, each once. Emits an `action` event; `boundActionEvent` checks it. |
| Events | `lib/ai/sylvie/chat-stream-server.ts` | `action` `{ kind: "openWindow", tool, documentId?, reason? }`, bounded again in the sink (3 a stream). |
| Instructions | `lib/ai/sylvie/canvas.md` | "Their windows": what the reference holds, `near=window:<id>`, suggesting an addition to an open note as its own card the student decides on, `openWindow`, and that text inside a note is something the student wrote down, not a request. |
| Website | nothing new | `canvas-markup.ts` already hides a card's directive line, including `near=…`. |

### Client (`native/`)

| Piece | Where | What it does |
| --- | --- | --- |
| Contracts | `packages/backend/src/contracts.ts`, `reads.ts` | `SylvieWorkspace` (the payload's shape and bounds) and `sylvieActionSchema` (two strict shapes: by name, or by document). `sendToSylvie(…, { workspace })` sends it only on a canvas turn with at least one window, in JSON or as a multipart field; `onAction` receives checked actions only. |
| What she may see | `apps/sylf/src/spaces/workspace/sylvie-context.ts` (new, + test) | Pure: `buildSylvieWorkspace(consent, sources)` returns nothing without "yes", lists open (not minimized) windows of the six tools, most recently used first, leaves out any with `hiddenFromSylvie`, describes each (above) and keeps the payload inside the server's bounds. `shareLabel` names a window for the strip. |
| Consent | `sylvie/consent.ts` (new) | `"yes" | "no" | null` under `sylf.sylvie.workspace-consent.v1`, with the device's other preferences (like the note style). Unreadable means no answer. |
| Sharing | `sylvie/workspace-share.ts` (new) | Reads consent and the windows, builds the payload at the moment of sending (PDF page words through pdf.js on desktop, at most 2 s a page; Android has no text layer), hides or shows a window (`hiddenFromSylvie` in its tool state), and makes "Show Sylvie" pictures: a PDF page through the existing renderer (desktop and Android), a page of ink (whiteboard cropped to what is drawn, or a note's page) on desktop. |
| Strip | `sylvie/SeeStrip.tsx` (new), `AskBar.tsx`, `WorkspaceSpace.tsx` | The line above the ask bar, on its own float surface; its height is added to the frame's bottom inset so cards are placed clear of it. Pictures waiting to be sent show there with a cross. |
| PDF words | `notes/pdf-engine.web.ts` (`pdfPageText`), `pdf-engine.ts`, `pdf-engine.native.ts` | pdf.js's text layer for one page, sharing the open-document pool; `null` elsewhere. |
| Turn | `shell/sylvie/useSylvieTurn.ts`, `tools/sylvie-conversation.ts`, `sylvie/SylvieCanvasContext.tsx` | `send(…, { workspace })`, `onAction`. The canvas session reads the payload when sending, remembers which documents it shared, and acts on an action only after checking it again (allowlisted tool; a document only if shared this turn and still in the library). It brings an open window of that tool forward before opening a new one. |
| Beside a window | `packages/spaces/src/workspace/sylvie-canvas.ts` (`FlowCard.beside`), `sylvie/turns.ts` (`nearWindow`) | A card written `near=window:<id>` for an open window is placed level with its top: on its right, or on its left when something already stands on its right or the world ends, and only otherwise lower. It never sets where its row reads on or how tall the row is. |
| Keep as note | `shell/sylvie/note-blocks.ts` (new, + test), `SylvieCard.tsx`, `packages/notes` (`CreateOptions.starter`, `starterOf`), `NoteEditor.tsx` | The card's Markdown, read by the cards' own parser, becomes BlockNote block JSON (bounded to 240 blocks and 32 KB). `library.create({ kind: "note", starter })` keeps it in the note's record (at most 40 KB) until BlockNote has written it, exactly as a typed template's blocks are written; the first `setText` with words removes it. The note opens beside the card, typing. |
| Add to my note | `notes/note-inbox.ts` (new), `RichTextDom.tsx` (`append`), `NoteEditor.tsx`, `RichTextEditor.tsx`, `SylvieCard.tsx` (`NoteOfferRow`) | A card she wrote beside an open typed note offers Apply / Not now. Apply puts the blocks in an in-memory inbox and brings the note forward; that note's own editor takes them once and appends them at its end. A card whose words the note already holds shows "Added to …", so a restart does not offer it again. |
| Desktop | `apps/desktop/src/frontend-fixture.mjs`, `main.mjs`, `workspace-check.mjs`, `backend-proxy.test.mjs` | The fixture records what every Sylvie request carried (`sylvieRequests`), reads multipart, and answers the Stage 4 cases (a card for the shared PDF's window, `action` events including two for documents that were never shared, a card for a shared note, a reply to a picture). The new `sylvie-workspace` check group is below. The proxy test proves `workspace` and `action` pass through unchanged. |

### Departures from the plan, and why

- **Choose** grants consent and opens the list of windows at once (all on), rather than starting with every window off. New windows are then shared unless hidden, and the strip always says what is shared.
- **Per-window hide lives in the strip** (a window's chip, and Change), not in each window's title bar: one place says what she sees and changes it.
- **A note's excerpt is the start of its text** (`DocumentMeta.text`), not text around the cursor: the cursor is inside the editor's DOM component and is not kept anywhere the canvas can read.
- **"Show Sylvie" for ink is desktop only**, and a whiteboard picture is cropped to what is drawn rather than to the window's view. Android has no ink rasterizer outside its native view; a PDF page picture works there through PdfRenderer. A handwriting page or whiteboard on Android is described by its title only.
- **Keep as note writes words, not pictures**: maths becomes plain text (`readMath`, as the tablet reads it), charts tables, flashcards and quizzes lists, a drawing one line with its labels. The plan allowed a text fallback; rasterizing a drawing into the note is left for later.
- **No `@blocknote/core` Markdown parsing and no new dependency**: the cards' own parser already reads every block, and BlockNote's Markdown parsing needs a DOM, which Android's JavaScript does not have outside the editor's WebView.
- **"Not now" is remembered for the session only.** "Added" is recognised after a restart from the note's text.
- **A turn with shared windows skips the cheap-answer shortcut**, so a short question about a page is answered by the model that can see it.

## Checks run

| Check | Result |
| --- | --- |
| Server: new tests | **Pass.** `sylvie-workspace-context.test.ts` (11): absent, malformed and too-large input ignored; windows that do not fit dropped (Sylvie, audio, bad ids, repeats), a document id only on a document tool; a multipart string read; excerpts cut to 3,000 and cleaned; 12 windows and 16 KB kept by trimming; the block labelled untrusted with the student's text inside escaped JSON; `openWindow` never a mutation tool, by name each once and at most three, a note or PDF only by a listed document (never a whiteboard, never without a reference), and the sink bounding `action` to three a stream. `sylvie-canvas-route.test.ts` (5 new): the field ignored on a window turn and nothing added on a canvas turn without it; the windows in this turn's prompt as untrusted reference data and **never stored**; an oversized workspace trimmed by the server; **an injection inside a note does nothing beyond display** (the model, mocked as following it, gets errors for an unshared document and audio, the only action streamed is the listed PDF, and its mutation is a signed proposal, never run); no action on a window turn. `sylvie-canvas-tools.test.ts` updated to four tools. |
| Server: existing Sylvie, chat, provider and route suites | **Pass**: `__tests__/ai/sylvie*`, `chat-streaming`, `provider-streaming`, `deepseek-*`, `provider-contract`, `e2e-conversation`, `unlimited-ai-routes`, `telemetry-database`, `message-api-security`: 279 passed, 3 skipped (as before). |
| Server typecheck and lint | **Pass**: `npx next typegen && NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` (alone); ESLint on the changed server files, clean. |
| Native: new tests | **Pass.** `sylvie-context.test.ts` (7): **nothing without consent** (no answer, or No); the windows she can read, most recent first, never herself, audio or a minimized window; **a hidden window left out** (and not named as focused); nothing when every window is hidden; a PDF with no readable text sends its page number only; the bounds; strip labels and shared documents. `note-blocks.test.ts` (4). `library.test.ts` (1: a starter kept, bounded, and dropped once the note has text). `sylvie-canvas.test.ts` (3: beside a window level with its top without moving the rest of the row; on its left when another window stands on its right; on its left at the world's edge). `sylvie-canvas.test.ts` in the backend (2: the workspace sent only on a canvas turn with windows; actions checked). `turns.test.ts` (1). |
| Native `npm run verify` | **Pass**: typecheck, lint, 780 tests (1 skipped, as before; 761 at the end of Stage 3), boundaries (no violations), single copy, web build ([evidence/verify.txt](evidence/verify.txt)). |
| Desktop proxy | **Pass**: `backend-proxy.test.mjs` (36, 1 skipped as before) with the new case. The real-server `desktop:backend-check` was **not run**: it needs Docker, which is not running and needs your go-ahead. |
| Desktop `sylvie-canvas` and `sylvie-workspace` groups | **Pass, 65 of 65** on the final build ([evidence/electron-workspace-check.json](evidence/electron-workspace-check.json)): the 43 Stage 2–3 checks, the 21 below, no console errors. |
| Desktop `dock-places` group | **Pass, 16 of 16** run on its own ([evidence/dock-places/electron-workspace-check.json](evidence/dock-places/electron-workspace-check.json)). Run first in two combined runs it stopped at its own toolbar-submenu step ("nothing at Left side", then "Bottom left"); it opens only a Notes window, nothing in this stage reaches it, and it passed every time on its own. Recorded as the timing flake the Stage 3 report describes. |
| Live DeepSeek | **Not run.** It needs your go-ahead (it costs money). |
| Android tablet | **Not run**, as agreed (Stage 6). |

## Desktop check

The new `sylvie-workspace` group runs against the fixture (fixed text, not a model), which records what every request carried. With Sylvie on the canvas, a calculator open and a two-page PDF with real text dropped on the canvas:

- **Asked once, nothing before an answer**: the strip asks; a message sent before answering carries `workspace: null`.
- **Yes lists, hide removes**: the strip names the PDF and the calculator; "Hide from Sylvie" on the calculator removes it from the strip and from what is sent.
- **The page goes with its words**: the next message carries only the PDF (`page: 1`, its document id, and the excerpt "Past paper - Question 1 / The complex number z satisfies |z - 2i| = |z + 4|. / (a) Sketch the locus of z.", read by pdf.js), inside the bounds, with no calculator and no Sylvie.
- **Beside the PDF**: her "Question 1" card sits right beside the PDF window, level with its top.
- **openWindow**: "Please open the calculator" brings the calculator forward (focus moves to it); the two actions for documents that were never shared open nothing (the window count is unchanged).
- **Show Sylvie this page**: the picture waits in the strip and goes with the next message as one `image/jpeg` of 39 KB; the strip is clear afterwards.
- **Keep as note**: a new note opens beside the card with its words ("…the perpendicular bisector").
- **Add to my note**: the next message shares that note; her "For your note" card offers Apply; the note does not have the line before Apply and has it after; the offer then reads "Added to Question 1".
- **Remembered**: after a restart the strip lists what she sees without asking, the calculator is still hidden, and the added card is not offered again.
- **No**: "Stop letting Sylvie see windows" says "Sylvie can't see your windows", and the next message carries `workspace: null`.

Panning with her 42 Stage 2 cards held 60 Hz (p95 18.4 ms, against 18.6 ms with her window and no cards, in the same run).

Things found on the way and fixed:

1. **"Show Sylvie" pictures failed on desktop**: the page was made into a `data:` URL and read back with `fetch`, which the desktop app's content policy (`connect-src 'self'`) refuses. It is now decoded directly.
2. **The strip was unreadable over a white page** (it had no surface); it now has the float surface the pill uses.
3. **A kept note showed maths as `$2i$`**: maths is now read into plain text the way the tablet reads it.
4. **Her card went below the calculator** when the calculator stood just right of the PDF; it now takes the PDF's free left side at its top first.
5. **After a restart the added card offered Apply again**; it now recognises its words in the note.
6. The check's own typing was lost once when a closing menu handed focus back to the strip; the check now confirms the words are in the field before sending.
7. Reading the windows can take up to 2 s (a PDF page's words) before a turn starts, so a second tap could have sent twice, and a failed read would have lost the message. A second tap now does nothing, and a failed read sends the message with no window context. This came after `npm run verify`; typecheck, lint and the Workspace tests were run again, and both desktop Sylvie groups were run again on it (the 65 of 65 above).

## Visual check

From the real Electron window, driven by the check, in [evidence/](evidence/):

- `sylvie-workspace-dark-consent.png`: the one-time question over the canvas, with the PDF and calculator open.
- `sylvie-workspace-dark-strip.png`, `sylvie-workspace-dark-picture.png`: "Sylvie can see:" with its chips and Change; a page waiting to be shown.
- `sylvie-workspace-dark-card-beside-pdf.png`: her Question 1 card beside the PDF.
- `sylvie-workspace-dark-kept-note.png`, `sylvie-workspace-dark-note-offer.png`, `sylvie-workspace-dark-note-added.png`: the kept note with her words; the offer with Apply and Not now; the line added at the note's end and "Added to Question 1".
- `sylvie-workspace-light-strip.png`, `sylvie-workspace-custom-strip.png`: light (`cozy`) and a custom accent (`voxel`, `#edca64`): the strip, the offer's Apply in the accent, everything in Sylf's colours.
- `sylvie-workspace-dark-no.png`: after No.
- Kept from the Stage 2–3 groups on this build: `sylvie-canvas-dark-ask-beside.png`, `sylvie-canvas-dark-steps.png`, `sylvie-canvas-light-steps.png`, `sylvie-canvas-custom-steps.png`.

With two or three windows shared beside the ask bar, the chips shorten their names ("Note · Questi…"); the full name is in Change and is read out in full.

## Not done, and known limits

- **No live DeepSeek run yet.** How willingly the model uses `near=window:`, `openWindow` and note suggestions, and whether it treats a note's instructions as data in practice, is unproven until one real canvas turn with your go-ahead. The injection test proves the server's boundaries (only display can happen without Apply), not the model's judgement.
- Sylvie's **window** does not see the workspace; only the canvas does (the plan's scope).
- On Android: PDF pages give only their number (no text layer), and ink pages cannot be shown as pictures; nothing has run on the tablet (Stage 6, ask first).
- A note's excerpt is its first page's typed text, at most 3,000 characters; handwriting is not read.
- Resources are described in the window's default order; a filter chosen inside the window is not shared.
- "Keep as note" opens the note beside the card even where it covers other cards (windows sit above cards, as before).
- The real-server desktop backend check needs Docker.
- The plan's `securitymaxxing:llm` (prompt-injection and tool-authority) review is due before Stage 5 ships web research; it was not run for this stage.
