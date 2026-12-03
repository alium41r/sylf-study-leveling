# ADR 0020 — Liquid Glass

**Proposed, 4 December 2026 (branch `native/liquid-glass`), until the owner reviews it.** Builds on [ADR 0003](0003-design-system-and-theme-engine.md) (themes as data across independent axes, colors solved against their surfaces, one motion function). The current contract is the [Liquid Glass guide](../design/liquid-glass.md); the evidence is in the [Liquid Glass report](../reports/2026-12-04-liquid-glass/README.md).

## Context

The owner asked for a Liquid Glass preset and design for the native app only: a design language, motion with convincing water and light physics, icons and controls made for it, done to a very high standard because it is expected to be one of the most popular themes, and without any cost to the app's performance.

Three constraints shaped the answer:

- **Aloft's guide listed "glass and blur" under what Aloft avoids.** That was a Phase 4 Proposed stance, not an owner decision; the owner's request now supersedes it for one material.
- **Sylf is read for hours.** Text on a backdrop that changes under it is the classic failure of glass interfaces, and Sylf allows any custom accent and ground.
- **The renderers differ.** Electron's Chromium blurs a backdrop on the GPU cheaply. React Native on the Galaxy Tab S9 FE cannot blur what is behind a view without drawing that region again on every frame it changes. Chromium also drops the backdrop of an element whose ancestor has opacity below 1, a filter, a mask or a clip-path (measured in Electron 45), which rules out fading live glass.

## Decision

1. **Liquid Glass is a seventh built-in theme, built entirely from axes.** It adds one option to six axes (Glass type scale, Liquid corners, Glass material, Droplet marker, Fluid motion, Liquid icons), each usable by any theme in Theme Studio. Components read tokens (`theme.glass`, `shape.capsule`, `motion.liquid`, `marker.flight`, `icon.set`); none reads the theme id. It sits second in the theme list, after Signature, which stays the default.
2. **Content stays solid; only what floats is glass.** Plane and raised surfaces are opaque with a glass finish. Popovers, menus, dialogs, sheets, notices, the Spaces switcher and the timer dock are see-through.
3. **Legibility is solved.** Glass palettes solve their inks to firmer targets. The engine weakens painted light on grounds that need it, then raises the floating tint from its floor until every text role keeps its floor (4.5:1 text, 3:1 marks, faint ink, focus and strong lines) over both ends of the light that can reach it. On desktop the backdrop is compressed by CSS `contrast()` and `brightness()` into a known range, which makes the bound exact.
4. **Three backdrop modes.** *Live* on desktop with a GPU (blur, saturate, compress, an SVG lens at the rim). *Frosted* on tablets and phones, and on software-rendered desktops (no sampling, a solved tint from 90%). *Solid* under Reduce Transparency or More contrast.
5. **No live blur on tablets.** Glass there is frosted. The visual difference under a 90% tint is small, and the cost (re-rendering the region behind every floating surface while it or its backdrop changes) would land on the device the speed plan protects most.
6. **No live blur under moving or resizing surfaces.** Workspace windows and `Lift` opt out with `surface("float", radius, { backdrop: "none" })`.
7. **Light is painted.** Sheen, lit edge, caustic, accent glow and specular highlights are static gradients. Touch light and the desktop pointer light are separate layers that mount only while visible, so a control at rest owns no animation state for them.
8. **Live glass emerges, never fades.** It appears at full opacity from 30% scale toward its anchor with a slight liquid pull, and shrinks back the same way. Frosted and solid glass, and reduced motion, fade as before.
9. **Water physics through `move()` and the motion axis.** The Fluid character uses heavier springs (damping ratios 0.79, 0.68, 0.86, mass up to 1.15) and swells pressed controls. `motion.liquid` drives volume-preserving stretch on the droplet marker, the two-spring `LiquidLens` behind Segmented tabs, and the toggle and slider knobs that swell and clear into a lens while held. All of it collapses under Still and reduced motion.
10. **Reduce transparency is a new accessibility preference** (`access.transparency`, default `"system"`), shown in Account › Appearance and Theme Studio. It follows iOS Reduce Transparency and `prefers-reduced-transparency`, and like the other accessibility preferences it is not part of a theme.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Glass everywhere, including content surfaces | Long reading on a moving backdrop; every Home pane and window would pay for a blur. |
| A live blur on tablets (`expo-blur` or a Skia backdrop) | Frame cost on the most constrained device for a small visual gain under a legible tint; Skia also brings the WebAssembly weight ADR 0003 declined. Left as an open question for surfaces that never move. |
| Fixed glass opacities tuned by eye | Breaks with custom colors and mid-tone grounds; the solver is cheaper than the support it would generate. |
| Fading glass like other themes | Chromium drops the backdrop of a translucent ancestor: glass would show unblurred, then snap into focus. |
| WebGL or shader refraction on desktop | A canvas per surface, a render loop and pixel readback. An SVG displacement filter runs inside the compositor's existing backdrop pass. |
| Animating the lens with per-frame React state | A render per frame; the lens and lights write straight to Reanimated values or plain refs instead. |

## Consequences

- The design guide's "avoids glass and blur" line now reads as Aloft's default with this one material as the exception.
- Glass palettes have firmer inks than other themes; the opaque-surface guarantees of ADR 0003 still hold and are tested for glass palettes too.
- On desktop, glass costs one GPU backdrop pass per visible floating surface. Measured in Electron: the Segmented lens runs at p95 18.4 ms per frame, against 18.2 ms for the Signature marker. `Press` gained no shared values (its overhead guard test is unchanged).
- Light mode glass is milkier than dark mode (57% tint against 35% on desktop), because compressed light behind light glass still bottoms out at mid gray.
- The tablet and iOS have not yet run Liquid Glass; that belongs on the tablet checklist.

## Open questions for the owner

1. Should Liquid Glass become the default theme for new accounts?
2. Should tablets ever get a live blur, for the few floating surfaces that never move (the dock, the switcher)?
