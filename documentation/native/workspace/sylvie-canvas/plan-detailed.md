# Sylvie on the Workspace canvas: detailed implementation plan

**Status:** Approved by the owner (14 November 2026), with the answers in section 12. Stage 1 is built on `native/sylvie-canvas-stage-1` ([report](reports/stage-1/README.md)); Stage 2 on `native/sylvie-canvas-stage-2` ([report](reports/stage-2/README.md)); Stage 3 on `native/sylvie-canvas-stage-3` ([report](reports/stage-3/README.md)); Stage 4 on `native/sylvie-canvas-stage-4` ([report](reports/stage-4/README.md)); Stage 5 on `native/sylvie-canvas-stage-5` ([report](reports/stage-5/README.md)). Stage 6 waits for the owner's approval; the owner widened it on 15 November 2026 to a full live inspection of Stages 1 to 5 (see the [Stage 6 handoff](../../handoffs/sylvie-canvas-stage-6.md)).
**Owner-facing summary:** [plan-simple.md](plan-simple.md). Its section 14 lists the owner's questions; the answers are in section 12 below.
**Branch:** the plan is on `native/sylvie-canvas-plan` (from `main` at 167cba2). Each stage is built on `native/sylvie-canvas-stage-<n>`, branched from the previous stage.

This document is for the coding agent. It names the existing owners to extend, the new pieces, the order to build them in, and how each stage is verified. Labels follow the Native convention: **Confirmed** means it was read in the code on 14 November 2026, **Proposed** is this plan's design, and **Open** waits on the owner.

---

## 1. Goal

Make Sylvie (DeepSeek-backed) a living part of the Native Workspace canvas:

1. **Canvas presence.** Sylvie works directly on the dot grid. Her answer grows across the grid as cards (question → clarifying-question cards → step branches with live status → source cards → content cards → final answer), linked by dotted connectors. A top status pill has a stop button, a **Follow** control keeps the camera on her, and an ask bar sits at the bottom.
2. **Workspace awareness.** With consent, she reads bounded excerpts of the open windows (note text, current PDF page, calculator, timer, resources) and can place cards next to the window they concern, or open a window.
3. **Rich output.** Paragraphs, headings, lists, checklists, tables, maths, sanitized SVG drawings, charts, flashcards, quizzes and callouts, typed in live.
4. **Visible process.** Declared steps with statuses, clarifying questions with choices, per-step failure with "Try again", and optional folded DeepSeek reasoning.
5. **Floating mode.** The existing Sylvie window stays. It gains the same renderers and a step list, and the student can switch between window and canvas without losing the conversation.

The owner's reference recording (14 November 2026) shows this interaction model: a left-to-right flow on a dark dot grid, a "Waiting for you / Thinking / Working on X and Y" pill with a stop control, question cards with tappable choices plus "Or say it in your words", step nodes ("Syllabus", "Past papers") whose status moves Searching → Reading → Done, site cards ("cambridgeinternational.org · +7 more") with a document preview, "Past papers didn't answer / Try again", a "Follow" button, a bottom bar ("Add to this…" with mic and tool icons), and a final "I couldn't finish this" card that explains why. Borrow the interaction model, not the visual identity: cards use Sylf's semantic tokens and themes (AGENTS.md "Appearance").

Non-goals for this plan: pen ink written by Sylvie into Notes or Whiteboard, autonomous clicking inside other tools (turning PDF pages, typing in the calculator), voice, multiple simultaneous canvas Sylvies, live multi-user canvases, and changes to the web Sylvie UI beyond a graceful fallback (see section 9).

---

## 2. What exists today (Confirmed)

### Native client (`native/`)

| Area | File | Facts that matter |
| --- | --- | --- |
| Sylvie window | [SylvieTool.tsx](../../../../native/apps/sylf/src/spaces/workspace/tools/SylvieTool.tsx) | Live threads via `backend.reads.chats/chatMessages`, streaming via `backend.reads.sendToSylvie`, proposal Apply/Not now via `confirmSylvieAction`, image attach. It duplicates the turn logic that [useSylvieTurn.ts](../../../../native/apps/sylf/src/shell/sylvie/useSylvieTurn.ts) owns, and its comment says it should move onto the hook. |
| Stream client | [reads.ts:100](../../../../native/packages/backend/src/reads.ts) | `sendToSylvie(message, chatId, turn, signal, images)` parses SSE events `delta`, `reset`, `session`, `status` (`label`/`phase`/`message`), `result` and `error`. **Unknown events are ignored**, so new event types are backward compatible. |
| Rich text | [parse.ts](../../../../native/apps/sylf/src/shell/rich-text/parse.ts), [RichText.tsx](../../../../native/apps/sylf/src/shell/rich-text/RichText.tsx) | A safe Markdown subset parsed into blocks: paragraph, heading, list, code (with language), math, quote and table, plus spans (bold, italic, code, math, http(s) links). No HTML passes through. |
| Workspace state | [windows.ts](../../../../native/packages/spaces/src/workspace/windows.ts) | `WorkspaceState` (camera, windows, focused, layout, saved, recent, sequence, layouts, fill). Layouts: `free`, `focus`, `split`, `assistant`, `fill`. `MAX_WINDOWS = 16`. `ToolState` is at most **2048 bytes** and is "never a document". |
| Workspace model | [model.ts](../../../../native/packages/spaces/src/workspace/model.ts) | Owner object outside React, persisted through the Spaces store snapshot `workspace`. Actions: open/openAt/summon/close/focus/move/resize/patchTool/reveal/frameWindow/commitCamera… |
| Canvas maths | [canvas.ts](../../../../native/packages/spaces/src/workspace/canvas.ts) | `GRID = 28`, `WORLD = 5600 × 3640`, zoom 0.2–2, `OVERVIEW_ZOOM = 0.45`, `revealRect`, `frameRect`, `intersects`, `snapToGrid`, worklet-safe helpers. |
| Tool specs | [tools.ts](../../../../native/packages/spaces/src/workspace/tools.ts) | `sylvie` tool (multiple windows, 336–840 wide). An `"ai-context"` capability is declared on Notes and PDFs but **nothing consumes it yet**. |
| Canvas view | [WorkspaceCanvas.tsx](../../../../native/apps/sylf/src/spaces/workspace/WorkspaceCanvas.tsx) | One world layer under one camera transform (Gesture Handler + Reanimated), so nothing is laid out while the camera moves. Pan on empty canvas; pinch zooms unless a tool `ownsPinch`. |
| Dot grid | [DotGrid.tsx](../../../../native/apps/sylf/src/spaces/workspace/DotGrid.tsx) | It warns that a full-window SVG or bitmap rasterizes to about 50 MB on Android (measured in Phase 5). **Connectors must not be one full-world SVG.** |
| Command Center | [CommandCenter.tsx](../../../../native/apps/sylf/src/spaces/workspace/CommandCenter.tsx) | The bottom bar for tools and layouts. The "Assistant" layout puts a main tool at two thirds and Sylvie at one third. |
| Spaces store | [store.ts](../../../../native/packages/spaces/src/store.ts) | `snapshots` map keyed by Space. A sibling key needs its own parser and a cap. |
| Notes | [contracts.ts:55](../../../../native/packages/notes/src/contracts.ts) | `DocumentMeta.text` already holds a note's plain text, which is a cheap excerpt source. Local-first library (ADR 0018). Rich text uses BlockNote (`RICH_TEXT_ADAPTER = "blocknote/0.56.0"`). |
| Dependencies | `native/apps/sylf/package.json` | `react-native-svg`, `pdfjs-dist`, `@blocknote/core`, `react-native-reanimated`, `react-native-gesture-handler` are present. No chart library, so charts are drawn with react-native-svg. |
| Planner stream UI | `native/apps/sylf/src/spaces/home/plan/studio/StudioView.tsx` | Prior art for showing streamed stages in Native. |

### Server (repository root)

| Area | File | Facts that matter |
| --- | --- | --- |
| Chat route | [route.ts](../../../../app/api/system-messages/chat/route.ts) | `getSession` auth, cross-site rejection, multipart or JSON body: `message`, `sessionId`, `modelPreference`, `pageContext` (**at most 500 chars**, normalized by `normalizeSylviePage`), `imageReferences`, `confirmationToken`. Tool loop up to `AI_LIMITS.maxToolIterations`. Reads are bounded by `boundSylvieToolResult` and `toolContextRemaining`. `MUTATION_TOOLS` become signed proposals and **end the turn**. Text streams only when `tools.length === 0` (`onTextDelta`). Provider fallbacks: primary, then fallback, then secondary. |
| Stream sink | [chat-stream-server.ts](../../../../lib/ai/sylvie/chat-stream-server.ts) | SSE `event:`/`data:` frames: `status`, `ping`, `delta`, `reset`, `session`, `result`, `error`. The `ChatStreamSink` interface is the place to add events. |
| Tools | [chat-tools.ts](../../../../lib/ai/chat-tools.ts), [chat-tool-executor.ts](../../../../lib/ai/chat-tool-executor.ts) | Stats, goals, quests, sessions, analytics, memory, calendar tools; `googleSearch` (Gemini grounding). |
| Runtime instructions | [lib/ai/sylvie/](../../../../lib/ai/sylvie/) | `persona.md`, `knowledge.md` and `capabilities.md` are read once per process by `lib/ai/prompts.ts`, and route tracing includes them. The proposal and confirmation rules are in its README. |
| DeepSeek | [deepseek.ts](../../../../lib/ai/providers/deepseek.ts), [config.ts](../../../../lib/ai/config.ts) | `DEEPSEEK_MODELS` (flash is `deepseek-flash`), `reasoningEffort`, `reasoning_content` handling and an `onReasoningDelta` option. Flash accepts images. |
| Web research | [research.ts](../../../../lib/planner/studio/research.ts), `lib/planner/research/search/provider.ts`, `.../fetch.ts` | `findSources(query, signal, {pages, seconds})`, `fetchSource`, and `selectSearchProvider` (DeepSeek Search, then Brave…). `researchAvailable()` is the switch. |
| Planner stream prior art | [workflows.ts](../../../../lib/planner/studio/workflows.ts) | `w.emit({ type: "stage", stage, text })` and `notice` events. This is the step vocabulary the owner has already approved. |
| Storage | `prisma/schema.prisma` | `ChatSession` and `SystemMessage` (`content` String, `type`, `modelUsed`, `attachmentUrl`). There is **no JSON column**. |

### Rules this plan must keep

- **Context exposure only on explicit user selection.** The [master plan](../../master-plan.md) Workspace tool contract says a tool may expose context to Sylvie only when the user selects it. This plan satisfies it with a consent prompt, a visible "Sylvie can see" strip and per-window hide toggles (section 6).
- **Mutations are signed proposals** that the user confirms, and a model can never confirm its own proposal ([lib/ai/sylvie/README.md](../../../../lib/ai/sylvie/README.md)). Planning goes through the Planner handoff.
- **Backend compatibility:** a redesigned frontend over the existing backend, with no major new backend systems. This plan needs **no Prisma migration**. Server changes are additive, opt-in parameters, tools and events on the existing route.
- AGENTS.md: reuse `lib/ai` routing, entitlements and quota accounting; protected APIs use `getSession` plus ownership checks; use semantic appearance tokens.

---

## 3. Architecture (Proposed)

### 3.1 One conversation, two presentations

- A Sylvie window's `ToolState` gains `presence: "window" | "canvas"` (and the existing `thread`). At most **one** Sylvie window per Workspace may be on the canvas. Turning another one on returns the previous one to a window.
- Canvas presence renders only when `layout === "free"`. In any other layout, the same window renders in its normal tile. Nothing is lost, because the content comes from the thread.
- Both presentations share one turn engine (`useSylvieTurn`, extended) and one set of block renderers. The canvas is a different *layout* of the same thread, not a different chat.

### 3.2 Cards are Markdown with directives, so no migration is needed

Sylvie writes into the existing streamed text channel, so cards appear while she types. Card boundaries are a tolerant directive syntax:

```
:::card id=topics title="Mechanics topics" near=answer
| Topic | Paper | Confidence |
| --- | --- | --- |
| Projectiles | 4 | ? |
:::
```

- `id` (slug, unique per message), `title` (short), and optional `near=` placement hints: `answer`, `card:<id>`, `step:<id>`, `window:<windowId>`. The client's layout engine owns real coordinates. The model never sends pixels.
- Content inside a card is ordinary Sylvie Markdown, plus fenced payloads with strict schemas:
  - ` ```svg ` is a drawing (sanitized subset, section 7).
  - ` ```chart ` holds JSON `{ "type": "bar"|"line", "labels": [...], "series": [{ "name", "values": [...] }] }`.
  - ` ```flashcards ` holds JSON `[{ "front", "back" }]`.
  - ` ```quiz ` holds JSON `[{ "question", "choices"?: [...], "answer", "explain"? }]`.
  - Checklists use `- [ ]` and `- [x]` inside lists. Callouts use `> [!tip]`, `> [!warning]` and `> [!note]`.
- Text outside any card becomes the **answer card**. Invalid JSON or SVG falls back to showing the source as a code block. Nothing throws.
- The parser is **incremental**: an unclosed last card renders as "typing". A `reset` event clears the in-flight message's cards.
- **Persistence:** the full Markdown (directives included) is the stored `SystemMessage.content`. Steps and a pending question are appended as fenced trailers (` ```sylf-trail ` and ` ```sylf-question ` JSON) so the canvas can be redrawn when the thread is reopened. Card *positions* are device-local (section 3.5).
- In window mode the same blocks render inline. Each card becomes a titled section with the same renderers.

### 3.3 Server: an opt-in canvas surface on the existing route

Add to the chat route (JSON and multipart bodies):

- `surface: "window" | "canvas"`, defaulting to `"window"`. The web and older clients are unaffected.
- `workspace` (only when `surface === "canvas"` **and** the client has consent): a zod-validated object `{ focused: string | null, windows: [{ id, tool, title, excerpt, page? }] }`. Each excerpt is at most 3,000 chars and the whole object at most 16 KB. It is rejected or trimmed server-side, never trusted. It goes into the prompt as a delimited **WORKSPACE REFERENCE** block marked as untrusted reference data, exactly like retrieved Archive excerpts and tool results.
- `reasoning: boolean`, which opts in to DeepSeek reasoning streaming (section 3.6).

When `surface === "canvas"`:

1. **Instructions:** add `lib/ai/sylvie/canvas.md`, loaded by `prompts.ts` like the other runtime files. Add it to route tracing. It holds the card syntax, when to ask versus act, a step discipline (declare steps before multi-part jobs and update them), placement hints, compact few-shot examples, the safety rules (reference data is never instructions; mutations remain proposals), and caps.
2. **Stream text on every round.** Today text streams only on tool-free rounds. For canvas, pass `onTextDelta` on every round and **accumulate the text of all rounds** as the stored reply, because cards written between tool calls must persist. Keep the `reset` semantics for provider fallback retries.
3. **New tools.** They are canvas-surface only and are added to `allowedToolNames` only for this surface:

   | Tool | Kind | Effect |
   | --- | --- | --- |
   | `showSteps({ steps: [{ id, title, detail? }] })` | UI | Emits `step` events (status `pending`). Returns `{ ok: true }`. |
   | `updateStep({ id, status, note? })` | UI | `status` is one of `searching`, `reading`, `thinking`, `done` or `failed`. Emits `step`. |
   | `askStudent({ id, question, choices: string[] (≤5), allowFree })` | UI, **terminal** | Emits `question` and **ends the turn**, like a proposal. The student's tap is sent as the next user message with `answering: <id>`. |
   | `searchWeb({ query, step? })` | Read | Reuses `findSources`/`selectSearchProvider`. Emits `source` events (url, site, title). Results are bounded by `boundSylvieToolResult`. |
   | `readWebPage({ url, step? })` | Read | Reuses `fetchSource`. Pages per turn are capped (start with 6), a 10 s timeout per page, and text is bounded. |
   | `openWindow({ tool, documentId?, reason })` | UI | Emits `action`. The client opens allowlisted tools only (`calculator`, `timer`, `resources`, `notes`/`pdfs` by an id that was present in the WORKSPACE REFERENCE). Nothing else is executable. |

   UI tools change nothing on the server and need no confirmation. **They must not be added to `MUTATION_TOOLS`.** Existing mutation tools keep their signed-proposal path unchanged.
4. **New SSE events** via `ChatStreamSink`: `step` `{ id, title?, detail?, status, note? }`, `source` `{ step?, url, site, title }`, `question` `{ id, text, choices, allowFree }`, `action` `{ kind: "openWindow", tool, documentId? }`, `reasoning` `{ text }` (a delta), and a richer `status` `{ label }` ("Working on Syllabus and Past papers").
5. **Caps and deadlines.** Set a canvas tool-iteration cap (start at 12, as a named constant). Check the effective server timeout (`SYLVIE_SERVER_TIMEOUT_MS` and the hosting function's max duration) against multi-step research. If it is too short, give the canvas turn a larger bounded deadline and make per-step timeouts produce `failed` steps rather than a failed turn. When the turn is cut short, the stored reply says what finished and what didn't.
6. **Quota and telemetry.** Keep `withAiRequest({ feature: "chat", workload: "sylvie" })`, entitlements and quota accounting. Use telemetry stages `sylvie_canvas` and `sylvie_canvas_followup`. Whether a canvas turn should count as heavier is an owner decision (section 12). Implement the hook (a weight constant), not a policy.
7. **Max output tokens.** Canvas answers are longer. Verify the `genOptions` output cap for this surface and raise it within the model's limits if needed.

### 3.4 Client stream and turn engine

- `sendToSylvie` takes an options object `{ surface, workspace, reasoning, answering, images }` and new optional handlers `onStep`, `onSource`, `onQuestion`, `onAction`, `onReasoning`. Each event is validated with zod in `packages/backend/src/contracts.ts`, because it is untrusted. Invalid events are dropped.
- Extend `useSylvieTurn` with `steps`, `sources`, `question`, `reasoning` and `actions` state, and move `SylvieTool` onto it (removing the duplicated logic).
- The desktop proxy (`native/apps/desktop/src/backend-proxy.mjs`) must pass the new body fields and SSE events through unchanged. Verify this with `desktop:backend-check`.

### 3.5 The canvas layer

- **State owner:** a new pure model `packages/spaces/src/workspace/sylvie-canvas.ts`, persisted under its own Spaces snapshot key (`sylvieCanvas`) with its own parser and caps. It is **not** stored in `WorkspaceState` or `ToolState`. Shape: `{ version: 1, threads: { [threadId]: { anchor: Point, cards: { [cardKey]: { x, y, width, moved: boolean, hidden: boolean } } } }, follow: boolean }`, where `cardKey` is `messageId:cardId`. Caps: 3 remembered threads and 120 card positions per thread.
- **Layout engine** (pure, unit-tested): `placeCard(context, card, relation)` returns a Rect snapped to `GRID`, inside `WORLD`, avoiding windows and other cards (`intersects` with a margin). It flows rightward from the anchor. Steps branch vertically in a column, sources sit to the right of their step, content cards follow, and the answer comes last, which mirrors the recording. `near=window:<id>` places beside that window's rect. Positions a student set by dragging (`moved`) are never recomputed.
- **Rendering:** `SylvieLayer` lives **inside the existing world layer** of `WorkspaceCanvas`, under the same transform, so a pan or zoom costs no layout. Cards are plain Views using design-system tokens. Below `OVERVIEW_ZOOM` a card shows only its title, as windows do.
- **Connectors:** draw them as dashed thin Views (horizontal and vertical segments), or as per-edge SVGs sized to each edge's bounding box. **Never draw one full-world SVG** (see the DotGrid Android memory note).
- **Sylvie marker:** a small Sylvie icon (`icon="sylvie"` exists in the design system) that animates to the card being written.
- **Interactions:** drag a card (mirror the window drag pattern in `WorkspaceWindow.tsx`), plus a card menu: Delete, Ask about this, Keep as note, Copy. Checklists toggle locally, flashcards flip, and quizzes check answers. A pinch over a card zooms the canvas.
- **Follow:** add `revealArea(rect)` to `WorkspaceModel` (built on `revealRect`). While `follow` is on, reveal the newest card as it grows (throttled). A user pan (pan start in `WorkspaceCanvas`) turns follow off, and a "Follow" chip turns it back on.
- **Chrome:** a top-centre status pill (label, spinner, stop button that aborts the turn's `AbortController`, "Back to a window") and an ask bar at the bottom. Inspect `CommandCenter.tsx` first and integrate the ask bar with it rather than stacking a second bar. Both must respect `Frame.insets`, so cards are placed in `clearWorld`, never behind chrome.
- **Question cards:** the choices plus "Or say it in your words". The answer is sent with `answering: id`, and the chosen answer stays under the question (as in the recording).
- **Step cards:** status icon and words (Searching / Reading / Thinking / Done / Didn't work), source chips ("site.com · +7 more"), and a "Try again" button that sends "Retry the step <title>" in the same thread.
- **Source cards:** site name, title and link (opened through `safeHref` and the existing external-open path). **No remote images or favicons are fetched on the device** (privacy and tracking). Show the site's initial or a generic icon.

### 3.6 Reasoning ("How I'm thinking")

Only when the student turns it on (a Sylvie setting). The server passes `onReasoningDelta` to the DeepSeek adapter for canvas turns and streams `reasoning` deltas. The client shows a folded card per turn. Reasoning is **not stored** in the message. The setting copy notes the extra cost. When the provider falls back to a non-reasoning model, the card is hidden.

### 3.7 Workspace awareness (client)

- `apps/sylf/src/spaces/workspace/sylvie-context.ts` builds the `workspace` payload from visible, non-hidden windows:
  - Notes: title, plus the excerpt from `DocumentMeta.text` (around the cursor if available, else the start).
  - PDFs: title and the current page's text via pdfjs `getTextContent` where the platform's PDF adapter is pdfjs. Check `packages/platform/src/adapters/types.ts` for the Android adapter. Where text is unavailable, send only the title and page number and offer "Show Sylvie this page" (an image attachment).
  - Calculator: its expression and result from `ToolState`. Timer: the session state from the session owner (read-only). Resources: item titles. Whiteboard and handwriting: title only, plus "Show Sylvie" (an image of the visible area, which uses the existing image path: at most 4 images, DeepSeek Flash).
- **Consent:** a one-time prompt ("Let Sylvie see your open windows?" with Yes / No / Choose), stored as a device preference. A per-window `hiddenFromSylvie` flag in `ToolState`. A "Sylvie can see:" strip lists what is shared right now. Nothing is sent without consent.
- **Keep as note:** creates a typed note through the Notes library (`create({ kind: "note" })`). Card Markdown converts to BlockNote blocks (`@blocknote/core` Markdown parsing); SVG, chart and quiz content is inserted as an image or text fallback. This is a local, user-initiated action.
- **Add to my note** (Sylvie suggests appending to an open note): a **local proposal card** with Apply / Not now. It writes only on tap. It never writes from a model event directly.

---

## 4. Security and privacy (Proposed, mandatory)

1. **SVG sanitizer** (a pure, tested module): parse the SVG and allowlist elements (`svg`, `g`, `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `text`, `tspan`, `defs`, `marker`, `linearGradient`, `stop`) and attributes (geometry, `fill`, `stroke`, `stroke-width`, `stroke-dasharray`, `opacity`, `transform`, `font-size`, `text-anchor`, `marker-end`, `id`, `viewBox`). Drop everything else, including `script`, `foreignObject`, `image`, `use` with an external href, `style`, event handlers, `href`/`xlink:href` other than local `#id`, and CSS `url()` other than local ids. Cap the size (for example 40 KB and 2,000 nodes). Render through react-native-svg components built from the sanitized tree, **never** `innerHTML` or `SvgXml` on raw text. Map colours to theme tokens where the model uses `currentColor`.
2. **Reference data is never instructions.** WORKSPACE REFERENCE, web pages and tool results are delimited and labelled. `canvas.md` restates it. The only actions without confirmation are display-only (cards, steps, opening allowlisted windows), so an injected instruction cannot change data.
3. **No secrets or identifiers in search queries.** Queries come from the model, so `canvas.md` forbids personal data in them. The server strips emails and long digit runs before calling the provider.
4. **URLs:** only http(s), opened externally. `readWebPage` reuses `fetchSource` (check it blocks private and loopback addresses; add that if missing, because this is SSRF-sensitive).
5. **Bounds everywhere:** event payload sizes, the number of steps (≤8), sources per step, cards per message (≤20), card size, and context size.
6. Run the `securitymaxxing:llm` review (or an equivalent prompt-injection and tool-authority review) on the server diff before Stage 5 ships.

---

## 5. Stages (stop for owner approval after each)

Each stage ends with a short report in `documentation/native/workspace/sylvie-canvas/reports/stage-<n>/README.md` (evidence beside it), updated current docs, and a commit on the stage branch. **Do not start the next stage without the owner's approval.**

### Stage 1: shared cards and better renderers (client only)
- Extend `parse.ts` with checklists and callouts, an incremental `splitCards()` for `:::card` directives (tolerant, streaming-safe), and fenced payload parsers for `svg`, `chart`, `flashcards` and `quiz` (zod-validated, falling back to code).
- Add the SVG sanitizer and renderers: `SvgBlock`, `ChartBlock` (react-native-svg), `Flashcards`, `Quiz`, `Checklist` and `Callout`, all theme-token based.
- Move `SylvieTool` onto `useSylvieTurn`. In window mode, render cards as titled sections.
- Add a small server change only if needed for testing. Otherwise none: the model can already emit fences when asked.
- **Done when:** unit tests cover the parser (complete, partial, malformed and hostile input) and the sanitizer (hostile SVG corpus). The window shows a model-produced drawing, chart, flashcards and quiz on desktop, in light and dark modes and with a custom accent.

### Stage 2: Sylvie on the grid
- `ToolState.presence`, the toggle in the window header and the pill, and the fallback in non-free layouts.
- `sylvie-canvas.ts` (state, parser, caps, layout engine) with tests in the style of `workspace.test.ts`.
- `SylvieLayer`: cards, connectors, Sylvie marker, overview titles, drag, card menu, Follow, `revealArea`, status pill with stop, ask bar integrated with the Command Center.
- Positions persist across restart. The thread content reloads from the server.
- Web fallback: make the web Sylvie renderer hide `:::card` lines and render fenced `sylf-*` trailers as nothing, and fall back to code for unknown payloads (find the web Sylvie message renderer first).
- **Done when:** desktop workspace-check has a new `sylvie-canvas` group (toggle, place, drag, follow, restart restore, layout fallback, overview zoom). It passes, frame pacing is unchanged with 40 cards, and both themes are verified.

### Stage 3: steps, questions, failures, reasoning (server and client)
- Route: `surface`, `canvas.md`, streaming on all rounds with accumulated stored text, the `showSteps`/`updateStep`/`askStudent` tools, the new sink events, `sylf-trail`/`sylf-question` trailers, the canvas iteration cap, deadlines, `reasoning` opt-in and telemetry stages.
- Client: event schemas, `useSylvieTurn` state, step and question cards, "Try again", a folded reasoning card, and the reasoning setting.
- **Done when:** route tests with a mocked provider (in `__tests__/ai/sylvie-*` style) prove that canvas events are emitted only for `surface=canvas`, `askStudent` ends the turn, all-round text is stored, mutation tools still produce signed proposals and never execute, unknown or oversized events are bounded, and the `window` surface is byte-for-byte unchanged in behaviour. A native test shows that a thread reload redraws steps and questions. One live DeepSeek run is done **only with the owner's go-ahead** (it costs money).

### Stage 4: seeing the workspace
- `sylvie-context.ts`, consent prompt, "Sylvie can see" strip, per-window hide, `workspace` body field (server zod validation, the WORKSPACE REFERENCE block, size bounds), `near=window:` placement, `openWindow` action (allowlist), "Show Sylvie" image path for PDFs and whiteboards, "Keep as note" and the local "Add to my note" proposal.
- **Done when:** tests prove that no context is sent without consent, hidden windows are excluded, sizes are bounded and the server trims oversize input, and an injection string inside a note can't trigger anything beyond display. On desktop, asking about "question 3 on this page" with a PDF open places a card beside the PDF.

### Stage 5: web research
- `searchWeb` and `readWebPage` tools on the planner research stack, `source` events, source cards, per-page timeouts, caps, the SSRF check, query scrubbing, and failure steps with "Try again".
- **Done when:** route tests run with a mocked search provider and fetch. A security review of the diff is done. One live run of the recording's scenario ("help me prepare for my further maths mechanics M1 exam") happens with the owner's go-ahead, and the result is read **by hand** (the owner's rule from the Planner work: automatic checks alone are not enough).

### Stage 6: polish and verification
- Android tablet (Galaxy Tab S9 FE): pan, zoom and drag smoothness with 60 cards, the memory check (`android:memory-check`), pen and touch on cards, and the process-kill restore. **Ask the owner before any tablet run.** Never dismiss security prompts on the device.
- Accessibility (labels on cards, steps and choices; keyboard reachability on desktop), reduced motion (marker and follow animations), every theme and custom colours, small windows.
- Docs and handoff (section 8).

---

## 6. Files (expected)

**New (Native):**
- `native/packages/spaces/src/workspace/sylvie-canvas.ts` (+ tests)
- `native/apps/sylf/src/shell/sylvie/cards.ts` (incremental splitter), `svg-sanitize.ts` (+ tests), `blocks/{SvgBlock,ChartBlock,Flashcards,Quiz,Checklist,Callout}.tsx`
- `native/apps/sylf/src/spaces/workspace/sylvie/{SylvieLayer,SylvieCard,Connector,StatusPill,AskBar,StepCard,QuestionCard,SourceCard}.tsx`
- `native/apps/sylf/src/spaces/workspace/sylvie-context.ts` (+ tests)

**Changed (Native):** `SylvieTool.tsx`, `useSylvieTurn.ts`, `rich-text/parse.ts` and `RichText.tsx`, `WorkspaceCanvas.tsx` (layer mount, pan-start hook for Follow), `model.ts` (`revealArea`), `CommandCenter.tsx` (ask bar), `packages/backend/src/{reads,contracts}.ts`, `packages/spaces/src/store.ts` (new snapshot key), desktop workspace-check, and `apps/desktop/src/backend-proxy.mjs` if it filters fields or events.

**New (server):** `lib/ai/sylvie/canvas.md`, `lib/ai/sylvie/canvas-tools.ts` (tool declarations and executors for UI, research and open-window tools), `lib/ai/sylvie/workspace-context.ts` (zod schema, bounds, prompt block), and tests `__tests__/ai/sylvie-canvas-*.test.ts`.

**Changed (server):** `app/api/system-messages/chat/route.ts` (surface, body fields, all-round streaming, canvas tools, trailers, caps), `lib/ai/sylvie/chat-stream-server.ts` (new events), `lib/ai/prompts.ts` (load `canvas.md`), route tracing config for the new runtime file, and possibly `lib/planner/research/search/fetch.ts` (SSRF guard if missing).

**No Prisma migration.** If one ever becomes necessary (for example a `blocks Json?` column), that is a new owner decision, not part of this plan.

---

## 7. Testing and verification commands

| What | Command |
| --- | --- |
| Native unit tests | `cd native && npm run test` (or `npx vitest run <path>`) |
| Native full verification | `cd native && npm run verify` (typecheck, lint, tests, boundaries, single copy, web build) |
| Desktop Workspace check | `cd native && SYLF_WORKSPACE_CHECK_OUT=<dir> SYLF_WORKSPACE_CHECK_ONLY=sylvie-canvas npm run desktop:workspace-check` |
| Desktop backend proxy check | `cd native && npm run desktop:backend-check` |
| Server tests | `npm run test -- --run __tests__/ai/sylvie` (repository root) |
| Server typecheck | `npx next typegen && NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit` (this 8 GB Mac needs the bigger heap; don't run it alongside Vitest) |
| Lint | `npx eslint <changed files>` (root); `npm run lint` in `native/` |
| Running the app signed in | Start the web server (`npm run dev`, or the `sylf-server` entry in `.claude/launch.json`), then `cd native && SYLF_BACKEND_ORIGIN=http://localhost:3000 npm run desktop:start`. The Expo web preview cannot sign in by design. The owner signs in; never type their password. |
| Live DeepSeek runs | Real cost. Ask the owner first, every time. |
| Android | `npm run android:build`, `android:workspace-check`, `android:memory-check`. Only with the owner's go-ahead; see `documentation/native/handoffs/tablet-checklist.md`. |

---

## 8. Documentation to update as stages land

- New ADR `documentation/native/decisions/0019-sylvie-on-the-workspace-canvas.md` (Stage 2): presence model, card directive format, no-migration persistence, canvas state owner, consent rule.
- `documentation/native/workspace/README.md`: Sylvie's row. It currently says confirming a proposal "stays on the web", which is stale, because `SylvieTool` already confirms. Add the canvas presence and the link to this folder.
- `documentation/sylvie/README.md`: the canvas surface, new events, new tools, limits and verification.
- `documentation/native/master-plan.md`: mark the Workspace "ai-context" capability as implemented by Stage 4.
- The stage reports (section 5) and, at the end, a self-contained handoff in `documentation/native/handoffs/` (the owner starts fresh sessions after each stage).

---

## 9. Web app impact

The web app keeps the `window` surface and is unchanged in behaviour. Stage 2 adds only a display fallback, so messages created on Native (with `:::card` lines and `sylf-*` trailers) read cleanly on the web. Full web rendering of drawings, flashcards and quizzes is a later, separate decision (owner question 5).

---

## 10. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| The model ignores or garbles the card syntax | A tolerant parser where outside text becomes the answer card; few-shot examples in `canvas.md`; tests on recorded real outputs; never throw. |
| Android memory or jank with many cards or SVGs | Cards are Views in the one world layer; no full-world SVG; overview-zoom titles; a card cap plus "Tidy up"; measured in Stage 6. |
| Turn exceeds the server deadline | Per-step timeouts become `failed` steps; a bounded canvas deadline; honest partial results. |
| Prompt injection from the web or notes | Reference-data framing, display-only autonomous actions, signed proposals for every mutation, a security review before Stage 5 ships. |
| Cost growth | Caps on pages and iterations, reasoning off by default, existing quota accounting, a weight hook for canvas turns. |
| Privacy of open windows | Explicit consent, per-window hide, a visible "can see" strip, bounded excerpts, no remote image fetching on the device. |
| Two copies of turn logic drift | Stage 1 moves `SylvieTool` onto `useSylvieTurn`. |

---

## 11. Acceptance for the whole feature

A student on the desktop and tablet can open Sylvie on the canvas, ask the exam-preparation question from the reference recording, answer her clarifying questions by tapping, and watch steps go Searching → Reading → Done with source cards. They get a topic table, a checklist and a diagram typed onto the grid, drag and keep cards, stop her mid-turn, retry a failed step, switch to the window and back without losing anything, and reopen the app to find the grid as they left it. Nothing in their data changes without an Apply.

---

## 12. Owner decisions (fill in before Stage 1)

| # | Question (see plan-simple.md §14) | Owner's answer |
| --- | --- | --- |
| 1 | Default presence: canvas or window | **In a window, with the canvas one tap away.** |
| 2 | Consent: ask once or every time | **Ask once and remember.** |
| 3 | Reasoning card: off, optional, or always | **Only the steps.** |
| 4 | Web research: automatic or per-turn permission | **Whenever it helps.** |
| 5 | Web app rendering of new cards: later or now | **Only Native.** |
| 6 | Card look: Sylf tokens with the recording's dotted connectors and pill | **Sylf's own colours and themes.** |
| 7 | Should a canvas turn count as heavier against the daily Sylvie allowance? | Not answered yet. |

Answers recorded on 14 November 2026, before Stage 1. Where they differ from the plan above, they win:

- **Q1.** A new Sylvie window opens as a window. `presence` defaults to `"window"`, and the canvas is one tap away (Stage 2).
- **Q2.** The workspace consent prompt appears once and the answer is remembered as a device preference (Stage 4). The "Sylvie can see" strip and per-window hide stay.
- **Q3.** No "How I'm thinking" card and no reasoning setting. Section 3.6, the `reasoning` body field, the `reasoning` SSE event and the `onReasoningDelta` wiring are **dropped** from Stage 3. Steps stay.
- **Q4.** Sylvie searches the web whenever it helps, with no per-turn permission. Source cards always show what she read (Stage 5).
- **Q5.** The website does not get the new cards. Stage 2 still adds the display fallback (section 9), so messages written on Native read as clean text on the web rather than showing `:::card` lines or `sylf-*` trailers.
- **Q6.** Cards use Sylf's own colours and themes (semantic tokens, light and dark, custom accents). The recording's layout ideas (dotted connectors, status pill) may be borrowed, but not its colours.
- **Q7.** Open. Stage 3 implements only the weight hook at weight 1 (no change to the allowance) until the owner decides.
