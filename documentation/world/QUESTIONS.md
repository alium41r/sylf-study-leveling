# Sylf World: decisions and what is left

Updated 31 December 2026. The earlier questions were handed back to be decided here, and were.

## Decided

- **Themes and animations that are now sold.** Three looks stay locked (Liquid Glass, Arcane, Skybreak). Whoever uses one keeps it, and nothing that helps with studying is locked.
- **Sylf Native** keeps offering those themes free.
- **Old addresses.** `/api/shop`, `/api/shop/purchase`, `/api/inventory/equip` and the page `/companion-prototype` had no use left and are gone. `/shop`, `/inventory` and `/locker` still lead into World, so old links work.
- **The landing page** is left as it is.
- **Story scenes already heard** are remembered on each device. Progress and rewards are on the server and are never repeated.
- **Not built:** renaming a saved design, mirroring terrain tools or whole plans, and the candle and desk pet in Focus Parties.

## Only the owner can do

- **Merge into `main`.** All of World is on the branch `sylf-world`. Nothing was merged or pushed.
- **Listen to the four World sounds** in the timer's sound tool. They were measured, never heard.
- **See World signed in** on a real account, with a friend on a second one. It was played by two made-up people on a throwaway database.

## Failing tests that are not from World

Fourteen tests fail on this branch for reasons `main` shares. Ten were confirmed on a clean `main`: `backdrop-filter-pairs` (1),
`web-background-hygiene` (2), `deferred-loading` (1), `level-up-celebration` (1), `phase5-background-hygiene` (3), `focus-tools` (1) and
`phase3-cache-wiring` (1). Four come from files or lines that are identical to `main`: `sylvie-canvas-instructions` (2), `studio-mobile` (1) and
`accepted-session-cache` (1).
