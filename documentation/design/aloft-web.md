# Aloft on the web

The Aloft design system is shared by Sylf Native and the website. The engine is one codebase, in [`lib/aloft/`](../../lib/aloft): the OKLCH palette solver with its contrast guarantees, the axes and presets, the glass solver, the preference model and store, and the web compiler. Sylf Native consumes it in place through `@sylf/shared` (`aloft` namespace), and `native/packages/design-system` re-exports it; `native/tooling/checks/check-boundaries.mjs` enforces that boundary. Components never branch on a theme id: a new personality is data in [`presets.ts`](../../lib/aloft/presets.ts).

## What the web does with a theme

[`lib/aloft/css.ts`](../../lib/aloft/css.ts) compiles resolved axes into CSS custom properties and `data-aloft-*` attributes on `<html>`:

- `--aloft-*` tokens (palette, radii, borders, shadows, type ramp, density, motion, glass, marker, icon drawing);
- the legacy semantic tokens the app already styles with (`--app-canvas`, `--bg-*`, `--surface-*`, `--text-*`, `--border-*`, `--accent-*`, `--status-*`, `--glass-*`), so existing pages recolor without per-page work;
- Tailwind v4 theme variables (`--radius-*`, `--shadow-*`, `--spacing`, `--font-sans|serif|mono`), so utility classes follow the theme;
- `data-mode`, `data-surface-polarity` and the `dark` class for older selectors.

Runtime pieces live in [`app/components/aloft/`](../../app/components/aloft): `AloftProvider` (store, browser access preferences, applies the compiled theme), `ThemeScope` (a subtree that wears other axes: used for real previews), `AloftAccountSync`, and the component kit in `ui.tsx` (Segmented, ChipGroup, CardGroup, Slider, Toggle, Marker and others).

First paint: `app/layout.tsx` ships the default theme (Voxel, `DEFAULT_PRESET_ID`) as a server stylesheet keyed by polarity, the bundled font faces, and `ALOFT_BOOT_SCRIPT`, which puts the last compiled theme (a snapshot in `localStorage`) on the document before React mounts. The Vite/Capacitor client gets the same three pieces from `aloftShellPlugin` in [`mobile/vite.config.ts`](../../mobile/vite.config.ts), and mounts `AloftProvider` in `MobileApp`.

Fonts are the OFL families from Native, served from `public/fonts/aloft/` (licenses beside them). No request goes to a font CDN. Pages use `var(--aloft-font-voice|interface|instrument)`; `font-serif` and `font-mono` map to voice and instrument.

## Appearance (System Hub)

[Appearance](../../app/settings/appearance/components/AppearanceSettingsScreen.tsx) is the Theme Studio, laid out as a theme carousel stage plus grouped axis tiles that open in sheets (shared [hub kit](../../app/settings/components/hub/index.ts)): the six themes of Sylf Native (Voxel, Liquid Glass, Studio, Arcane, Cozy, Student), all fifteen axes, saved themes, recents, undo/redo and the access preferences (contrast, motion, transparency, text size). Gestures preview live and commit on release, so one drag is one undo step.

Persistence:

| What | Where |
| --- | --- |
| The whole theme preference | This device, `localStorage` key `sylf.aloft.web.v1`, shared across tabs |
| Accent and the ground of the mode in use | The account, through `/api/cosmetics` (`THEME`, `BACKGROUND`), the same two values Sylf Native syncs |
| Legacy `app_theme`, `app_background`, `app_mode` | Imported once on first run, then mirrored for older readers |

A failed account save is reported as "applied here, not yet saved to your account" and can be retried. Everything else in a theme stays on the device, as in Native.

## Contrast

Text reaches 4.5:1 and marks, rings and control edges 3:1 in every preset, mode and contrast setting, including awkward custom colours: `__tests__/lib/aloft/contrast.test.ts` checks each pairing the kit draws. Disabled controls are exempt. On floating Liquid Glass the faintest ink is only guaranteed 3:1, because more would cost the glass its clarity.

## Liquid Glass

Liquid Glass is clear water, not a frosted pane. The material (`MATERIALS.glass` in `lib/aloft/axes.ts`) keeps the body lightly diffused (8 px blur) and nearly untinted, squeezes the backdrop into a narrow gray band so the scene stays visible while text keeps its contrast (the legibility solve in `lib/aloft/glass.ts` still guarantees it, over the brightest and darkest thing that can sit behind), and puts the optics at the rim.

On the web [`LiquidGlass.tsx`](../../app/components/aloft/LiquidGlass.tsx) adds what a stylesheet cannot:

- **Refraction.** Every floating surface (`.liquid-glass-floating`, `-dock`, `-sidebar`, `.aloft-surface[data-level="float"]`, anything marked `data-aloft-lens`) gets an SVG filter as its `backdrop-filter`, built per size by [`lens-dom.ts`](../../app/components/aloft/lens-dom.ts) from the shared maths in [`lib/aloft/lens.ts`](../../lib/aloft/lens.ts): the rim bends the sharp backdrop, the body is blurred, then saturated and compressed. Chromium (and Capacitor on Android) only; Safari and Firefox keep the plain blurred glass. Filters are cached by size, rebuilt after a surface stops resizing, and removed when idle.
- **Light.** A bloom follows the pointer across the glass; a bright edge, a thin bottom edge and an inner glow are drawn inside the surface.
- **Water.** Under a live glass theme the canvas carries two slow, transform-only pools of the accent's light, so the glass has something to bend.
- **Physics.** A pressed control is a mass on a spring: it flattens and widens under the pointer, and on release rings back out of phase before it settles. The motion is sampled from the closed-form solution of a damped oscillator (`lib/aloft/spring.ts`), tuned from the theme's `fluid` motion tokens, and played on the individual `scale` property so it never fights a component's own transform. Small controls move visibly, wide cards barely.

Nothing here runs under Reduce Transparency or More Contrast (the glass is opaque and lens-free), under reduced motion or the Still intensity (no physics, no drifting water), or for themes whose motion is not liquid. The Studio's stage shows a menu floating over a scene so the material can be judged as it is used.

## Not themed on purpose

Authored art keeps its own palette: the auth scenery, landing illustrations, celestial and companion SVGs, Sylv artwork and the Focus backdrops. Documents are not chrome. Their surrounding frames, text and controls are themed.

## Adding or changing a look

Edit data, not components: add a preset in `lib/aloft/presets.ts`, or a value to an axis table in `lib/aloft/axes.ts`. Both platforms pick it up. Tests: `__tests__/lib/aloft/` (compiler) and `__tests__/settings/appearance.test.tsx` (Studio, apply path, migration, account sync).
