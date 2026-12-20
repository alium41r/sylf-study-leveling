# Level-up and rank-up celebrations (web)

The current contract for what plays when a scholar gains a level or a rank on the web. Detection, queueing and the notification preference
belong to [`LevelUpProvider.tsx`](../../app/components/LevelUpProvider.tsx) and did not change. Sylf Native has its own text notice and none of this.

## The two pairs

| Style (`CelebrationStyle`) | Level up | Rank up |
| --- | --- | --- |
| `starfall` (default) | **Starfall.** The scholar's recent sessions fall as stars in their subject colors, strike, and leave the new level. Each level has its own constellation. | **The Gate.** A block gate builds itself, opens, and the camera goes through to the rank. It grows grander with each rank. |
| `skybreak` | **The Inhale.** The page's own cards are drawn into one point, then blown back into place around the new level. | **Skybreak.** The page cracks and falls away. Behind it a sea of block clouds ripples up, and the rank rises through it until the sun stands behind the letter. |

Rank colors come from [`rank-skies.ts`](../../lib/celebration/rank-skies.ts), one sky per rank. Monarch's sun is eclipsed.

Starfall, The Gate and Skybreak keep their own night or sky in every theme and mode, with pale words on dark. The Inhale happens on the
page, so it wears the theme's colors. The Sylf logo is not used in any of them.

## Choosing one

System Hub → Appearance → **Level-up animation** ([`CelebrationCard.tsx`](../../app/settings/appearance/components/CelebrationCard.tsx)). The choice is per device, in
`localStorage` under `sylf.web.celebration.v1`, and shared between tabs. "Play level up" and "Play rank up" call `previewCelebration`, which
awards nothing and is never reported through `lastLevelUp`.

## Who sees something else

- **Reduced motion:** the still celebration in [`LevelUpOverlay.tsx`](../../app/components/LevelUpOverlay.tsx). The picker says so.
- **No WebGL2, or it fails to start:** the same still celebration.
- **[Super Simple](super-simple-mode.md):** no celebration, and no picker.

## How it is built

- [`CelebrationStage.tsx`](../../app/components/celebration/CelebrationStage.tsx) holds the only clock. Every sequence is a pure function of time, so it can be held at any moment.
- [`timing.ts`](../../lib/celebration/timing.ts) holds every beat. The canvas, the page pieces and the words all read it.
- [`show.ts`](../../app/components/celebration/show.ts) picks the scene, owns its canvas, and lowers the drawing resolution if frames come slowly.
- `gl/` is plain WebGL2 with no added dependency. The Gate ([`gate-mesh.ts`](../../app/components/celebration/gl/gate-mesh.ts)) and the clouds ([`cloud-mesh.ts`](../../app/components/celebration/gl/cloud-mesh.ts)) are real 3D blocks under one shared camera.
- The Inhale moves the real page with paused animations and cancels them afterward. Skybreak breaks a picture of the page, never the page.
- The first press or key skips to the end of the sequence, the next one closes it. Escape always closes it.

## Looking at them

The [QA harness](../../scripts/qa/celebrations/README.md) draws contact sheets, holds any moment, and measures frames. It needs no sign-in.

Frame cost with the block clouds, 20 December 2026, 8 GB M1, drawn at 1918x1199: Skybreak about 9 ms (worst 15.7), The Gate 6 to 11 ms (worst 12.1).
A frame has 16.7 ms at 60 a second.
