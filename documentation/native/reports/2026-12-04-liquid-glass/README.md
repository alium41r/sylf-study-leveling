# Liquid Glass — build and verification report

**4 December 2026, branch `native/liquid-glass` from `main` (`a0c37b1d`).** The contract is the [Liquid Glass guide](../../design/liquid-glass.md); the decisions are [ADR 0020](../../decisions/0020-liquid-glass.md). This report covers what was built, how it was checked, what the checks found, and what is not yet verified.

## What was built

| Area | Change |
| --- | --- |
| Theme data | The Liquid Glass preset, second in the theme list; new axis options Glass (type scale), Liquid (corners, capsule controls), Glass (material, with its `GlassSpec`), Droplet (marker), Fluid (motion, `liquid`), Liquid (icons) |
| Engine | `theme/glass.ts`: backdrop modes, the light solve and the float-opacity solve; firmer glass ink targets in `color/palette.ts`; `theme.glass`, `theme.gloss` and `surface(level, radius, { backdrop })` in `resolve.ts`; the renderer probe (`runtime/glass-support`) and Reduce Transparency signals (`runtime/system`) |
| Desktop lens | `runtime/glass-lens.web.ts` (displacement map, SVG filter, cache), `useGlassLens` |
| Light | `GlassTouch`, `GlassHover` and `LiquidLens` (`primitives/GlassLight.tsx`), wired into `Press` and `Segmented` |
| Motion | `surfaceOpacity` and `emergeScale` (`runtime/motion.ts`); the droplet's flow flight (`Marker.tsx`); emerging Popover, Menu, Dialog, Spotlight and notices (`Overlays.tsx`); the glass Toggle and Slider |
| Controls and icons | Capsule buttons, chips and tabs, round icon buttons, sheen on fills; the Liquid icon set with glass bodies (`icons.tsx`) |
| App | Reduce transparency in Account › Appearance and Theme Studio; the lens and emerge on the Spaces switcher and the timer dock; `backdrop: "none"` for Workspace windows and drag outlines in the Plan studio; Showcase chapter 17 |
| Checks | Liquid Glass in every Electron check's theme list; a glass section in `design-check` (frames, lens applied, menu never fades, solid under Reduce Transparency, four screenshots); Liquid Glass in `android-design-check` (not run) |

## Verification

All commands run in `native/` on the Mac (M1, 8 GB), Electron 45.1.0 (Chrome 156).

| Check | Result |
| --- | --- |
| `npm run test` | 87 files, 1,020 passed, 1 skipped. New: `theme/glass.test.ts` (13 tests) |
| Legibility sweep | 4,000 random ground and accent pairs, all presences, live and frosted, run once: every role on floating and content glass keeps its floor. The suite keeps 80 pairs per run |
| `npm run lint` | Clean |
| Typecheck, desktop project | Clean |
| Typecheck, root project | One error, also on `main`: `Press.test.ts` imports `react-dom/server`, which has no type declarations. Not introduced here |
| `check:boundaries`, `check:single-copy` | No violations |
| `check:perf-budgets` | No violations (Home chunk 48.8 KB of 75 KB) |
| `desktop:design-check` | Passed, all 23 checks, including the four new glass checks ([JSON](evidence/electron-design-check.json)) |

### Design check numbers

| Measure | Signature marker | Liquid Glass lens |
| --- | --- | --- |
| Frame time while the selection moves every 240 ms, p50 / p95 / max | 16.7 / 18.2 / 18.6 ms | 16.7 / 18.4 / 18.6 ms |

- **Lens applied:** two floating surfaces in chapter 17 carry an SVG lens filter, and two filters exist in the document.
- **Menu never fades:** 60 ms after opening, no ancestor of the glass menu has opacity below 1; it is at 37% × 39% scale, emerging (the extra height is the liquid pull along its axis).
- **Reduce transparency:** with the system's `prefers-reduced-transparency: reduce` emulated, no element blurs its backdrop and the chapter reports solid glass at 100%.
- **Theme switches:** 46 to 58 ms each across eight switches, against a 300 ms budget.
- **Memory:** Electron's working set over four runs was 529 to 588 MB across four processes (538 MB in the final run), within the run-to-run spread; no comparison with `main` was taken.
- No console errors.

### Screenshots

| | |
| --- | --- |
| Night, live glass over vivid content ![](evidence/glass-dark.jpg) | Day ![](evidence/glass-light.jpg) |
| Custom colors (accent `#FF5A1F`, grounds `#FFF4E0` / `#140A24`) ![](evidence/glass-custom-colors.jpg) | The glass menu emerging over glass ![](evidence/glass-menu.jpg) |
| Controls, Day ![](evidence/theme-liquid-light-controls.jpg) | Controls, Night ![](evidence/theme-liquid-dark-controls.jpg) |
| Overlays, Day ![](evidence/theme-liquid-light-overlays.jpg) | Overlays, Night ![](evidence/theme-liquid-dark-overlays.jpg) |
| Theme Studio, Day ![](evidence/theme-liquid-light-studio.jpg) | Theme Studio, Night ![](evidence/theme-liquid-dark-studio.jpg) |
| System Reduce Transparency: solid glass ![](evidence/glass-reduced-transparency.jpg) | |

Images are JPEG at quality 82, converted from the check's PNGs.

## What the checks found, and what changed

1. **Sheen could cost text its contrast on mid-tone grounds.** The new legibility test failed for a violet ground (`#723DED`, vivid, accent `#ECC456`): white ink only just clears 4.5:1 there, and the sheen at its peak took it to 4.17:1 even on fully opaque glass. The engine now solves the light before the tint (`solveLight`): the sheen and accent glow weaken in quarter steps until every role holds, and the glow is now part of the solve. On the Liquid Glass theme's own grounds the light keeps its full strength, and the solved tints did not change (35% Night, 57% Day on desktop).
2. **Every desktop `Press` had gained two shared values** for the pointer light, in every theme. `Press.test.ts`, the Reanimated overhead guard, caught it. The pointer position now lives in a plain ref, and `GlassHover` owns its shared values only while it is mounted.
3. **The lens stub tripped lint** (unused parameters); it now follows the other native stubs' typed-constant form.
4. **The Showcase menu was built from buttons**, which centered its items; it now uses the real `Menu`, so the screenshot shows what the app ships.

Earlier, during the build: fading live glass showed it unblurred and then snapping (Chromium's backdrop root), which led to emerging instead; refraction was invisible when applied to the blurred image, so the rim now bends the sharp backdrop; and the first tints were too opaque to read as glass, which led to firmer glass inks and the compression ranges.

## Not verified

- **Tablet and iOS.** Liquid Glass has not run on the Galaxy Tab S9 FE or an iPhone; frosted glass is covered by the unit tests and the solve only. The checks are on the [tablet checklist](../../handoffs/tablet-checklist.md#liquid-glass-4-december-2026-unrun), and `android-design-check` now includes the theme.
- **Software-rendered desktops** (the frosted fallback on desktop) were not exercised on a real machine without a GPU.
- **Windows and Linux** Electron builds were not run. Reduce Transparency was checked through Chromium's emulated media feature, not by changing the macOS setting.
- Home, Spaces, Workspace, World and session checks list Liquid Glass but were not run in this pass; the design check covers the shared components they use.
