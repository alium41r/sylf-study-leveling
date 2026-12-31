# Sylf World

**Current contract** for the 3D world at `/world`: a small archipelago of voxel islands that a scholar explores and builds on, with a story that moves on as they study. It runs in the browser on computers only; phones, tablets and small windows get a notice.

World shares one economy with the rest of Sylf: its level is the Sylf level and its money is Sylph (see [One economy](#one-economy)). Time spent in World counts as study only at a desk with the timer running (see [Studying at a desk](#studying-at-a-desk)), and nothing done only in World pays XP or Sylph.

## The islands

| Island | What it is |
| --- | --- |
| Dawnreach | The hub: a plaza under a golden tree, a shrine, a waterfall and the ways to the other islands |
| Your island | The only one that can be built on. Reached by the west bridge |
| Library Isle | A two-storey library with many kinds of seats, and a reading garden |
| Market Isle | The merchant, who opens the Market |
| The far islet | A floating rock with one lamp, reached by gliding |

Ten echo stones with short stories are spread over the islands. Friends who are in World at the same time can see each other (see [Friends](#friends)).

## Where things live

| Path | Owns |
| --- | --- |
| `app/world/` | The page, the gate, the interface and its CSS. Never imports three.js or the engine statically |
| `app/world/loadEngine.ts` | The one dynamic import that brings in the engine, after Enter |
| `lib/world/contracts.ts` | The shapes every part agrees on. No three.js, React or browser globals |
| `lib/world/engine.ts`, `engine/` | The running world: load order, the frame loop, chunks, quality, saving and the state the interface reads |
| `lib/world/voxel/` | Grids, meshing, collision, ray picking and the saved cell format |
| `lib/world/gen/` | Islands, buildings, build pieces and blueprints, all generated from code |
| `lib/world/props/` | Placeable objects and furniture. An object without a cost is for the world's authors only |
| `lib/world/actors/`, `play/` | The avatar and its clothes, Sylvie, pets, gliders and trails; movement, cameras and input |
| `lib/world/render/`, `audio.ts` | Sky, light, water, weather and the one voxel material; synthesised sound with no files |
| `lib/world/build/` | Build Mode's tools, selection, undo journal and guided blueprints |
| `lib/world/ui/` | Pure helpers the interface may import: map pictures, shortcuts, hotbar, thumbnails |
| `lib/world/doc.ts`, `economy.ts` | The saved island with its limits, and the price of everything |
| `lib/world/server/`, `app/api/world/` | Loading, saving, earlier copies, buying, the story, jobs and goods |

Two rules keep the rest of the site light. Nothing under `app/world` may statically import three.js or the engine (`__tests__/world/gate.test.tsx` holds this one), and the mobile client imports none of the 3D code.

**Units.** 1 unit is 1 m, y is up and north is -z. Island ground uses 0.5 m cells on Dawnreach and 0.25 m cells for home and buildings. An avatar at yaw 0 faces -z; the front of an unturned prop is +z.

## One economy

| | Comes from | Goes to |
| --- | --- | --- |
| Level and XP | Study, Sylf quests, chapters, side quests, jobs, the candle | Opens chapters and goods |
| Sylph | The same, mostly from level-ups (300 times the new level) | The Market |
| Materials | The Market, the starter kit, levels, echoes, chapters | Building; taking something down gives all of it back |

- **Prices and rewards** are data: `lib/world/market/catalog.ts`, `market/goods.ts` and `lib/world/story/`. A request names things by id only; the server never reads a price from the browser.
- **All money moves through `world_pay_atomic`**, one `WorldReceipt` per key, so nothing is charged or paid twice. It keeps `User.sylph` and `UserStats.currency` equal and handles level-ups.
- **Every reward includes study the server checks** in settled sessions and finished quests, counted from the moment a chapter, side quest or job began. A high level skips nothing.
- **Materials are worked out, never stored:** what was received, minus the bill for what stands on the island (`economy.ts`). The server recalculates the bill on every save and refuses one above the allowance, unless it is no larger than what was already saved. It also refuses newly added clothes, objects, designs and block sets that are not owned.
- **Supplies** (streak shield, warm tea, day off, candle) are ordinary inventory rows that the rest of Sylf uses up (`server/stock.ts`).

## The story

*The Unwritten Book*, told by Sylvie at the golden tree: an opening, then seven chapters at levels 1, 3, 6, 10, 15, 20 and 25, then a page for each new rank. The text, tasks and rewards are in `lib/world/story/`; scenes play through `lib/world/engine/story.ts`; `engine/chapter.ts` decides how lit the world is. Chapter 5 drains the light and colour from everywhere but the Library, where its hours are studied. The Book (`J`) replaces the old journal. Which scenes were already told is remembered per device.

## The pet

It lives on the home island. `E` beside it offers Greet, Come with me, Sit here and Go home; it can also be called from the Locker. Where it was told to sit is saved. `lib/world/actors/pets.ts` lists the kinds, so another pet needs a model and a name. The dragon is the first.

## Studying at a desk

Sitting down at any desk opens the study timer over it as a see-through hologram, drawn from the sitter's eyes, so whoever is across the table stays in view. `T` goes straight to a desk from anywhere: across from a friend who is studying in the Library, or at a long table.

- It is the real timer. `app/world/components/desk/Desk.tsx` mounts `FocusScreen` with its own `target` and `renderTimer`; time, breaks, saving and rewards have no second implementation. The study tools come along.
- Standing up pauses the timer, and so does leaving World. Nothing but a desk counts time.
- A session running on this device is picked up by taking a desk. One running on another device has to be ended there or on the Focus page.
- The rest of the interface and its shortcut keys are away while seated, because the timer has its own keys. The world is drawn at 30 frames a second then.

## Friends

Friends (added in Social) who are in World at the same time see each other walk, sit, wave and wear what they own. Each has a name over their head, with their study clock while they are at a desk. The friends panel (`F`) lists them and goes to them. `E` beside one waves.

- There is no game server. Each person publishes on one private Supabase Realtime channel, `world:<user id>`, and listens to those of their friends. Only the owner may publish and only accepted, unblocked friends may read; the database decides (`20261231120000_sylf_world_company`).
- `GET /api/world/company` lists whom to listen to and what this person shares. The Social privacy settings for online status and current session apply here.
- `lib/world/company/protocol.ts` reads every message as hostile. At most twelve friends are drawn. Nothing about them is stored.
- Without Realtime configured, World works alone. Nobody else's island can be visited, and strangers never see each other.

## The Market and the Locker

The Market (`K`, or the merchant) and the Locker (`L`, or the chest at home) exist only inside World. `/shop`, `/inventory` and `/locker` lead to `/world?open=market` and `/world?open=locker`; `&item=<sku>` opens the Market on one thing. The old tables and what people own in them are kept.

## Saving

- One `WorldIsland` row per scholar holds the island as a `WorldDoc`. `WorldIslandVersion` keeps the newest twelve earlier copies. Both tables are server-only: row level security is on with no policies, and the client roles have no grants. Migration: `20261222000000_sylf_world_islands`. Progress, receipts, jobs and side quests follow the same rules (`20261223000000_sylf_world_progress`, `20261231000000_sylf_world_candle`). Friends have no table.
- `GET` and `PUT /api/world` load and save; `/api/world/history` lists earlier copies and puts one back. The session decides whose island it is. `parseWorldDoc` in `doc.ts` is the one reader for every copy and treats its input as hostile.
- Each save names the revision it was based on. If the island changed elsewhere, the scholar chooses which one to keep.
- Every save is first written to the device, and that copy is dropped only when the server has confirmed it.
- A draft stays on the device and is never sent until it is kept.

## The interface

It is built from Aloft's tokens and kit (`app/components/aloft/ui.tsx`) plus World's own small kit in `app/world/components/kit`. No fixed colours, and no branching on the theme's id.

The world gets the space. In Build Mode the resting interface covers at most 7% of a 1440 by 900 window and 9% of a 1280 by 720 one. Tools sit in one dock, cards stand beside the thing they are about, and H hides everything.

The map is painted from the islands' own blocks, seen from above (`lib/world/ui/topdown.ts`), so a new building appears on it without any drawing. The sky behind it copies the keys in `render/sky.ts`, and a test keeps the two equal.

## Performance

Islands are generated and meshed in a worker, with a fallback on the page if it is slow or fails. Objects are instanced. Quality steps down when frames stay slow and back up only after a long smooth spell.

## Working on it

- Tests: `npm run test -- --run __tests__/world`.
- Payments, against a throwaway PostgreSQL: `__tests__/backend/postgres/world-*.postgres.ts`.
- The running world needs a signed-in account and the database, so check it with `npm run dev` at `/world`.
- After changing Dawnreach's look, replace the gate's picture, `public/world/gate.webp`.
- Navigation in and out of World, and its two switches, are described in [Spaces navigation](../web/navigation/README.md).

## Market goods across Sylf

What was bought is read by the rest of the web app through one cached call, [`useWorldGoods`](../../app/components/world/useWorldGoods.ts) (`GET /api/world/goods`). Until it answers, and whenever it fails, everything reads as not bought, so the timer, settlement, themes and sounds behave as they always did. A theme or animation already chosen stays chosen.

- **Appearance.** Lantern Night, Golden Tree and Moon Garden are theme data in [`lib/aloft/market-themes.ts`](../../lib/aloft/market-themes.ts); choosing an owned one keeps it as a saved theme. Liquid Glass, Arcane and Skybreak can be previewed by anyone and chosen once owned.
- **World sounds.** Four Web Audio soundscapes ([`lib/acoustics/world-sounds.ts`](../../lib/acoustics/world-sounds.ts)) in the timer's sound tool; without them, one 15 second try of each per visit.
- **Candle and desk companion.** Beside the solo Focus timer, hidden in Super Simple and study rooms. The candle's XP is collected after a session settles and named in the session toast. The pet has its switch in the tool dock and holds still with reduced motion or low power.
- **Day off.** The calendar's rest day button says when it will use one.
