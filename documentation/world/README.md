# Sylf World

**Current contract** for the 3D world at `/world`: a small archipelago of voxel islands that a scholar explores and builds on. Study time becomes building materials. It runs in the browser on computers only; phones, tablets and small windows get a notice.

World takes nothing from the study system and gives nothing back to it. Time in World never counts as study, and it never changes XP, Sylph, sessions or quests. It pauses while a study session is running (`lib/world/ui/session.ts`).

## The islands

| Island | What it is |
| --- | --- |
| Dawnreach | The hub: a plaza under a golden tree, a shrine, a waterfall and the ways to the other islands |
| Your island | The only one that can be built on. Reached by the west bridge |
| Library Isle | A two-storey library with many kinds of seats, and a reading garden |
| Market Isle | The merchant's house and stalls. Nothing is sold there yet |

Ten echo stones with short stories are spread over the islands. World is single-player. Seat ids name their group and place, so live company could be added later without renaming them.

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
| `lib/world/actors/`, `play/` | The avatar, the dragon and the glider; movement, cameras and input |
| `lib/world/render/`, `audio.ts` | Sky, light, water, weather and the one voxel material; synthesised sound with no files |
| `lib/world/build/` | Build Mode's tools, selection, undo journal and guided blueprints |
| `lib/world/ui/` | Pure helpers the interface may import: map pictures, shortcuts, hotbar, thumbnails |
| `lib/world/doc.ts`, `economy.ts` | The saved island with its limits, and the price of everything |
| `lib/world/server/`, `app/api/world/` | Loading, saving and earlier copies |

Two rules keep the rest of the site light. Nothing under `app/world` may statically import three.js or the engine (`__tests__/world/gate.test.tsx` holds this one), and the mobile client imports none of the 3D code.

**Units.** 1 unit is 1 m, y is up and north is -z. Island ground uses 0.5 m cells on Dawnreach and 0.25 m cells for home and buildings. An avatar at yaw 0 faces -z; the front of an unturned prop is +z.

## Materials

Materials are worked out, never stored: what a scholar has is what their study has earned minus the bill for what stands on their island (`lib/world/economy.ts`). Removing something therefore gives it all back, and undo cannot create anything. The server recalculates the bill on every save and refuses one that costs more than the allowance, unless it is no larger than what was already saved.

## Saving

- One `WorldIsland` row per scholar holds the island as a `WorldDoc`. `WorldIslandVersion` keeps the newest twelve earlier copies. Both tables are server-only: row level security is on with no policies, and the client roles have no grants. Migration: `20261222000000_sylf_world_islands`.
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
- The running world needs a signed-in account and the database, so check it with `npm run dev` at `/world`.
- After changing Dawnreach's look, replace the gate's picture, `public/world/gate.webp`.
- Navigation in and out of World, and its two switches, are described in [Spaces navigation](../web/navigation/README.md).

## Market goods across Sylf

What was bought is read by the rest of the web app through one cached call, [`useWorldGoods`](../../app/components/world/useWorldGoods.ts) (`GET /api/world/goods`). Until it answers, and whenever it fails, everything reads as not bought, so the timer, settlement, themes and sounds behave as they always did. A theme or animation already chosen stays chosen.

- **Appearance.** Lantern Night, Golden Tree and Moon Garden are theme data in [`lib/aloft/market-themes.ts`](../../lib/aloft/market-themes.ts); choosing an owned one keeps it as a saved theme. Liquid Glass, Arcane and Skybreak can be previewed by anyone and chosen once owned.
- **World sounds.** Four Web Audio soundscapes ([`lib/acoustics/world-sounds.ts`](../../lib/acoustics/world-sounds.ts)) in the timer's sound tool; without them, one 15 second try of each per visit.
- **Candle and desk companion.** Beside the solo Focus timer, hidden in Super Simple and study rooms. The candle's XP is collected after a session settles and named in the session toast. The pet has its switch in the tool dock and holds still with reduced motion or low power.
- **Day off.** The calendar's rest day button says when it will use one.
