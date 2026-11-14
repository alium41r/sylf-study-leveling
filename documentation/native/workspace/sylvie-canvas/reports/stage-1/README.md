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
| Renderers | `rich-text/blocks/` | `SvgBlock` (react-native-svg components built from the tree; ids prefixed per drawing; `currentColor`, black and white take the theme's ink and surface), `ChartBlock` (bar and line, drawn with react-native-svg at the measured width, accent and tone colours, one accessible summary), `Flashcards` (tap to flip, previous and next), `Quiz` (tap a choice to mark it, or "Show answer"; score and "Try again"), `Checklist` (ticks are on screen only) and `Callout`. All use the design system's semantic tokens and the theme's interface font. |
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
| Native unit tests for this stage (`npx vitest run apps/sylf/src/shell`) | **Pass**, 98 tests in 13 files. New: `svg-sanitize.test.ts` (hostile corpus: scripts in three spellings, `foreignObject`, remote `image` and `use`, `<style>`, `<set>`/`<animate>`, `iframe`, event handlers, `javascript:`/remote/`expression()` values, a link wrapper, style-attribute smuggling, DOCTYPE and entities, malformed XML in 14 shapes, size/node/depth/attribute limits, entity decoding, a 400-element speed check, theme paint mapping), `payloads.test.ts`, `cards.test.ts` (complete, partial, live, malformed, fenced, hostile and bounded input), and new cases in `parse.test.ts`. |
| Native `npm run verify` (typecheck, lint, all tests, boundaries, single copy, web build) | **Pass** on the final code: see [evidence/verify.txt](evidence/verify.txt). |
| Desktop `sylvie-blocks` group (`SYLF_WORKSPACE_CHECK_ONLY=sylvie-blocks npm run desktop:workspace-check`) | **Pass**, 18 of 18: [evidence/electron-workspace-check.json](evidence/electron-workspace-check.json). The drawing kept its shapes, labels and one private marker id, lost its script, image and handler, and drew in the theme's ink; the chart drew 10 bars and its legend; flashcards flip and step; the quiz marks a wrong choice and reveals a free answer; a checklist item ticks; no `:::` or ```` ``` ```` shows as text; the question shows once while streaming; no sideways overflow at 1280 × 820 or 480 × 800; no console errors. |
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

**Not yet verified:** the same window **signed in to the real server with a real DeepSeek reply** (the plan's "model-produced" drawing, chart, flashcards and quiz). That needs a live model call, which costs money and waits for the owner's go-ahead. Until then the model will produce these blocks only when asked for the format explicitly (for example "draw it as an ```svg block" or "give me flashcards as a ```flashcards JSON list of front and back"); the canvas instructions that teach the format are Stage 3.

## Known limits

- Maths inside drawings and chart labels is plain text; inline maths elsewhere is read into Unicode as before (`mgsinθ`, without spaces, is `readMath`'s existing output).
- Checklist ticks, flashcard positions and quiz answers are not saved.
- A drawing that uses colours other than black and white keeps them exactly, so a model's dark grey on a dark theme may be faint; `canvas.md` (Stage 3) will ask for `currentColor`.
