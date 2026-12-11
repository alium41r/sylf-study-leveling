# Resources

Resources (`/resources`, in the Workspace rail) is the student library for **Cambridge International A Level**: past papers, topicals, notes and a worksheet generator, all opened in one PDF reader where the student writes and highlights. This page is the current contract. The full design and its phases are in the plan that started the work. The reader, file delivery, the library import and plain browsing of what is published exist now.

## What exists

| Part | Where | State |
| --- | --- | --- |
| Rail entry and home grid | `app/resources/`, `lib/spaces-navigation.ts` | Four squircle cards (Topicals, Past papers, Notes, Worksheet generator), each opening its section. |
| Sections and subjects | `lib/resources/catalog.ts`, `app/resources/[section]/`, `app/resources/[section]/[subject]/` | Every section lists the six STEM subjects; a subject page lists what is published for it. See Subjects and Browsing. |
| Browsing | `app/api/resources/documents`, `lib/resources/papers.ts`, `app/resources/components/ResourcePaperGrid.tsx`, `ResourcePaperScreen.tsx`, `ResourceDocumentList.tsx` | Past papers: a card per paper, then that paper's sittings as cards under a filter bar. Topicals and notes: a grid of document cards. See Browsing. |
| Reader | `app/components/pdf-reader/`, `app/resources/read/[id]` | Opens any published document at `/resources/read/<id>`. |
| Shared reader core | `lib/notes/reader/` | Shared with Sylf Native through `@sylf/shared`. |
| Ink storage | `ResourceAnnotation`, `app/api/resources/annotations`, `lib/resources/` | Done. |
| File storage and delivery | `lib/resources/server/r2.ts`, `lib/resources/server/documents.ts`, `ResourceDocument`, `ResourceFileOpen`, `app/api/resources/documents/[id]/file` | Phase 2, first part: the private R2 bucket, presigned URLs, the file route and the daily cap. |
| Library import | `a-level-resources/`, `scripts/resources/`, `lib/resources/filenames.ts` | Scripts that download Cambridge papers, upload a local library as drafts and publish it. See Importing the library. Needs migration `20261211000000_resource_document_papers` applied. |
| Library content | R2 and `ResourceDocument` | Further Mathematics 9231: 312 past papers (question papers and mark schemes, 2020 to May/June 2026), imported and published 11 December 2026. |
| Studio upload, search, question tagging, generator | — | Later phases. |

## Subjects

The library covers the Cambridge International STEM subjects: Mathematics 9709, Further Mathematics 9231 (A Level only), Physics 9702, Chemistry 9701, Biology 9700 and Computer Science 9618. `lib/resources/catalog.ts` is the one list of sections and subjects; the web pages, the mobile client and later the catalog API all read it, so a subject is added there and nowhere else.

- **Paths.** `/resources/<section>` lists the subjects and `/resources/<section>/<subject>` is one subject, for example `/resources/past-papers/physics`. Sections are `topicals`, `past-papers`, `notes` and `worksheet-generator`; subjects use their slug (`mathematics`, `further-mathematics`, `physics`, `chemistry`, `biology`, `computer-science`), never the syllabus code. `parseResourcesPath` reads a path, and anything outside the catalog is a 404 on the web and is not rendered on mobile.
- **Gate.** The sub-routes sit under `app/resources/layout.tsx`, so the same access check and `noindex` headers apply. On mobile, `MobileRouteOutlet` wraps them in `ResourcesGate`.
- **Subject pages.** Until documents are published, a subject page says none exist yet; the generator's says it opens once its question bank is ready. Phase 3 replaces this with the document list.

## Access and exposure

Cambridge papers are copyrighted. Resources is therefore closed by default and opened account by account. These controls limit who can reach the files and how far they spread. Whether to host the papers at all remains the owner's decision.

- **Kill switch.** `ENABLE_RESOURCES`: `true` on, `false` off. Unset, it is on in development and off in production.
  - When off, every Resources page and API answers 404 before reading the session (`lib/resources/server/access.ts`), and the rail hides the entry.
  - On Vercel a changed variable applies to the next deployment. Use Redeploy, which needs no code change.
- **Approval.** `User.resourcesAccess` is `PENDING` for every account, new and existing, until an administrator sets it to `APPROVED` (or back to `REVOKED`). Administrators always have access.
  - Approve with `POST /api/admin/resources/access` and a body of `{ "email": "...", "access": "APPROVED" }`, or `{ "userId": 12, ... }`.
  - List accounts with `GET /api/admin/resources/access?access=PENDING`.
- **Server-side checks.** The rail hiding the entry is only a courtesy.
  - `app/resources/layout.tsx` checks access for every Resources page before it renders. The development reader page does the same.
  - Every Resources API calls `requireResourcesAccess`.
  - An account that is not approved gets 404, not 403, so the section's existence is not revealed.
  - Access is read from the database on every request, so revoking works at once.
  - The mobile client wraps the screen in `ResourcesGate`; its data still comes only through the checked APIs.
- **Not indexed.**
  - Resources pages, the development reader and `/login` carry `robots: noindex, nofollow, noarchive` and `referrer: no-referrer`.
  - `next.config.ts` adds `X-Robots-Tag: noindex, nofollow, noarchive` and `Referrer-Policy: no-referrer` to those routes and to `/api/resources/*` and `/api/admin/resources/*`.
  - There is no sitemap or robots file, and none may list `/resources` or `/past-papers`; `__tests__/lib/resources/protections.test.ts` checks this.
- **Files never in git or `public/`.**
  - The local library lives in `a-level-resources/`, git-ignored apart from its README (`/resource-bank/` and `/resources-staging/` are ignored too).
  - A test fails if any PDF is tracked under `public/`, `app/resources/`, `lib/resources/` or those folders.
- **Limits on stored ink.**
  - Each request's body is measured as it is read (the stream stops at the limit), not trusted from `Content-Length`.
  - Each student's ink is capped at 256 MiB in all, besides the per-page and per-request limits.
  - The browser copy is deleted at sign-out.

### Rules for the phases still to come

- **Phase 2, files.** The file route, presigned URLs, response headers and per-student open log with its daily cap are done (see Files). Still to come:
  - Cropped question images also live only in the private bucket.
  - Bulk uploads go from this computer with `scripts/resources/library.mjs` (see Importing the library). A later administrator screen for single uploads uses presigned `PUT` URLs the same way.
  - A presigned URL cannot carry `X-Robots-Tag`. It is a signed request on R2's S3 endpoint, which nothing can crawl.
- **Phase 2, ink keys.** Ink keys are limited to published documents' hashes. Phase 5 limits `worksheet:` keys to worksheets the student owns.
- **Phase 5, worksheets.**
  - Generated worksheets and downloads carry no Sylf name, logo, URL or account details in headers, footers, metadata or file names. PDF metadata `Producer` and `Creator` are set to empty.
  - Each question keeps its Cambridge reference (for example 9709/12/M/J/21 Q4).

## Files

Library PDFs live in a private Cloudflare R2 bucket and reach the browser only through presigned URLs. File bytes never pass through the app's servers, so Vercel's request limits and bandwidth play no part.

- **Bucket.** `sylf-library`, Standard storage class, with no `r2.dev` URL and no custom domain. Its CORS rule allows only `GET` and `HEAD` with the `Range` header and exposes `Content-Length`, `Content-Range`, `Accept-Ranges` and `ETag`. Each deployment's origin must be added to that rule before its reader can stream files; it lists `http://localhost:3000`, the site `https://sylf-alium41rs-projects.vercel.app`, and the project's other domains `https://sylf.app` and `https://study-leveling-app-delta.vercel.app` (11 December 2026). Preview deployments on other `vercel.app` addresses are not listed, so their reader cannot stream files.
- **Content-Security-Policy.** The app's `connect-src` names the bucket's S3 origin, `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`, built in `next.config.ts` from `R2_ACCOUNT_ID` and nothing wider. Without it the browser refuses the presigned URL before any request is sent, and the reader says the file could not be read as a PDF. A deployment therefore needs `R2_ACCOUNT_ID` set at build time.
- **Credentials.** `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`, from an R2 API token with Object Read & Write on that one bucket only. They belong in `.env.local` and the deployment's environment, never in git. On the Vercel project all four are set for production and preview (11 December 2026), the two keys as Secrets. A deployment picks them up when it is next built. `r2Config()` returns null if any is missing or malformed, and the file route then answers 503 without signing anything.
- **Keys.** Files are content-addressed. A PDF with SHA-256 `h` is stored at `pdf/<first two hex characters of h>/h.pdf`, so a re-upload never duplicates a file, and the storage key and the ink key `pdf:h` always agree.
- **Signing** (`lib/resources/server/r2.ts`). AWS Signature Version 4 in query-string form, with region `auto`, written with `node:crypto` (no SDK). It is checked against AWS's published example. A reading URL asks R2 to answer with `Content-Type: application/pdf`, `Content-Disposition: inline` (never a download with a file name) and `Cache-Control: private, no-store`.
- **Documents** (`ResourceDocument`). Each has a kind (`PAST_PAPER`, `TOPICAL` or `NOTE`), a status (`DRAFT` or `PUBLISHED`), a title, a SHA-256, a size and a page count. It also has what it is: the subject code, and for past papers the session (`m`, `s`, `w`), year, paper, variant and Cambridge file type, plus the file name it was imported from. A past paper must name its subject, session, year and type, and each paper (`9231_s21_qp_12`) can be recorded once. Database checks keep these values sane, and RLS is enabled with `anon` and `authenticated` revoked.
- **File route** (`GET /api/resources/documents/[id]/file`).
  1. `requireResourcesAccess`, then a limit of 30 calls a minute.
  2. The document must exist and be `PUBLISHED`; a draft, a missing document and a malformed id all answer 404.
  3. The open is recorded in `ResourceFileOpen`. A student may open 60 different documents in any rolling 24 hours (`FILE_OPEN_LIMITS`), and reopening one already opened in that time does not count. Past the cap the route answers 429.
  4. The answer is `{ url, expiresAt, key, title, bytes, pageCount }`, sent with `private, no-store` and `X-Robots-Tag`. The URL lives `SIGNED_URL_SECONDS` (120 s).
- **Long reads.** When a library URL expires mid-read, the reader already has the file. pdf.js shows the first pages from range requests, then keeps fetching the rest in the background (`disableAutoFetch: false` for URL sources).
- **Checked against the live bucket** (10 December 2026):
  - a presigned upload, read and delete succeed;
  - a range request answers 206, with the CORS headers above;
  - an expired URL, a URL whose expiry was edited, and a signature reused for another file are each refused (403);
  - unsigned requests are refused (400 at the S3 endpoint, 401 at `r2.dev`).

## Importing the library

The library is assembled on this computer in `a-level-resources/` and uploaded with scripts. Nothing goes into the bucket by hand: a file dropped in through the Cloudflare dashboard has no record, so the app never shows it. The folder's [README](../../a-level-resources/README.md) has the commands.

- **Layout.** `past-papers/` holds Cambridge-named files (`9231_s21_qp_12.pdf`) in any subfolders; `topicals/<subject>/` and `notes/<subject>/` hold any names, with the subject folder named by code or slug. `placeLibraryFile` in `lib/resources/filenames.ts` decides what each file is; subjects outside the catalog are refused.
- **Fetching papers.** `scripts/resources/fetch-papers.mjs` tries every file name a series could have and downloads what exists into `past-papers/<code>-<slug>/<year>/`. Only Further Mathematics 9231 is set up so far (Papers 1 to 4, three variants). It uses one source, follows no redirect to another host, keeps only files that start with `%PDF-`, writes each one whole, and records its SHA-256 in `manifest.json`. Re-running skips files it already has. A dry run on 11 December 2026 found 312 files for 2020 to 2026: every May/June and October/November sitting except October/November 2026, not yet released. 9231 has no February/March series.
- **Importing.** `scripts/resources/library.mjs import` reads every PDF, checks it opens and has 1 to 1000 pages, uploads it with a presigned `PUT` unless the bucket already has it, and records it as a `DRAFT`. A file already recorded (same SHA-256) is skipped, and a different file for a paper that is already recorded is refused, so re-running is safe. Files it cannot place or read are listed in `import-report.json`. `--dry-run` uploads and records nothing.
- **Publishing.** `publish --subject <code>` (optionally `--kind`, `--year`) makes drafts visible to approved students; `unpublish` returns them to drafts; `status` counts the library by subject, kind and state. Publishing every subject at once needs `--all`.

## Browsing

- **List route** (`GET /api/resources/documents?section=<section>&subject=<slug or code>`). `requireResourcesAccess`, then 60 calls a minute. It answers `{ documents }`: the subject's `PUBLISHED` documents of the section's kind (id, title, page count and the paper details, never the SHA-256 or storage key), with `private, no-store` and `X-Robots-Tag`. An unknown section or subject, or the worksheet generator, answers 400.
- **Past papers, by paper.** A subject's page (`/resources/past-papers/<subject>`) shows one squircle card per paper of its syllabus (`papers` in `lib/resources/catalog.ts`, e.g. 9231 Paper 3 "Further Mechanics"), saying which years it has and how many papers. A paper with nothing published shows "Coming soon" and does not open. Four papers sit two by two, or in one row on wide screens.
- **One paper** (`/resources/past-papers/<subject>/paper-<n>`, `ResourcePaperScreen`). A filter bar narrows by type of file (question papers, mark schemes, and inserts, examiner reports or grade thresholds where they exist), sitting, variant and year; a filter only shows when the paper has more than one value for it. Below, the sittings are cards grouped by year, newest first and October/November before May/June before February/March, one card per variant (`9231/32`) with its question paper and mark scheme. A sitting's examiner report and grade thresholds get a card of their own. The filters are kept for the tab (`sessionStorage`), so coming back from the reader finds them as they were. Grouping and options are pure (`paperDocuments`, `paperSummary`, `paperOptions`, `paperCards` in `lib/resources/papers.ts`).
- **Topicals and notes** are a grid of document cards by title until topics exist.
- **Reader page** (`/resources/read/<id>`). Fetches the file route, checks the key is `pdf:<sha256>`, and opens the reader with the document's title; ink is kept per student per file. A draft or missing document reads "This document is not available." Back returns to the list. The mobile client has the same route.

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
- **Toolbar.** Tools, colours and sizes are toggle buttons (`aria-pressed`) in labelled groups. The page number is typed freely and applied on Enter or when the field is left. Smooth page scrolling is off under reduced motion.
- **Pen settings** are kept in this browser under `sylf.resources.pens.v1`, read back through the shared validation (`restoreTool`). The reader opens with the highlighter, in a highlighter colour even when the kept colour was a pen's.
- **Not in v1:** text selection, search inside a PDF, typed text.

## Ink storage

- **What a document is.** Ink is keyed by what the document is: `pdf:<SHA-256 of the PDF>` or `worksheet:<id>` (`lib/resources/annotation-keys.ts`). The same file keeps its ink wherever it is opened. The PDF itself is never changed.
- **Format.** Each page is a Yjs document in Notes' `sylf-pdf/1` page format (`lib/notes/pdf.ts`), so a page can later move into Notes unchanged.
- **Deterministic seed.** Every page starts from one seed with a fixed Yjs client id and paper id. Two devices that each start a page therefore keep both devices' strokes. Random seeds would leave two `ink` maps, and one device's strokes would be lost; `__tests__/lib/resources/annotation-keys.test.ts` covers this.
- **Local first** (`annotation-sync.ts`):
  - Every change is written to IndexedDB (`sylf-resources-ink`) as it happens.
  - Changes go to the server in batches 0.9 s after writing stops, and at once when the tab is hidden or the reader closes. Only one request is in flight at a time. A failed save is tried again after 8 s and when the connection returns; so is a failed load.
  - A reader is opened for one account (`owner`) and names it in every save. If the cookie belongs to another account by then, the server answers 409 and the reader stops saving, and a load that comes back for another account is ignored, so one account's ink is never written into another's browser copy.
  - Opening a document applies this browser's copy, then the account's.
  - The browser copy is deleted at sign-out through `onClientCacheClear`, and ink still waiting in memory is dropped, not written again.
- **Server** (`lib/resources/server/annotations.ts`):
  - Rows are appended per page.
  - A page with more than 48 rows is merged into one inside the same transaction, deleting exactly the rows it read.
- **API** (`GET`/`POST /api/resources/annotations`):
  - The session decides whose ink it is, and the request body cannot name another student.
  - Updates must be valid Yjs.
  - `GET` returns `{ owner, pages }`; `POST` takes `{ key, owner, updates }`, and `owner` must be the session's account (409 otherwise).
  - Limits: 200 updates and 1 MiB per request, 16 MiB per page, pages 0 to 999, 240 saves and 120 loads a minute.
  - The table has RLS enabled with `anon` and `authenticated` revoked.

## Trying it

With an approved account, `/resources/past-papers/further-mathematics` shows the four 9231 papers; each opens its published sittings. `/dev/resources-reader` (development only) opens a PDF from the device, keyed by its SHA-256; opening the same file again shows its ink.

## Checks

- **Web:**
  - `npm run test -- --run __tests__/lib/notes/reader __tests__/lib/resources __tests__/api/resources __tests__/app/resources __tests__/mobile/resources-navigation.test.tsx`
  - `node scripts/resources/fetch-papers.mjs --dry-run` and `node scripts/resources/library.mjs import --dry-run` (they read only)
  - typecheck
  - `npx eslint app/components/pdf-reader app/api/resources app/resources lib/resources lib/notes/reader scripts/resources`
- **Native (from `native/`):**
  - `node tooling/checks/check-boundaries.mjs`
  - the Notes ink and pages tests
  - `npx tsc -p tsconfig.json --noEmit`
