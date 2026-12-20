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

## Linking

- Typing in a pane's quick-add line creates the quest there: inside the open goal, or standalone. Enter keeps the line focused for the next one.
- The full form has a goal picker, and works for editing too, so any quest can be relinked or made standalone.
- A new goal can start with a list of first quests and can adopt existing standalone quests.
- On a mouse, quests drag onto a goal card, or onto the standalone pane to unlink. Selection plus "Move" does the same by touch or keyboard.
- Quests and goals the Planner owns (`isPlanned`) can be completed but not edited, moved or deleted here.

## Selecting and deleting

Select mode covers goals and quests at once. Scopes: everything, all goals, this goal's quests, standalone, finished. Deleting always confirms with exact counts. When goals are included the student chooses between deleting their quests too and keeping them as standalone.

`POST /api/objectives/bulk` applies a delete or a move in one transaction. Planner-owned items are skipped and reported in `skipped`; the rest still goes through.
