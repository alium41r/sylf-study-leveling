# Objectives board (web)

Goals and quests on one page, at `/goals`. A goal contains quests; a quest without a goal is standalone. `/quests` and `/goals?tab=quests` still work and land on the quests part of the same page.

## Layout

Three panes of equal height on a four-column grid, so three quarters of the page is goals and their quests:

| Board width (container, not viewport) | Arrangement |
| --- | --- |
| 1080px and up | Goals (1 column), open goal (2 columns), standalone quests (1 column). Panes scroll inside; the page does not. |
| 680 to 1079px | Goals and open goal side by side, standalone below at full width. |
| Below 680px | One column, page scroll: goals as a sideways snap rail, then the open goal, then standalone. |

- **Goals pane.** One card per goal: colour, title, deadline, and the **quest track**, a bar with one segment per quest (filled when done). Opening a goal fills the middle pane. The open goal is in the address as `?goal=<id>`.
- **Open goal.** Title, deadline, what is left, a quick-add line, and its quests. The first six show; "Show all N" reveals the rest.
- **Standalone.** The weekly quest as a slim strip, a quick-add line, and quests without a goal.

## Header and page

- The header has the title, one summary line ("3 active goals, 12 open quests, 4 due"), and the actions New quest, New goal and Select. On phones it is one line: the title, a Select icon and a labelled New goal button; New quest is hidden there because quick add covers it.
- On wide screens the shell floats the immersive-mode button at the top right; the header keeps clear of it.
- The page is at most 1600px wide and centred. The layout answers to the width of the board (a size container named `board`), not the viewport. From 1080px the board fills the viewport height with no page scroll, with a minimum of 520px so short windows scroll instead of crushing the panes.
- With no goals and no quests the three panes give way to one welcome block with "Create a goal" and "Add a quest".
- Loading shows a skeleton with the same grid, so nothing moves when data arrives (`app/goals/loading.tsx` uses the same component). A failed first load shows an error with Try again. If a refresh fails but older data is on screen, a quiet "Showing saved data" line offers Retry.
- Links: `?goal=<id>` opens a goal, `?tab=quests` (from the Dashboard, Calendar and Planner) scrolls to the standalone pane once on a narrow board when no goal is named, and `?tab=skill-tree` goes to `/goals`.
- Super Simple mode hides the summary and Select. Creating, completing and the three panes stay.

## Linking

- The header owns creating goals and quests with the full form. Panes have no plus buttons of their own; the quick-add line's "More options" button opens the same quest form, and the empty Goals pane keeps its "Create a goal" button.
- Typing in a pane's quick-add line creates the quest there: inside the open goal, or standalone. Enter keeps the line focused for the next one. Quick add dates the quest today, or the next day that is not a rest day, and the notice names that day ("Today is a rest day. Added for Tue 22 Dec."). A date picked in the full form is never moved: a rest day is refused with an error.
- The full form has a goal picker, and works for editing too, so any quest can be relinked or made standalone.
- A new goal can start with a list of first quests and can adopt existing standalone quests.
- On a mouse, quests drag onto a goal card, or onto the standalone pane to unlink. Selection plus "Move" does the same by touch or keyboard.
- Quests and goals the Planner owns (`isPlanned`) can be completed but not edited, moved or deleted here. A planned goal's pane shows no Edit or Delete, and its quick add is replaced by one line saying to add quests in the Planner.

## Selecting and deleting

Select mode covers goals and quests at once. Scopes: everything, all goals, this goal's quests, standalone, finished. Escape leaves select mode (not while typing in a field), and Cmd/Ctrl+A selects everything while it is on. The selection bar stays above the bottom navigation and the page leaves room for it. The selection is kept while switching goals. Entering select mode moves focus to the selection bar, and leaving it returns focus to the header Select button. Deleting always confirms with exact counts, and deleting one goal or one quest from its own screen uses the same confirmation. When goals are included the student chooses between deleting their quests too and keeping them as standalone.

`POST /api/objectives/bulk` applies a delete or a move in one transaction. Planner-owned items are skipped and reported in `skipped`; the rest still goes through.

Finishing a goal that belongs to a newer (v2) plan is refused by the server; the board shows the Planner message instead of a generic error. Other Planner conflicts (version or protocol) read "This quest changed somewhere else. Try again."

## Notices

The selection bar and the notice render on `document.body` (`BodyPortal.tsx`), because the shell gives `<main>` its own stacking context and the floating companion would otherwise cover their buttons.

Results of bulk deletes and moves, finishing a goal (with Undo), and failed writes appear in one small notice above the bottom navigation. It is announced to screen readers, hides after five seconds (ten with Undo), pauses while hovered or focused, and can be dismissed. A move that changes nothing says "Already in X." Completing a quest updates at once; a failure puts it back and says why.

## Code

| Part | Where |
| --- | --- |
| Screen: state, URL, select mode, notices | `app/goals/components/GoalsScreen.tsx` |
| Header, notice, skeleton, layout CSS | `app/goals/board/BoardHeader.tsx`, `BoardNotice.tsx`, `BoardSkeleton.tsx`, `Board.module.css` |
| Panes, rows, selection bar | `GoalsPane.tsx`, `GoalCard.tsx`, `GoalDetailPane.tsx`, `StandalonePane.tsx`, `QuestList.tsx`, `QuestRow.tsx`, `QuickAdd.tsx`, `SelectionBar.tsx`, `Pane.tsx`, `BodyPortal.tsx` |
| Sheets | `GoalSheet.tsx`, `QuestSheet.tsx`, `DeleteSheet.tsx`, `MoveSheet.tsx`, with `GoalPicker.tsx` and `sheet-parts.tsx` |
| Shared helpers | `model.ts` (pure logic), `goal-ui.tsx` (goal colour and deadline), `drag.ts` (quest drag and drop), `shared.module.css` |
| Data and writes | `app/goals/board/useObjectivesBoard.ts`; shared types in `types.ts` |
| Bulk endpoint | `app/api/objectives/bulk`, `lib/objectives/bulk.ts` |
