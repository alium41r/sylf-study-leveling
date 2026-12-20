# Objectives board QA

Renders the real `GoalsScreen` (`app/goals/components/GoalsScreen`) inside `NavigationProvider` (initial path `/goals`), `AloftProvider`, `ThemeProvider`, `AuthProvider`, `GlobalSystemWrapper` and `SylfAppShell`. A fake in-page `fetch` (`fake-network.ts`) answers the `/api` calls from an in-memory dataset, so no Next server or database is needed. Nothing here is imported by production.

```
npx vite --config scripts/qa/objectives/vite.config.mjs          # dev, http://127.0.0.1:4391/
npx vite build --config scripts/qa/objectives/vite.config.mjs    # writes to the scratchpad objectives-qa directory
npx vite preview --config scripts/qa/objectives/vite.config.mjs
```

## Query parameters

| Parameter | Values |
| --- | --- |
| `data` | `full` (default), `empty`, `one`, `many` (30 goals, 300 quests), `error` (goal, quest and bulk calls answer 500) |
| `mode` | `dark` (default), `light` |
| `preset` | `signature` (default), `liquid`, `studio`, `arcane`, `voxel`, `cozy`, `student` |
| `accent`, `background` | `%23rrggbb`; the background applies to the chosen mode |
| `simple` | `1` turns Super Simple on |
| `latency` | Milliseconds added to every call (default 40) |

Every load resets the look to dark Sylf Signature unless a parameter says otherwise. Example: `/?data=many&mode=light&preset=cozy&simple=1`.

## Fake API

Reads: `/api/user/stats`, `/api/subjects`, `/api/goals`, `/api/quests?all=true`, `/api/quests/weekly`. Writes: POST and PATCH `/api/goals`, DELETE `/api/goals/:id`, POST, PATCH and DELETE `/api/quests`, POST `/api/objectives/bulk` (`BulkRequest` and `BulkResponse` from `app/goals/board/types.ts`). Planner-owned rows (`isPlanned`) answer 409 like the real routes, except completing a quest and finishing a goal. A reload restores the seed. Dates are relative to the real today.

The `full` data has six goals: overdue, no date, planned, finished, very long title and description, and one with no quests, plus nine standalone quests.
