# Notes editor: one workspace for notebooks and PDFs

**Current contract, 12 December 2026.** This describes how the web opens and edits a note. It replaces the earlier web editors
(`NotebookWorkspace`, `InkEditor`, `PdfWorkspace` and the notes `PdfPage`) and the imperative `ink-controller` and `InkRenderer`.
The data contracts it writes are unchanged: [ink](ink.md) (`sylf-ink/1`), [PDF](pdf.md) (`sylf-pdf/1`), the
[foundation](foundation.md) and the [workspace and Drive contract](workspace.md) still own formats, saving, encryption and sync.

## Shape

The web editor works like Sylf Native's Notes editor and shares its code where that code is pure:

| Part | Owner |
| --- | --- |
| Ink scene: strokes as paths, eraser (whole and precise), one sweep one undo step, lasso move/scale/recolour/delete, shapes, undo and redo | `lib/notes/reader/ink-scene.ts` (also Native's, through `@sylf/shared`) |
| Page stack, zoom bounds (50–300%), pinch commit, scroll clamp, page at a scroll, virtualisation bounds (`nearView`, `pageSlice`, `fitScale`) | `lib/notes/reader/page-layout.ts` |
| Pen state, eraser size, colour sets, kept settings | `lib/notes/reader/tool-state.ts` |
| Static reading of BlockNote text (`readBlocks`, `hasText`) | `lib/notes/reader/rich-text-blocks.ts` (moved from Native's `StaticText`, re-exported to Native) |
| Paged view hook: measure, fit width, wheel/trackpad zoom about the pointer, pinch preview and one commit on release, glide, page jumps | `app/components/pdf-reader/paged-view.ts` (shared with the Resources reader) |
| Writing surface: Pointer Events with coalesced samples, palm rejection, pen eraser end, two-finger pinch | `app/components/pdf-reader/InkCanvas.tsx` (shared with Resources) |
| Paper, PDF pages and text layers | `PaperCanvas.tsx`, `PdfPage.tsx`, `pdf-engine.ts` in `app/components/pdf-reader/` |
| Workspace, pages, toolbar, sheets | `app/notes/components/workspace/` |

`DocumentWorkspace` is the only editor. `NotesScreen` loads it lazily for every kind of note. It keeps the library's own data
layer: pages open through `NotesLibrary.open` leases (`PageSources`), notebook text boxes stay in `PageBoxes`, and PDF marks stay
in `PdfMarkup`.

## Pages and zoom

- Pages are stacked by `stackPages`. Continuous notebooks have no gap between pages, so they read as one sheet. Paged notebooks
  and PDFs have 16 px gaps. Notebooks open fitted to the width, up to 880 px of page.
- Only pages near the view render (`nearView`: one view above, two below). The others are placeholders the size of the page.
  Each rendered page draws paper and ink only for its visible slice plus a margin (`pageSlice`), snapped to a 96 px grid, so a deep
  zoom costs what one screen costs.
- At most ten pages hold open streams. A page that leaves the window is flushed and closed four seconds later.
- Ctrl/⌘ + wheel and trackpad pinch zoom about the pointer, batched once per frame. A touch pinch moves a CSS transform while the
  fingers move, then lays the pages out once when they lift (`pinchTarget`), so the point under the fingers stays put.
- The transform scales the scrolled content inside the scroller (the stage sits under a box the size of the page stack, which keeps
  the scroll extent), never the scroller itself, so pinching out shows the pages around the old view instead of a shrinking window.
  While fingers are down, writing surfaces reach a whole view past the screen at 1× pixel density, and the dock's zoom label
  follows the fingers (`useShownZoom`) without re-rendering the pages.
- A press in the empty part of a text box (drawn taller than its text) puts the caret at the end of its text.
- Zoom is therefore never applied by scaling stored coordinates. Ink is always stored in page units, which fixes the old zoom and
  eraser drift by construction: the eraser and the pen read the same camera the canvas draws with.
- A finger flick glides and slows to a stop. Reduced motion (the OS setting, or Aloft's own motion setting) turns off the glide and
  smooth page jumps.

## Ink

- One pointer down to up is one stroke. Every coalesced sample reaches `sylf-ink/1`.
- When a pen is down, touches are ignored (palm rejection). After the first pen stroke, fingers move the page (`penOnly`); the
  hand button on the toolbar turns this back.
- The pen's eraser end (button 5) erases when "the pen's button erases" is on.
- A second finger cancels a first finger's stroke and starts a pinch.
- An eraser sweep hides what it touches and removes it all in one edit when it lifts, so one sweep is one undo step. Precise
  erasing cuts strokes, and its cuts share the sweep's undo step.
- Undo and redo are per page: the toolbar acts on the page in use, either its ink or its PDF marks.
- Each surface kind has its own pen case kept in this browser: `sylf.notes.pens.page.v1` for notebook pages,
  `sylf.notes.pens.pdf.v1` for PDFs, and the Resources reader's own case.

## Text, PDFs and pages

- Notebooks have Type and Write modes. In Type mode, the page in use runs BlockNote editors for its body and text boxes
  (`TypingBoxes`), and the other pages draw their text statically (`StaticText`). Editors load lazily. Until an editor loads, the
  page shows its static text in the same place, so nothing moves.
- PDFs have read, text box, comment and ink tools. Text selection uses the pdf.js text layer, but only on the current page once the
  zoom settles. Selected text can be highlighted, underlined or struck out. Search uses the document that is already open.
- The Pages sheet shows lazy thumbnails, 60 at a time. From it you can add, copy, move, rotate (PDF) and remove pages, and restore
  removed ones. The page studio (`PaperPanel`) and Arrange content (`DocumentArrange`) are unchanged.
- Locked documents (trashed, or a PDF in conflict) open read-only.

## Loading and performance

- `app/notes/loading.tsx` and the page's Suspense fallback use `RouteLoading`. The library uses `ListSkeleton`. Opening a note
  shows `WorkspaceSkeleton`, the bar and page shapes in their final places. Pages still opening show a shimmer the size of the
  page. Every skeleton waits for the shared deferred-loading delay, so a fast open never flashes.
- Pages are memoised and compare their layout boxes by value (`same-page.ts`). Strokes are drawn by `InkCanvas` from refs and
  animation frames, so drawing does not re-render the workspace or the pages. pdf.js, BlockNote, the PDF export and text
  wrapping all load on demand.

## Design

The editor uses Aloft tokens: surfaces (`--aloft-raised`, `--aloft-sunken`, `--aloft-ground`), lines, ink, accent, radii, type
sizes and motion (`--aloft-duration-lift`/`settle`, `--aloft-ease-lift`/`settle`). Controls are icon-first, with labels in
`aria-label` and `title`. The page itself is paper. Its colour comes from the note's style, and pages that adapt to dark mode
change only how ink is shown, never the stored colour.

## Not carried over

- Saved pen favourites in the library catalog. The toolbar keeps a per-surface pen case and three quick colours instead.
- The stylus button mapping panel. The eraser end follows "the pen's button erases".
- Ink copy and paste between pages.
- The PDF bookmarks and annotation list tabs.
- Group moves of mixed content when dragging a single box. Arrange content still moves groups.
- PDF page transform-matrix verification on open. The page size check remains.
