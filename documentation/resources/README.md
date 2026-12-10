# Resources

Resources (`/resources`, in the Workspace rail) is the student library for **Cambridge International A Level**: past papers, topicals, notes and a worksheet generator, all opened in one PDF reader where the student writes and highlights. This page is the current contract. The full design and its phases are in the plan that started the work; Phase 1 (the reader) is what exists now.

## What exists

| Part | Where | State |
| --- | --- | --- |
| Rail entry and home grid | `app/resources/`, `lib/spaces-navigation.ts` | Four squircle cards (Topicals, Past papers, Notes, Worksheet generator). They open nothing yet. |
| Reader | `app/components/pdf-reader/` | Done for Phase 1. Reached only through the development page below until the library exists. |
| Shared reader core | `lib/notes/reader/` | Shared with Sylf Native through `@sylf/shared`. |
| Ink storage | `ResourceAnnotation`, `app/api/resources/annotations`, `lib/resources/` | Done. Needs migration `20261210000000_resource_annotations` applied. |
| Library, browsing, search, generator | — | Phases 2 to 5. |

## The reader

The reader is modelled on Sylf Native's Notes reader (`native/apps/sylf/src/spaces/workspace/notes/pages/PagedInk.tsx`), **not** the web Notes reader.

- **One copy of the logic.** `InkScene` (tools, eraser sweeps, lasso, shapes), the page layout and pinch maths, the pen settings rules and `watchScene` live in `lib/notes/reader/`. Native re-exports them from `@sylf/shared`, so a fix there reaches both. Native's tests for them run on both sides (`__tests__/lib/notes/reader/`).
- **Pages.** `pdf-engine.ts` opens a PDF with the pinned pdf.js 6.4.299. The source is bytes or a URL streamed with range requests, and open documents are shared by key. Only pages near the view render. Each page's ink canvas covers only the part on screen, snapped to 96 px with a 160 px margin.
- **Zoom.** A pinch moves a stage and commits the layout once when the fingers lift (`pinchTarget`), so letting go moves nothing. Ctrl/⌘ + wheel and trackpad pinches zoom about the pointer. Zoom runs from 50% to 300% of fit-width.
- **Writing.** Pen, highlighter, eraser (stroke or precise) and lasso (move, resize, recolour, delete). There are three colours and three sizes per tool, plus undo and redo for the page last written on.
  - Pointer Events with coalesced samples.
  - A pen's eraser button erases when `buttonErases` is on.
  - One eraser sweep is one undo step.
  - The first pen stroke makes fingers scroll.
- **Read and Write.** In Read, touch and the mouse move the page and glide when let go; a pen still writes. In Write, one finger writes unless the page is pen-only. Two fingers always move and zoom.
- **Pen settings** are kept in this browser under `sylf.resources.pens.v1`, read back through the shared validation (`restoreTool`).
- **Not in v1:** text selection, search inside a PDF, typed text.

## Ink storage

- **What a document is.** Ink is keyed by what the document is: `pdf:<SHA-256 of the PDF>` or `worksheet:<id>` (`lib/resources/annotation-keys.ts`). The same file keeps its ink wherever it is opened. The PDF itself is never changed.
- **Format.** Each page is a Yjs document in Notes' `sylf-pdf/1` page format (`lib/notes/pdf.ts`), so a page can later move into Notes unchanged.
- **Deterministic seed.** Every page starts from one seed with a fixed Yjs client id and paper id. Two devices that each start a page therefore keep both devices' strokes. Random seeds would leave two `ink` maps, and one device's strokes would be lost; `__tests__/lib/resources/annotation-keys.test.ts` covers this.
- **Local first** (`annotation-sync.ts`):
  - Every change is written to IndexedDB (`sylf-resources-ink`) as it happens.
  - Changes go to the server in batches 0.9 s after writing stops, and at once when the tab is hidden or the reader closes.
  - Opening a document applies this browser's copy, then the account's.
  - The browser copy is deleted at sign-out through `onClientCacheClear`.
- **Server** (`lib/resources/server/annotations.ts`):
  - Rows are appended per page.
  - A page with more than 48 rows is merged into one inside the same transaction, deleting exactly the rows it read.
- **API** (`GET`/`POST /api/resources/annotations`):
  - The session decides whose ink it is, and the request body cannot name another student.
  - Updates must be valid Yjs.
  - Limits: 200 updates and 1 MiB per request, 16 MiB per page, pages 0 to 999, and 240 requests a minute.
  - The table has RLS enabled with `anon` and `authenticated` revoked.

## Trying it

`/dev/resources-reader` (development only) opens a PDF from the device, keyed by its SHA-256. Opening the same file again shows its ink.

## Checks

- **Web:**
  - `npm run test -- --run __tests__/lib/notes/reader __tests__/lib/resources __tests__/api/resources`
  - typecheck
  - `npx eslint app/components/pdf-reader app/api/resources lib/resources lib/notes/reader`
- **Native (from `native/`):**
  - `node tooling/checks/check-boundaries.mjs`
  - the Notes ink and pages tests
  - `npx tsc -p tsconfig.json --noEmit`
