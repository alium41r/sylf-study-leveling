# Liquid Glass

**4 December 2026, branch `native/liquid-glass`. Proposed until the owner reviews it.** This is the current contract for Liquid Glass, the seventh built-in theme of Sylf Native's [Aloft design system](README.md). Source wins if anything here disagrees: [`theme/glass.ts`](../../../native/packages/design-system/src/theme/glass.ts) and the axis tables in [`theme/axes.ts`](../../../native/packages/design-system/src/theme/axes.ts). Decisions and their reasons are in [ADR 0020](../decisions/0020-liquid-glass.md). Verification is in the [Liquid Glass report](../reports/2026-12-04-liquid-glass/README.md).

Sylf Native only. The website's appearance settings are unchanged.

## 1. Design language: light, bent through water

Aloft holds surfaces in quiet air. Liquid Glass fills that air with water: **what floats is a clear, thick glass that bends and gathers the light behind it, and everything it carries moves like liquid.**

Three rules shape every decision below.

| Rule | Meaning |
| --- | --- |
| **Content stays solid** | Plane and raised surfaces (cards, panes, the Home rail, windows) are opaque and take only the glass finish: a lit rim, a sheen, a soft shadow. Only what floats over content is see-through: popovers, menus, dialogs, sheets, notices, the Spaces switcher and the timer dock. Text in a study app is read for hours; it never sits on a backdrop that moves under it. |
| **Light is painted, not computed** | Every highlight is a static gradient the GPU rasterizes once. Glass at rest costs nothing per frame. The only live effect is the backdrop blur and lens on desktop, which Chromium runs on the GPU. Light that responds to you (touch, pointer) exists only while it is visible. |
| **Legibility is solved, not hoped for** | The engine chooses how clear the glass can be. It starts at the design opacity and raises it until every text role keeps its contrast floor over the brightest and darkest thing that could ever be behind it. Painted light yields the same way. No combination of custom colors can make glass text illegible. |

Aloft's own rules all still hold. The Marker becomes a **droplet** of the accent, with a specular point of light. Accent is still spent, not spread. Themes still change how Sylf feels, never where things are.

## 2. The theme

Liquid Glass is one data entry in [`presets.ts`](../../../native/packages/design-system/src/theme/presets.ts). Each of its new axis options is also offered in Theme Studio, so any theme can borrow them (Glass material with Cozy's fonts, the Droplet marker on Studio, and so on).

| Axis | Liquid Glass | What the new option is |
| --- | --- | --- |
| Accent | Tide blue `#2B84F6` | The glass needs a little color to carry light |
| Day / Night ground | Morning water `#EDF1F8` / Deep water `#080A10` | |
| Presence | Balanced | Drives the strength of the accent glow inside glass |
| Voice / Interface / Instrument | Instrument Sans for all three | One clean family; its tabular digits keep the timer still |
| Type scale | **Glass** (new) | Editorial sizes, a slightly tighter display (−0.014 tracking), 1.46 body line |
| Corners | **Liquid** (new) | Concentric radii 6, 10, 14, 20, 28, so a shape inside another keeps even spacing. `capsule: true`: buttons, chips and tabs are capsules (ends half their height); icon buttons are round |
| Material | **Glass** (new) | See section 3 |
| Selection mark | **Droplet** (new) | A 7 pt bead with a specular highlight (`theme.gloss`) and the `flow` flight (section 6) |
| Density | Comfortable | |
| Motion character | **Fluid** (new) | Springs with weight and a little give; `liquid: 1` (section 6) |
| Animation intensity | Standard | |
| Icon drawing | **Liquid** (new) | The softened glyph set with glass bodies (section 7) |

## 3. Materials

### Three kinds of surface

| Level | Glass | Finish |
| --- | --- | --- |
| `plane`, `raised` | Opaque | 1 pt rim in the line color, the painted sheen (section 5), `raised` has the mid shadow. On light grounds a 0.5 pt hairline ring keeps white glass defined against white. |
| `float` | See-through, by backdrop mode | The same finish, a high shadow, and on desktop the lens (section 4) |
| Filled controls (accent, emphasis, inverse) | Opaque | A sheen of their own, weakened until their labels keep 4.5:1 where the light peaks |

### Backdrop modes

How floating glass treats what is behind it depends on the renderer and on the person's settings. Components never ask which: they read `theme.glass` and `theme.surface("float")`.

| Mode | Where | What it does |
| --- | --- | --- |
| **Live** | Desktop (Electron) and web with a GPU | `backdrop-filter`: blur 8 pt, saturate 1.55, then the light is compressed (section 4). Tint opacity solved from a 10% floor. The lens bends the rim. Floating glass emerges instead of fading. |
| **Frosted** | Tablets and phones; desktop on a software renderer | No sampling of what is behind. Tint opacity solved from a 90% floor, with the same painted light, so it still reads as glass. |
| **Solid** | Reduce Transparency (Sylf's own switch, iOS Reduce Transparency, or `prefers-reduced-transparency`), or More contrast | Fully opaque glass, no blur, no lens, ordinary fades. |

**Why tablets are frosted.** React Native cannot blur what is behind a view without drawing that part of the screen again on every frame it changes (the approach `expo-blur` and similar libraries take). On the Galaxy Tab S9 FE that would cost frame time on every surface that floats, for an effect most people would not notice under a 90% tint. ADR 0020 records the decision.

**The software-renderer check.** On desktop, `glassSupport()` creates one WebGL context, reads its renderer string, and releases it. SwiftShader, llvmpipe and Microsoft Basic Render run the blur on the CPU every frame, so those machines get frosted glass. The check runs once per session, and only when a glass material is in use.

## 4. The lens and the light behind the glass (desktop)

### Compression: why text never loses its backdrop

Behind live glass, the blurred backdrop is squeezed into a narrow band of light (CSS `contrast()` then `brightness()`, measured to apply in sRGB in Electron 45):

| Polarity | Filter | Backdrop range (sRGB) |
| --- | --- | --- |
| Dark | `contrast(0.3) brightness(0.44)` | 0.154 to 0.286: a white page behind dark glass reads as smoked gray, a black one lifts to dark gray, and the scene stays visible |
| Light | `contrast(0.22) brightness(1.58)` | 0.62 to 0.96: a black photo behind light glass reads as pale gray |

Any color behind the glass lands inside that range, channel by channel, and compositing is monotonic per channel, so the two ends bound everything in between. That is what makes the legibility solve exact rather than sampled.

### The legibility solve

1. **Firmer glass inks.** A glass palette solves its roles to higher targets than other themes (ink 13:1, soft 8, faint 5.2, strong line 5.2, accent and signal text 7.8, accent mark 5.8, focus 5.8, signal mark 5), measured over every surface and every surface with its sheen. Firmer inks buy clearer glass.
2. **Light yields first.** The sheen and the accent glow are checked on the opaque surfaces at the sheen's peak plus the caustic (×1.25), and the glow over the caustic. On most grounds the light keeps its design strength; on mid-tone grounds, where white ink has little to spare, both weaken in quarter steps until every role holds (`solveLight`).
3. **Then the tint.** The float's opacity rises from the floor in 1% steps until every role on glass keeps its floor (4.5:1 for text, 3:1 for faint ink, marks, focus and strong lines) over both ends of the backdrop range, with that light painted on (`solveFloatOpacity`).

For the Liquid Glass theme this gives:

| | Live (desktop) | Frosted (tablets) |
| --- | --- | --- |
| Night | 35% tint | 90% tint |
| Day | 57% tint | 90% tint |

Custom colors are solved the same way. The unit tests check 80 random ground and accent pairs in every run (all presences, live and frosted), and a one-off sweep of 4,000 pairs passed.

### The lens

Revision, December 2026: the material is clear water rather than frosted pane. The body blur fell from 22 to 8 pt and the solved tint from about 55% to 10 to 25%, so the backdrop stays readable through the glass; the band the backdrop is squeezed into is narrow but no longer black; the rim is 18 pt wide and bends 34 pt. The lens maths, the filter and the tint layers now live in [`lib/aloft/lens.ts`](../../../lib/aloft/lens.ts) and are shared with the website. Press physics is shared too ([`lib/aloft/spring.ts`](../../../lib/aloft/spring.ts); see [Aloft on the web](../../design/aloft-web.md#liquid-glass)).

A real glass slab is clearest in its body and bends light at its edge. On desktop, floating glass carries an SVG filter as its `backdrop-filter` ([`runtime/glass-lens.web.ts`](../../../native/packages/design-system/src/runtime/glass-lens.web.ts)):

1. A **displacement map** for the surface's size and radius, drawn at quarter resolution (`displacementMap`, a pure function). Red and green hold the inward displacement; blue holds the rim mask. The body is undisturbed; within the 18 pt rim, the backdrop is bent inward by up to 14 pt on a smoothstep curve, like the curved edge of a lens.
2. The **sharp** backdrop is displaced and lightly blurred, then masked to the rim. Bending the sharp image (not the blurred one) is what makes the refraction visible.
3. That rim is merged over the body's blur (`feGaussianBlur` at the material's 8 pt), then saturated and compressed exactly as the CSS chain would be.
4. The tint is painted as crossed gradients, slightly clearer at the rim (opacity `1 − √(1 − α)`, edges at 35% of it), with the sheen on top.

Filters are cached by size, radius and theme and are reference counted; at most 24 unused filters are kept. `useGlassLens(radius, size?)` applies a lens to a floating surface: Popover, Menu, NoticeCard, the Spaces switcher's plate and the timer dock's panel use it. It returns nothing on tablets.

Surfaces that change size every frame or are dragged (Workspace windows, `Lift`) use `surface("float", radius, { backdrop: "none" })`: frosted tint and light, no live blur. A blur under a moving surface is the most expensive thing glass can do, and those surfaces carry content, not chrome.

## 5. Light physics

| Light | How it is made | Cost at rest |
| --- | --- | --- |
| **Lit top edge** | A 1.5 pt white gradient along the top, three times the sheen in dark mode (capped at 0.3) | None: painted |
| **Sheen** | A 140° white gradient from the top-left corner, fading out by 46%: 0.06 in dark mode, 0.42 in light mode | None |
| **Caustic** | Light gathered along the bottom edge, 60% of the sheen, over 12 pt | None |
| **Accent glow** | A radial glow of the accent rising from below the bottom edge (presence balanced: 0.12 dark, 0.07 light; vivid: 0.2, 0.12; quiet: none) | None |
| **Specular** | A bright highlight on small glass bodies: switch knobs, slider thumbs, the droplet marker, active icon marks | None |
| **Touch light** | `GlassTouch`: light blooms from the exact point of contact with the material's spring, and drains over 360 ms after release | Mounted only while pressed and draining |
| **Pointer light** | `GlassHover` (desktop): a soft highlight follows the pointer across glass. Its position is written straight to the layer, with no render per move | Mounted only while a pointer is over glass; the control itself keeps only a plain ref |

On glass, `Press` does not draw a uniform press tint: light comes from the touch and the pointer instead.

## 6. Motion: water physics

All of it goes through `move()` and `fade()`, so animation intensity and reduced motion apply with no extra work. **Still** and reduced motion set `motion.amount` to 0, which turns every effect in this section off.

### Fluid springs

| Token | Spring | Damping ratio | Feel |
| --- | --- | --- | --- |
| `settle` | damping 34, stiffness 460, mass 1 | 0.79 | Controls land with barely any overshoot |
| `lift` | damping 22, stiffness 240, mass 1.1 | 0.68 | Arriving surfaces slosh once |
| `glide` | damping 24, stiffness 170, mass 1.15 | 0.86 | Panels drift in long and smooth |

Mass above 1 is what makes it feel like liquid rather than rubber. Surfaces enter from 94% scale, and a pressed control **swells** toward the finger (press scale 1.035) instead of sinking.

### Emerging, never fading (live glass)

Chromium drops the backdrop of an element whose ancestor has opacity below 1, `will-change: opacity`, a filter, a mask or a clip-path (measured in Electron 45). Fading live glass would therefore show it unblurred and then snap. So live glass **emerges**: it appears at full opacity from 30% of its size, grows from the side nearest its anchor (a menu from its button, a notice from the bottom edge, Spotlight from the top), and is drawn slightly out along that axis mid-way, like a drop filling (`emergeScale`). It shrinks back the same way. Frosted and solid glass, and reduced motion, fade as every other theme does (`surfaceOpacity`).

### The droplet marker

The marker's `flow` flight treats it as a drop of water: while it travels it stretches along its path (up to 2.5× its length on long trips, peaking mid-flight) and thins across it so its area stays constant (`across = 1/√along`), leans slightly into its direction, and on arrival squashes a little against its overshoot before settling. Transforms only, on the UI thread.

### Controls

| Control | Motion |
| --- | --- |
| **Segmented** | A raised glass capsule (`LiquidLens`) slides behind the chosen tab. Its leading edge is a quick `settle` spring and its trailing edge a slower `glide` one, so it draws out like a drop pulled across a surface and gathers itself on arrival, thinning by up to 14% while stretched. Its width animates (a capsule cannot be scaled without flattening its ends), so it keeps only a small shadow. |
| **Toggle** | The knob stretches as it travels (`4p(1 − p)`), and while held it swells 16% and clears into a lens: its body fades to 28% so the track shows through, with its rim and specular light still lit. |
| **Slider** | The capsule thumb stretches with the drag's velocity (up to 40%), and swells and clears while held. The rail is inset by half a thumb, so the thumb never leaves the rail. |
| **Popover, Menu, Dialog, Spotlight, Notice** | Emerge on live glass (above); Popover and Menu close with the `settle` spring. |

## 7. Icons

The **Liquid** icon drawing gives the 50 glyphs that enclose a shape (Home, the Spaces, Today, Focus, Timer, Notes, PDFs, the Planner, the calendar, Sylvie, settings, the bell and so on) a **glass body**: a vertical gradient of the ink at 17%, stronger at the top as light falls on it, behind the line. Where the glass needs softer geometry the line itself is redrawn with rounder corners. Every glyph is drawn with round caps and joins at 1.6 pt; glyphs with nothing to fill (arrows, chevrons, text tools) keep their line only.

An **active** icon fills its body with the accent's mark color at 1.7× strength, and its mark becomes a glossy droplet with a specular point.

## 8. Controls drawn for glass

Components branch on tokens (`theme.glass`, `shape.capsule`), never on the theme id.

| Component | On glass |
| --- | --- |
| `Button` | Capsule; emphasis and solid fills carry `sheenOnFill`; quiet becomes a raised glass body with its rim and sheen; a low shadow plus the light ring (not on ghost or critical) |
| `IconButton` | Round |
| `Chip` | Capsule with the sheen |
| `Segmented` | Sunken capsule track with the `LiquidLens` behind the tabs |
| `Toggle` | 50 × 28 track, 30 × 22 capsule knob of white glass with a specular rim |
| `Checkbox` | Sheen on the checked fill |
| `Slider` | 6 pt rail, 34 × 22 glass thumb |
| `Popover`, `Menu`, `NoticeCard` | Lens, emerge |
| Spaces switcher, timer dock | Lens on their plates; their growing plates stay at full opacity on live glass |

The in-app **Design System Showcase** has a Liquid Glass chapter (17): floating glass over vivid content painted from the theme's own colors, the controls, the light and motion, and the icon set.

## 9. Performance

| Rule | Why |
| --- | --- |
| Light at rest is painted gradients | No animation state, no per-frame work |
| Touch and pointer light mount only while visible | A control at rest owns no Reanimated values; `Press` on tablets stays free of worklets (guarded by `Press.test.ts`) |
| No live blur on tablets | Frosted glass is a tint, the cheapest surface there is |
| No live blur under moving or resizing surfaces | Workspace windows and `Lift` use `backdrop: "none"` |
| Lens filters cached and reference counted | A menu opened twice reuses its filter; at most 24 unused filters stay alive |
| The `LiquidLens` keeps a small shadow | A blurred shadow on a surface whose width animates is redrawn every frame |
| The renderer probe runs only for glass | No other theme creates a WebGL context |
| Live glass emerges instead of fading | No backdrop snap, and no transparent ancestors that would cut the blur off |

Measured in Electron on the Mac (design check, [report](../reports/2026-12-04-liquid-glass/README.md)): the Segmented lens flowing between tabs runs at p50 16.7 ms and p95 18.4 ms per frame, against 18.2 ms for the Signature marker; switching to and from Liquid Glass stays under the 300 ms budget like every theme.

## 10. Accessibility

- **Reduce transparency** is a Sylf setting (Account › Appearance, and Theme Studio's Accessibility section) that defaults to following the system: iOS Reduce Transparency, and `prefers-reduced-transparency` on macOS and Windows. Android has no system setting, so the app's switch decides there. With it on, glass is solid; the Electron design check verifies this through the system signal.
- **More contrast** also makes glass solid, and raises every target as in other themes.
- **Reduced motion** and **Still** turn the stretch, swell, emerge, flow and lens motion into short fades.
- Every contrast floor of section 4 holds on glass, in both modes, with any custom colors. Touch and pointer light briefly brighten the glass under the finger or pointer; that is transient and never under resting text.
- Selection is never shown by color alone: the lens, the droplet and position carry it too.

## 11. Using glass in code

```tsx
const { glass, surface } = useTheme();
const lens = useGlassLens(shape.radius.lg);           // desktop lens; inert elsewhere
<View onLayout={lens.onLayout} style={[surface("float", "lg"), lens.style]} />

surface("float", "lg", { backdrop: "none" })           // a floating surface that moves or resizes
const whole = glass?.emerge != null;                   // live glass: animate scale, not opacity
opacity: surfaceOpacity(progress, whole)
transform: [{ scale: emergeScale(progress, motion, glass?.emerge ?? null).scaleX }]
```

1. Read `theme.glass` (null without a glass material) and `theme.shape.capsule`; never the theme id.
2. Never fade live glass, and never put opacity, a filter, a mask or a clip-path on its ancestors.
3. Never put a live blur under something that moves, resizes or scrolls with content.
4. Text belongs on solid surfaces or on solved glass; do not lower a float's opacity by hand.
5. Check a new glass surface in the Showcase's chapter 17, in Day and Night, with Reduce transparency on, and with custom colors.

## 12. Limits and open questions

- **Not yet seen on the tablet or iOS.** The frosted path is covered by unit tests and its legibility solve, not by a device run. It belongs on the [tablet checklist](../handoffs/tablet-checklist.md).
- The SVG blur differs from CSS `blur()` by up to about 3/255 per channel on hard stripes; not visible in use.
- Light mode glass is milkier than dark mode (57% against 35%) because a dark backdrop compressed into the light range still sits at mid gray; the solve keeps it that way so faint text and focus rings hold.
- **Open (owner):** whether Liquid Glass should become the default theme, and whether tablets should ever get a live blur behind the few surfaces that never move.
