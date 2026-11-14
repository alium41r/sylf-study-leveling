# Sylvie on the canvas, Stage 1: shared cards and better renderers

**Date:** 14 November 2026
**Branch:** `native/sylvie-canvas-stage-1` (from `native/sylvie-canvas-plan` at 5b7ef6d). Not pushed, not merged.
**Plan:** [plan-detailed.md](../../plan-detailed.md) section 5, Stage 1. The owner's answers are recorded in its section 12.
**Scope:** Native client only. No server change, no migration, no new dependency.

## What changed

| Piece | Where | What it does |
| --- | --- | --- |
| Checklists and callouts | `native/apps/sylf/src/shell/rich-text/parse.ts` | `- [ ]` / `- [x]` lists become a `checklist` block; `> [!tip]`, `> [!warning]`, `> [!note]` (and GitHub's `important`/`caution` names, mapped) become a `callout` with its own blocks, nested at most two deep. |
| Fenced payloads | `parse.ts`, `rich-text/payloads.ts` | ```` ```svg ````, ```` ```chart ````, ```` ```flashcards ```` and ```` ```quiz ```` fences become structured blocks only after a strict check (shape, counts, lengths, finite numbers, a 24 KB JSON cap). Anything refused is shown as code. While a reply is still arriving (`live`), an unclosed payload fence shows a quiet placeholder ("Drawing…") instead of half a drawing. |
| SVG sanitizer | `rich-text/svg-sanitize.ts` | A small reader that builds a tree, keeps only the plan's allowlisted elements (plus gradient stops and marker attributes those elements need), checks every attribute value against a strict pattern, drops scripts, foreign content, images, `use`, styles, links (their content is kept), event handlers and any `url()` that is not a local `#id`, and refuses DOCTYPEs, entities, malformed XML, more than 40,000 characters, 2,000 elements or 24 levels. A `style="…"` attribute is read as separate attributes, each checked. |
| Renderers | `rich-text/blocks/` | `SvgBlock` (react-native-svg components built from the tree; ids prefixed per drawing; every neutral grey, from black to white, is read as an amount of ink on paper and redrawn between the theme's ink and surface, while real colours stay as written: see `themePaint`), `ChartBlock` (bar and line, drawn with react-native-svg at the measured width, accent and tone colours, one accessible summary), `Flashcards` (tap to flip, previous and next), `Quiz` (tap a choice to mark it, or "Show answer"; score and "Try again"), `Checklist` (ticks are on screen only) and `Callout`. All use the design system's semantic tokens and the theme's interface font. |
| Card directives | `shell/sylvie/cards.ts` | `splitCards()` reads `:::card id=… title="…" near=…` … `:::` out of a reply. Tolerant (missing close, missing or duplicate ids, spacing, case), safe on every streamed delta (an unfinished card is `open`; a half-typed directive line is held back), code fences protect their content, and it is bounded (20 cards, 80-character titles, 12,000-character bodies; overflow cards stay as answer text). |
| Window rendering | `shell/sylvie/SylvieMessage.tsx` | Cards become titled sections in the order written, with "Writing…" on the open one; text around them is drawn as before. Used by the Workspace window and quick-ask. A reply with no cards renders exactly as before. |
| One turn engine | `shell/sylvie/useSylvieTurn.ts`, `spaces/workspace/tools/SylvieTool.tsx` | `SylvieTool` now runs on `useSylvieTurn` (its duplicated send/confirm logic is gone). The hook gained images, a caller-owned conversation (`chatId` + `onSession`), a proposal read back from the thread (`persisted`) and a `confirming` flag. Quick-ask's behaviour is unchanged. |
| Desktop check | `native/apps/desktop/src/frontend-fixture.mjs`, `workspace-check.mjs` | The test fixture gained an in-memory Sylvie thread that streams a fixed reply (text, not a model) using every block, including a drawing with a script, a remote image and a click handler that must never reach the screen. New `sylvie-blocks` group (runs last, because it leaves a conversation in the fixture). |

### Departures from the plan, and why

- **No zod in the payload checks.** The app package does not depend on zod, and screens deliberately load the backend package (which carries zod) only behind `import()` (boundary rule 5). The checks are plain, strict TypeScript with the same effect, and are unit-tested.
- **File locations.** The sanitizer and blocks live in `shell/rich-text/` rather than `shell/sylvie/`, because the generic rich-text parser needs them and `shell/rich-text` must not depend on Sylvie's folder. Card directives (Sylvie-specific) are in `shell/sylvie/cards.ts` as planned.
- **Two small fixes in the window I moved onto the hook.** (1) "New" stored `null`, which the window read as "no choice" and so silently continued the latest conversation; `null` now means a fresh conversation. (2) When a turn started a new conversation, the question showed twice while Sylvie answered (the thread loaded its saved copy beside the live one). The saved copy of an in-progress turn now waits until the live one steps aside. Both were in the old window too.
- **Quick-ask** also draws cards and payloads, through the same `SylvieMessage`, so a canvas reply never shows raw `:::card` lines there.

## Checks run

| Check | Result |
| --- | --- |
| Native unit tests for this stage (`npx vitest run apps/sylf/src/shell`) | **Pass**, 100 tests in 13 files. New: `svg-sanitize.test.ts` (hostile corpus: scripts in three spellings, `foreignObject`, remote `image` and `use`, `<style>`, `<set>`/`<animate>`, `iframe`, event handlers, `javascript:`/remote/`expression()` values, a link wrapper, style-attribute smuggling, DOCTYPE and entities, malformed XML in 14 shapes, size/node/depth/attribute limits, entity decoding, a 400-element speed check, theme paint mapping including the slate greys from the real reply, colour reading), `payloads.test.ts`, `cards.test.ts` (complete, partial, live, malformed, fenced, hostile and bounded input), and new cases in `parse.test.ts`. |
| Native `npm run verify` (typecheck, lint, all tests, boundaries, single copy, web build) | **Pass** on the final code: see [evidence/verify.txt](evidence/verify.txt). |
| Desktop `sylvie-blocks` group (`SYLF_WORKSPACE_CHECK_ONLY=sylvie-blocks npm run desktop:workspace-check`) | **Pass**, 21 of 21: [evidence/electron-workspace-check.json](evidence/electron-workspace-check.json). The window opened in every look; the drawing kept its shapes, labels and one private marker id, lost its script, image and handler, and drew in the theme's ink; the chart drew 10 bars and its legend; flashcards flip and step; the quiz marks a wrong choice and reveals a free answer; a checklist item ticks; no `:::` or ```` ``` ```` shows as text; the question shows once while streaming; no sideways overflow at 1280 × 820 or 480 × 800; no console errors. One run failed while the local web server was also running: macOS treated the test window as covered, so it stopped painting, the chart never measured its width and captures came back stale. The group now raises the window (without taking focus) and asks for a frame before each measurement and capture, and fails loudly if a window does not appear. |
| Root tests, typecheck, ESLint | **Not needed**: no file outside `native/` changed except documentation. |
| Desktop proxy check (`desktop:backend-check`) | **Not run**: the stage adds no body field or event, so the proxy's pass-through is unchanged. Stage 3 runs it. |
| Full desktop workspace-check (all groups) | **Not run**: the canvas did not change in this stage. Only the new group ran. |
| Journey check against a disposable database | **Skipped**: Docker is not running on this Mac. It would exercise the moved window against the real route with no AI provider. |
| Android tablet | **Not run**, as agreed: tablet runs wait for the owner. |

## Visual check

Screenshots from the real Electron window, driven by the check above against the fixture's fixed reply, are in [evidence/](evidence/):

- Dark (`theme=signature`): `sylvie-blocks-dark-*.png`, one per card (drawing, chart, flashcards, quiz, checklist).
- Light (`theme=cozy`): `sylvie-blocks-light-*.png`.
- Custom accent (`theme=voxel`, accent `#edca64`, night `#1f2e28`): `sylvie-blocks-custom-*.png`, plus the flipped flashcard, the answered quiz and the ticked checklist.
- Compact window (480 × 800, light): `sylvie-blocks-compact-light-*.png`.
- Mid-stream: `sylvie-blocks-streaming.png` (the open card says "Writing…" and the drawing waits as "Drawing…").

Reviewed by hand: the drawing reads in all three looks (black strokes became the theme's ink, the white block became the frame's surface, red and blue arrows kept their colours), the chart's bars, gridlines, labels and legend are legible, quiz right/wrong use the positive and critical tones, the warning callout uses the caution tone, and nothing clips at the compact width.

### Signed in, with a real DeepSeek reply

Run on 14 November 2026 with the owner's go-ahead: the local web server (`npm run dev`) and the desktop app (`SYLF_BACKEND_ORIGIN=http://localhost:3000`), on the account already signed in on this Mac (no password was typed). The app was started with a loopback-only debugging port so the window could be read and captured; it was closed afterwards. The owner's Workspace layout was saved first and put back afterwards (it was empty, in the free layout). The test conversation stays in that account's Sylvie history.

- **First attempt, no model call.** "Help me revise… a revision checklist" was treated by the server's planning detector (`lib/ai/sylvie/planner-bridge.ts`) as a planning request and handed to the Planner without a model call. That is existing routing, unchanged here.
- **Second attempt, one DeepSeek call** (`deepseek-flash`, a 5,913-character reply): the request and the reply as stored are in [evidence/live-deepseek-reply.md](evidence/live-deepseek-reply.md). Every block rendered: five titled cards, the drawing, a 10-bar chart with legend, four flashcards, a three-question quiz, a five-item checklist and a tip callout. No fence fell back to code, no `:::` showed, the question showed once, and the drawing's "Drawing…" placeholder appeared while it streamed ([live-deepseek-streaming.png](evidence/live-deepseek-streaming.png)). Captures: `live-deepseek-*.png`, in the owner's current theme (signature, dark). Light, dark and a custom accent are covered by the fixture run above; a theme link was not used on the owner's app because it would change their saved appearance.
- **What the real reply taught us, and the fix.** The model drew for white paper with Tailwind slate greys (`#334155` text, `#eef2f6` slope fill). With only black and white mapped, its grey labels were faint and its near-white slope glared on the dark theme ([before](evidence/live-deepseek-incline-fbd.png)). `themePaint` now reads every neutral grey as an amount of ink on paper and redraws it between the theme's ink and surface, keeping real colours and alpha as written; tests cover the slate case. After a rebuild, the same stored reply reads properly on the dark theme ([after](evidence/live-deepseek-incline-fbd-themed.png)).
- **Not fixable in the renderer:** the model placed two of its own labels on top of each other ("rough incline, angle θ" and "W = mg"), and its dark green label text (`#15803d`) is dim on a dark theme. Both are the model's choices; Stage 3's canvas instructions should ask for `currentColor` and well-spaced labels.

Until Stage 3 teaches the format, the model writes these blocks only when asked for them explicitly, as in the request above.

## Known limits

- Maths inside drawings and chart labels is plain text; inline maths elsewhere is read into Unicode as before (`mgsinθ`, without spaces, is `readMath`'s existing output).
- Checklist ticks, flashcard positions and quiz answers are not saved.
- A drawing's real colours are kept exactly, so a dark colour (a deep green label, say) can be dim on a dark theme; `canvas.md` (Stage 3) will ask for `currentColor` and theme-friendly colours.
- Grey tints are read as neutral, so a slate-blue grey becomes a plain grey of the same weight.
- The server's planning detector sends some phrasings ("help me revise …") to the Planner before any model sees them; that is existing behaviour and outside this stage.
