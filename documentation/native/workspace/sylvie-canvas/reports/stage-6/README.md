# Sylvie on the canvas, Stage 6: the full inspection

**Dates:** 15 to 19 November 2026
**Branch:** `native/sylvie-canvas-stage-6` (from `native/sylvie-canvas-stage-5` at d34ee94). Not pushed, not merged.
**Handoff followed:** [sylvie-canvas-stage-6.md](../../../../handoffs/sylvie-canvas-stage-6.md), above all section 2: every feature of Stages 1 to 5 was presumed broken until a real test showed it working.
**Inventory:** [inventory.md](inventory.md), 83 features with their status and evidence. **Evidence:** [evidence/](evidence/).
**Decision record:** [ADR 0019](../../../../decisions/0019-sylvie-on-the-workspace-canvas.md), Stage 6 addendum.
**Server:** canvas-only changes on the opt-in `surface: "canvas"`, and two opt-in fields (`thinking`, `skills`) that only Sylf Native sends. No Prisma migration. A website or window turn without the new fields is exactly what it was (the route's tests compare them).

## In plain words

I used the real app on the Mac, your account and the real model, and read every reply by hand. Of the 70 features from Stages 1 to 5, **61 now work** (22 of them only after a fix) and **9 are not yet shown to work**, each with its reason. I found and fixed **52 errors**, front end and back end, and made **7 changes you asked for** on the way. You asked for more while I worked, and all of it is built and tested live: the Follow and Window icons on the side, branches that grow from your question like a tree, dashes instead of dots, a much bigger canvas, cards as wide as what they hold, a picker for how hard Sylvie thinks and what she includes, step-by-step worked examples and graphs you can explore, and instructions that no longer lean towards maths.

The biggest finding is about quality, not code: with thinking off, Sylvie's study material had real mistakes (a quiz answer key that contradicted its own working, her corrections written into flashcards, a wrong worked example). With a little thinking (Medium), the same request came back right, but slower (86 s instead of 24 s for a big deck) and with about four times the output tokens. **At your choice there is no Auto: Low (no thinking) is the default**, and Medium and High are there to pick. Later, with the Pro plans, Medium and High are meant for Pro users; there is no lock on them yet.

After your go-ahead I also fixed the proposals in her window (1.11): she now proposes a change with the tool, so the student gets Apply and Not now.

## How the inspection was done

- **The real thing.** The desktop app (Electron) on this branch, the local server on port 3000 with a logging hook that recorded every model request and every page read, your account (exempt from the daily limit on this server only, at your choice), and DeepSeek. A small driver in `scratch/stage-6-live/driver/` (not committed) typed, clicked, dragged and read the screen through the app's debugging port, and saved what each turn sent, streamed and stored.
- **Real prompts.** The 25 prompts you approved, re-runs after fixes, and the tests your later requests needed (your vectors flashcards prompt three times, a graph and worked example once). About 50 turns in all, five over the 45 I estimated; the last ones checked features and fixes you asked for during the stage.
- **By hand.** I read each reply against the page she read or my own working (every quiz answer, the grade boundaries, the vectors deck). Automatic checks on the fixture count as support, never as proof.

## What you asked for during the stage

| Request | What it is now |
| --- | --- |
| Follow and Window off the middle (15 Nov) | Two small icons at the top right, under the shell's own icons; Stop and her status words join them while she works. They sat a few points high in their bar (the tooltip's wrapper is pinned to the top); now centred. [side-icons.png](evidence/side-icons.png) |
| Branches like a tree, not all from the prompt | Each card grows from the card it follows on from. Sylvie can now **group her cards into branches** (`branch=<name>` on a card, chosen by her): each branch is its own line under the turn, in the order she started them, its cards in the order she wrote them and kept level as they grow; a label says "Foundations · 2 of 4". The branches grow from your question down one shared line beside it. Nothing about which branches to make is written in code or in her instructions. [branch-lines.png](evidence/branch-lines.png) |
| Dashes, not dots, over the dot grid | Long dashes with short gaps (11-point period, 3.5-point gap, the same at every weight). |
| A bigger canvas, if it costs nothing | It costs nothing to draw: the dot grid is one view the size of the screen whatever the world's size, and the world layer paints nothing. The world is now 22,400 × 14,560 points (16 times the area). It grows right and down only, so every saved place stays where it was, and Home and Fit with nothing open still show the old area. The free-place search looks near first, so a crowded or huge world stays fast (under 80 ms in the worst case tested). |
| Cards sized to what they hold | A card is as wide as its content needs (`contentWidth`): wider for a table of four or more columns, a wide drawing, a chart or a graph, within the canvas's 672-point limit. A card still being written grows wider as its table arrives, and the width is kept. |
| Better visuals, and visual answers where they help | Two new blocks: a **worked example** shown one step at a time (Next step, Show all, the answer last), and a **graph to explore** (`y = f(x)` with up to three sliders; formulas are read into a tree and worked out by the app, never run). Her instructions say to lead with a picture, graph, table or something to try where it makes the idea clearer, and to write prose where the answer is an argument or a story, deciding from the question and never from the subject's name. [worked-steps.png](evidence/worked-steps.png), [graph-slider.png](evidence/graph-slider.png) |
| A thinking picker and a "what to include" picker beside Send | One button beside Send opens both: **How hard Sylvie thinks** (Low, Medium, High; Low by default and sent with every message; kept on this device) and **Include in her replies** (Diagram, Graph, Table, Chart, Steps, Flashcards, Quiz, Checklist; up to six, kept for the conversation). The button shows the choice ("Graph +1", "Medium"). The server checks both against allowlists. [choices-panel.png](evidence/choices-panel.png) |
| No hardcoded maths; architecture only | Her canvas instructions were rewritten: 7,174 characters (from 10,653), no subject, exam board or worked example anywhere, and her tool descriptions lost their examples too. A test fails if a subject word or an "e.g." comes back. The rules that protect you (untrusted pages, proposals, personal details) are unchanged. |
| Order the vectors decks so you can start learning | Your prompt was run three times. With thinking, she made five branches (Foundations, Angles, Lines, Planes, Practice), each in study order, with real flip cards and a quiz, and every fact I checked was right. |

## Errors found and fixed

The 59 rows are the 52 errors and your 7 requests (31, 32, 44, 45, 53, 56, 57). Each has a test unless it is wording in her instructions; "live" means re-checked in the app after the fix.

| # | What was wrong | Fix | Live |
| --- | --- | --- | --- |
| 1 | Maths in the desktop app drew in Times: short absolute-value bars, unstretched brackets, plain `\mathbb`, `\vec` beside its letter, invisible `\boxed` | A maths font (STIX Two Math, Cambria Math) and a MathML polish pass (`math-markup.ts`) | Yes |
| 2 | Two searches at once put a step's sources two steps lower and the steps out of order | The layout settles the column: her order, each step level with its sources | Yes |
| 3 | Table columns did not line up and long cells ran off the card | Tables laid out by columns that wrap (`table-layout.ts`) | Yes |
| 4 | Source titles like "… - Skip to content" | Titles read part by part (`usableTitle`) | Yes |
| 5 | She said a page "couldn't be opened" when she had not tried one | Closing such a step returns the facts to her | Yes |
| 6 | She guessed the exam board | Her instructions: ask which course or exam first | Yes |
| 7 | A bare address was not a link | Bare http(s) addresses become links | Tests only |
| 8 | Fit framed her hidden window, not her cards | Fit includes her cards | Yes |
| 9 | Overview titles were tiny for bold titles | The overview size reaches every styled span | Yes |
| 10 | A choice like "Other — I'll type it" beside the real "say it in your words" | Dropped on the server | Yes |
| 11 | A real title was taken for a table fragment | The rule narrowed | Yes |
| 12 | She offered to search later instead of searching | Her instructions | Yes |
| 13 | The ask bar showed "DAILY_QUOTA_EXHAUSTED" | Plain words with when more messages come | Yes |
| 14 | She said she could not see a PDF page she had been given | The message notes what is shared; she checks on every message | Yes |
| 15 | The quiz said "(3 to answer)" with one left | Counts what is left | Yes |
| 16 | Copy failed on the desktop | A clipboard fallback | Yes |
| 17 | "Ask about this" did not give the ask bar the keyboard | It does | Yes |
| 18 | "Sylvie can see" chips cut to "C…" | Chips shrink by their label's length | Yes |
| 19 | New was hidden until a second conversation | Shown from the first | Yes |
| 20 | The compact-screen wording was wrong | Rewritten | Yes |
| 21 | A redirect to a 404 page was read as a page | Not-found pages fail the read | Yes |
| 22 | A reply opened with a literal "\n\n" | Trimmed on the server and in the reader | Yes |
| 23 | She filled an exam fact from memory | Her instructions: say she could not confirm it | Not re-run |
| 24 | A wrong worked example (a force on the wrong side of a pivot) | First a maths rule in her instructions, now removed (53); the general fix is thinking (52) | Superseded |
| 25 | A source titled "www" | Scraps of addresses are not titles | Yes |
| 26 | A slope diagram drawn wrongly | First a coordinate rule, now removed (53); her instructions ask her to plan a drawing | Superseded |
| 27 | Chart labels cut ("Missin") | Numbered bars and a key | Yes |
| 28 | Stop while thinking left a "Thinking" card for good | Nothing shown means nothing kept | Yes |
| 29 | Stop mid-answer stored "The request was cancelled." | What she wrote is kept, closed properly | Yes |
| 30 | The desktop proxy did not pass Stop to the server | It does | Yes |
| 31 | The centred "Sylvie · Follow · Window" pill (your request) | Side icons | Yes |
| 32 | Branches all came out of your question (your request) | Each card grows from the one it follows | Yes |
| 33 | A card for a PDF was placed before its `near=` arrived | The directive's first line waits until it is whole | Yes |
| 34 | A card beside a window was joined across the canvas | It grows from that window | Yes |
| 35 | Her answer repeated across rounds | Her instructions: one answer | Yes |
| 36 | On the canvas she would not call the tool for a quest | Her instructions: call it; the app shows a proposal | Yes |
| 37 | "Show Sylvie this page" hidden behind "+2" | "+N" opens Change, which offers it | Yes |
| 38 | Every refusal read "Sylf had a problem" | A refusal keeps its words | Yes |
| 39 | She said she had no web access | Her instructions | Yes |
| 40 | A bot check page was read as the page | It fails the read with the reason | Yes |
| 41 | Try again could not reread a link from an earlier message | Your earlier links count | Not re-run |
| 42 | The thinking and include pickers were half built (the subagent stopped) | Reviewed and kept; its tests pass | Yes |
| 43 | The side icons sat high in their bar | Each held by a centred view | Yes |
| 44 | Cards could not be grouped or ordered for learning (your request) | Branches chosen by her, laid out as lines | Yes |
| 45 | Dotted lines muddled with the dot grid (your request) | Dashes | Yes |
| 46 | A branch pushed down by a growing card left the next turn beside it | Each turn settles before the next is placed | Tests |
| 47 | `---` showed as text | Read as a divider | Tests |
| 48 | Flashcards came as plain "Front:/Back:" text; LaTeX with one backslash breaks or changes JSON (`\frac` read as a form feed) | Her instructions: flashcards and quizzes always in their fences; the reader keeps LaTeX backslashes | Yes (fenced decks since) |
| 49 | `branch=Dots and angles` read as "Dots" | An unquoted value runs to the next attribute | Tests |
| 50 | Every right answer was choice A | Choices shown shuffled, the same way every time | Fixture |
| 51 | After closing her last step she wrote the whole answer again, cards and all | The server holds a later round's first words until it can tell, and drops a round that restates her reply; closing a step tells her everything is shown | Yes |
| 52 | Without thinking: a quiz key contradicting its own working, "Recheck:" written into the quiz, a malformed question, 15 cards | Medium and High in the picker (right throughout on Medium); Low stays the default, at your choice | Yes |
| 53 | Her instructions leaned towards maths (your car drawing came with radii) | Rewritten without subjects or examples | Yes: "draw me a car" gave a clean drawing and one line on what makes it read as a car ([car-drawing.png](evidence/car-drawing.png)) |
| 54 | "Medium" cut to "Mediu…" in the picker | A wider panel | Yes |
| 55 | Worked steps and graphs were parsed but never drawn | Both drawn, and kept as words in a note | Yes |
| 56 | Tables needed sideways scrolling (your request) | Cards sized to content | Yes |
| 57 | The canvas filled up quickly (your request) | A world 16 times larger | Yes |
| 58 | A lone card said "Drawing · 1 of 1" | "n of m" only in a branch of several cards; the name alone only when there are several branches | Yes |
| 59 | In her window she wrote a proposal in words ("Proposed change (not yet applied): **Add task** — …"), so there was no Apply (1.11). Her history showed earlier proposals as words alone, and she copied them | Her history now says an earlier proposal came from a tool call that the app showed with Apply and Not now; her shared instructions say a change is proposed only by calling its tool. This also reaches the website, with your go-ahead | Yes: two task requests in a row in her window, each a proposal card, Not now pressed ([window-proposal-after-fix.png](evidence/window-proposal-after-fix.png)) |

## Not fixed, or not yet shown to work

| # | What | Why |
| --- | --- | --- |
| 5.10 | She said four sites listed the same boundaries after reading only one | Her instructions already forbid it; this is the model. |
| 5.14 | An exam fact from memory (a paper's length), labelled but wrong | Fix 23 not re-run live. |
| 5.15 | A bare address as a link | No live reply has had one outside code. |
| 2.13, X.3, X.4 | Pan smoothness with many cards, a screen-reader walk, reduced motion | Not done by hand; the desktop check's frames, keyboard and accessibility groups pass on the fixture. |
| 2.15 | The website showing a canvas conversation | Needs signing in on the website; its tests cover the hiding. |
| 3.7 | A turn that runs out of time | Needs a local code change to force; the route's tests cover it. |
| X.5 | The Android tablet | Needs your go-ahead. |
| — | Content slips that remain with thinking on: a tip in the graph run said the coefficient "doesn't move the crossing points" while giving roots that depend on it; a pulley drawing left the load unattached | The model; High thinking would help, at more cost. |
| — | A step she never marks done stays "To do" (pulley run) | Marking it done for her could claim work she did not do. |
| — | The website's daily-limit message says "midnight UTC"; the limit resets at your local midnight | Website copy; not changed (Q5). |

## For you to decide

Decided on 19 November: no Auto, Low by default (Medium and High for Pro users later, no lock yet); the window's proposals fixed; the tablet checks later. Still open:

1. **A canvas turn's weight (plan Q7).** Still 1 unit of the daily allowance. A Medium turn used about 16,000 output tokens against 4,000 on Low.
2. **The tablet (X.5),** when you want it run.

## Costs seen

| Turn | Rounds | Searches / pages | Tokens in (cached) / out | Time |
| --- | --- | --- | --- | --- |
| Vectors deck, Low (no thinking) | 1 | 0 / 0 | 4,735 (4,480) / 4,275 | 24 s |
| Vectors deck, Medium | 1 | 0 / 0 | 4,760 (0) / 16,375 | 86 s |
| Grade boundaries (E20) | 5 | 1 / 2 | 33,879 (29,696) / 1,252 | 21 s |
| Pulley with a picture from the web (E21, thinking on) | 8 | 2 / 2 | 63,793 (60,032) / 6,082 | 63 s |
| A page summary (E19) | 2 | 0 / 2 | 10,882 (9,216) / 242 | 8 s |

Her canvas instructions now cost about 1,800 tokens a turn instead of about 2,700, and they are cached after the first round.

## Checks run

| Check | Result |
| --- | --- |
| Native tests (`vitest run`) | 852 passed, 1 skipped |
| Server tests (`__tests__/ai`, `__tests__/planner/source-fetch-security`) | 723 passed, 3 skipped |
| Native typecheck, root typecheck alone | Pass |
| ESLint on every changed file | Clean |
| Desktop check: dock places, Sylvie blocks, canvas, workspace and research (fixture) | 121 of 121 |
| Desktop check, every group (fixture) | 393 of 393 |
| Web build | Built |

## What it leaves behind

- **Your Sylvie history:** the test conversations 204 to 234 (31), mostly titled by the prompts above ("Read this page and…", "My name is Sam Carter…": made-up details). Nothing else in your account changed: every proposal was answered **Not now**, and no quest was made.
- **Cleaned up:** my throwaway notes and test PDF, the local server's daily-limit exemption for your account, the temporary server entry in `.claude/launch.json`, and the app's local record, restored exactly to how you left it on 19 November before my runs that day (your "Sylvie can see" answer stays as you had it; the thinking choice my tests set is gone, so it is Low).
- **Not committed:** the driver and its run records in `scratch/stage-6-live/` (git-ignored).
