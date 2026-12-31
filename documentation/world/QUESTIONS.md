# Sylf World: questions for the owner

Written during the night of 31 December 2026. Nothing here stopped the work: each question says what was done in the meantime.

## Needs your yes

1. **Merge into `main`?** All of World is on the branch `sylf-world`. Nothing was merged or pushed.
2. ~~**Run a production build?**~~ Answered 31 December 2026: it was run and passes. World itself was not opened signed in on that build.

## Choices made for you

3. **Existing extras that are now sold.** You allowed locking some things that were already in the app. Only three were chosen, all of them
   looks: the Liquid Glass theme, the Arcane theme and the Skybreak level-up animation. Anyone can still preview them, and whoever uses one now
   keeps it. Nothing that helps with studying was locked. Is that the right amount?
4. **Sylf Native still offers those themes free.** Only the web app asks for them. Should Native follow?

## Only you can check

5. **The four World sounds.** They were measured (no clipping, steady level) but never heard. Please listen to each for a minute in the timer's sound tool.
6. **World on your own account.** The story, Market and timer extras were played in the real app with a made-up player and a throwaway database,
   because signing in is yours to do. A photo hung on a wall was saved and chosen, but its picture could not be seen there: that copy has no
   file storage.

## Smaller things, to decide when you like

7. **The landing page still shows the old Locker** (`JourneyLanding.tsx`, "Identity · Character studio"). It needs a new picture taken on your
   account. Which would you rather show there: the new Locker, or your island?
8. **The old purchase address `POST /api/shop/purchase` still works**, though no screen uses it any more. Remove it?
9. **Which story scenes you have already heard is kept on each device.** On a second computer the current chapter's opening may be told again.
   Progress and rewards are on the server and are never repeated.
10. **Not built:** renaming a saved design, mirroring terrain tools or whole plans, and the candle and desk pet in Focus Parties (they appear on
    the solo timer only).

## Known before World

Ten tests fail on this branch, and the same ten fail on a clean `main`: `backdrop-filter-pairs` (1), `web-background-hygiene` (2),
`deferred-loading` (1), `level-up-celebration` (1), `phase5-background-hygiene` (3), `focus-tools` (1) and `phase3-cache-wiring` (1).
