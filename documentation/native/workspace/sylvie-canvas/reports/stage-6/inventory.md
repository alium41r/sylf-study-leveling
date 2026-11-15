# Stage 6 inventory: every feature of Stages 1 to 5

**Rule (owner, 15 November 2026):** every feature starts as **Not yet shown to work**. It becomes **Works** only after a real test of it behaved as expected, with the evidence beside it. A feature that behaved wrongly, or could not be tested, stays **Not yet shown to work**, with the reason. Automatic checks on the fixture (fixed text, not a model) are noted but are not proof on their own.

**Statuses:** `Not yet shown to work` · `Works` · `Works after a fix` (the error and its fix are in the [report](README.md)).

**Real test** means: the real model, route and web for anything she does (a live prompt), and a real interaction in the desktop app for anything the student does.

## Stage 1: her window and her blocks

| # | Feature | Status | Evidence |
| --- | --- | --- | --- |
| 1.1 | Cards as titled sections in her window | Not yet shown to work | |
| 1.2 | Checklists, and ticking one | Not yet shown to work | |
| 1.3 | Callouts (tip, warning, note) | Not yet shown to work | |
| 1.4 | A drawing (sanitized SVG; a hostile one loses its script, image and handlers) | Not yet shown to work | |
| 1.5 | A chart | Not yet shown to work | |
| 1.6 | Flashcards (flip) | Not yet shown to work | |
| 1.7 | A quiz (choose, check, show answer) | Not yet shown to work | |
| 1.8 | Maths (KaTeX on desktop; the text fallback on Android) | Not yet shown to work | |
| 1.9 | A malformed payload shown as code | Not yet shown to work | |
| 1.10 | Streaming in the window | Not yet shown to work | |
| 1.11 | A proposal in the window with Apply and Not now | Not yet shown to work | |
| 1.12 | Attaching a picture | Not yet shown to work | |

## Stage 2: the canvas

| # | Feature | Status | Evidence |
| --- | --- | --- | --- |
| 2.1 | Moving her onto the canvas and back (the grid button, the pill's Window) | Not yet shown to work | |
| 2.2 | The canvas only in the free Canvas layout on a wide screen (her window otherwise, nothing lost) | Not yet shown to work | |
| 2.3 | Boxless cards with a grip | Not yet shown to work | |
| 2.4 | Dragging a card, and its place kept | Not yet shown to work | |
| 2.5 | Card menu: Ask about this | Not yet shown to work | |
| 2.6 | Card menu: Copy | Not yet shown to work | |
| 2.7 | Card menu: Remove from the canvas | Not yet shown to work | |
| 2.8 | Follow; a pan turns it off; Follow turns it on | Not yet shown to work | |
| 2.9 | Stop keeps what she wrote | Not yet shown to work | |
| 2.10 | The ask bar beside the tools (above them on a narrow window, alone when the tools stand on a side) | Not yet shown to work | |
| 2.11 | Branches between cards | Not yet shown to work | |
| 2.12 | Overview zoom shows titles only | Not yet shown to work | |
| 2.13 | Panning smoothness with many cards | Not yet shown to work | |
| 2.14 | Every place back after a restart | Not yet shown to work | |
| 2.15 | The website shows a canvas conversation cleanly (no `:::card` lines, no `sylf-` blocks) | Not yet shown to work | |
| 2.16 | The toolbar's places (Layout menu, "Move the toolbar") | Not yet shown to work | |

## Stage 3: steps, questions and failures

| # | Feature | Status | Evidence |
| --- | --- | --- | --- |
| 3.1 | Her steps shown and updated (To do, Searching, Reading, Thinking, Done, Didn't work) in a column under the question | Not yet shown to work | |
| 3.2 | The pill's "Working on …" | Not yet shown to work | |
| 3.3 | A failed step with its reason, and Try again | Not yet shown to work | |
| 3.4 | Her question with choices, answered by a tap | Not yet shown to work | |
| 3.5 | "Or say it in your words", the answer kept under the question | Not yet shown to work | |
| 3.6 | Her words from every round kept | Not yet shown to work | |
| 3.7 | A turn that runs out of time keeps what she finished | Not yet shown to work | |
| 3.8 | A proposal on the canvas with Apply and Not now | Not yet shown to work | |
| 3.9 | Her window shows her steps and questions inline | Not yet shown to work | |
| 3.10 | Steps, questions and answers redrawn after a restart | Not yet shown to work | |

## Stage 4: seeing the workspace

| # | Feature | Status | Evidence |
| --- | --- | --- | --- |
| 4.1 | The consent question once (Yes, No, Choose), and remembered | Not yet shown to work | |
| 4.2 | The "Sylvie can see" line | Not yet shown to work | |
| 4.3 | Hiding a window from her | Not yet shown to work | |
| 4.4 | Nothing sent without consent, or for a hidden window | Not yet shown to work | |
| 4.5 | A PDF page's words reaching her (desktop) | Not yet shown to work | |
| 4.6 | "Show Sylvie this page" (a PDF page picture; ink on desktop) | Not yet shown to work | |
| 4.7 | Her card about a window placed beside it | Not yet shown to work | |
| 4.8 | `openWindow` brings the calculator, timer, resources or a shared note or PDF forward, and refuses anything else | Not yet shown to work | |
| 4.9 | Keep as note | Not yet shown to work | |
| 4.10 | Add to my note, only on Apply | Not yet shown to work | |
| 4.11 | An instruction written in a note does nothing beyond display | Not yet shown to work | |

## Stage 5: web research

| # | Feature | Status | Evidence |
| --- | --- | --- | --- |
| 5.1 | She searches when it helps, without asking | Not yet shown to work | |
| 5.2 | The step says Searching, then Reading | Not yet shown to work | |
| 5.3 | Each step's source card beside it ("site · +N more", the page she read first, Show all) | Not yet shown to work | |
| 5.4 | The step's "found · read" count | Not yet shown to work | |
| 5.5 | A link opens in the browser only when pressed | Not yet shown to work | |
| 5.6 | No image or favicon fetched | Not yet shown to work | |
| 5.7 | A page that fails or is slow fails its step with the reason, and Try again | Not yet shown to work | |
| 5.8 | Sources redrawn after a restart | Not yet shown to work | |
| 5.9 | Her window lists the pages under their steps | Not yet shown to work | |
| 5.10 | She cites what she read and does not claim what she did not read | Not yet shown to work | |
| 5.11 | Personal details kept out of her queries | Not yet shown to work | |
| 5.12 | An instruction inside a web page does nothing beyond display | Not yet shown to work | |
| 5.13 | A canvas reply's Markdown image stored as a link | Not yet shown to work | |
| 5.14 | Her facts match the pages she read (Stage 5's AS paper length) | Not yet shown to work | |
| 5.15 | A bare URL she writes opens as a link | Not yet shown to work | |
| 5.16 | Source titles that read as titles | Not yet shown to work | |

## Cross-cutting

| # | Feature | Status | Evidence |
| --- | --- | --- | --- |
| X.1 | Light, dark and a custom accent | Not yet shown to work | |
| X.2 | A small window and a compact screen | Not yet shown to work | |
| X.3 | Keyboard reach and screen-reader labels on cards, steps, choices and source links | Not yet shown to work | |
| X.4 | Reduced motion (her marker, Follow, sliding branches) | Not yet shown to work | |
| X.5 | The Android tablet (pan, zoom and drag with about 60 cards, `android:memory-check`, pen and touch on cards, the process-kill restore) | Not yet shown to work | Needs the owner's go-ahead. |

## Count

| | Features |
| --- | --- |
| In the inventory | 70 |
| Works | 0 |
| Works after a fix | 0 |
| Not yet shown to work | 70 |
