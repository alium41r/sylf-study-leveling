---
name: sylf-ui-implementation
description: >-
  Implement, refine, style, or visually verify Sylf UI across Sylf Native
  (Expo/React Native + Electron desktop), Sylf Web (Next.js 16 App Router),
  and the Mobile Capacitor client using the shared Aloft design system.
  Use for any Sylf UI pages, screens, components, styling, themes, responsive
  layouts, Super Simple mode, animations, or visual polish; backend-only tasks
  do not need this skill.
---

# Sylf UI implementation

Follow [AGENTS.md](../../../AGENTS.md) for project authorities, git rules, and baseline verification. This skill defines the UI implementation and verification workflow across all Sylf clients. Resolve repository links from the repo root.

## 0. Identify the target client first

Sylf has two primary UI codebases plus a Capacitor mobile wrapper—load the matching reference sheet before editing:

| Target | Location | Load reference | Notes |
| --- | --- | --- | --- |
| **Sylf Native** (primary client & source of truth) | `native/` | [references/native.md](./references/native.md) | Expo/React Native (tablets) + Electron desktop. Independent npm workspace. Consumes Aloft via `@sylf/design-system`. |
| **Sylf Web** + **Mobile (Capacitor)** | `app/`, `lib/`, `mobile/` | [references/web-and-mobile.md](./references/web-and-mobile.md) | Next.js 16 App Router + Tailwind CSS 4 / CSS Modules. `mobile/` reuses `app/` screens via `MobileRouteOutlet`. |
| **Both clients** | `lib/aloft/`, `lib/workspace/` ↔ `native/packages/spaces/src/workspace/` | Load **both** references | Theme axes/presets in `lib/aloft/` compile to both Native and Web; Canvas (`/canvas`) stays in step with Native Workspace. |

## Shared Aloft invariants (apply everywhere)

Aloft is one design engine in [`lib/aloft/`](../../../lib/aloft/) shared by Sylf Native (through `@sylf/shared` → `@sylf/design-system`) and Web (`lib/aloft/css.ts` → `AloftProvider`).

- **Never hardcode colors, fonts, radii, shadows, or durations.** Read semantic tokens (`useTheme()` on Native; `--aloft-*` / `--surface-*` / `--text-*` / `--border-*` / `--accent-*` on Web).
- **Never branch on a theme id.** All seven built-in themes (`signature`, `liquid`, `studio`, `arcane`, `voxel`, `cozy`, `student`) and 15 axes are data in [`lib/aloft/presets.ts`](../../../lib/aloft/presets.ts) and [`lib/aloft/axes.ts`](../../../lib/aloft/axes.ts). Adding or changing a look means editing data, not component conditionals.
- **Core visual principles:** *The Marker* indicates active selection (never color alone); *accent is spent, not spread*; *three font voices* (**Voice** for authored titles/quotes, **Interface** for controls/copy, **Instrument** with tabular digits for timers/metrics); *air before ink* (space → tone → hairline).
- **Custom grounds decide polarity independently of mode.** Never assume dark surfaces or a fixed palette; contrast is OKLCH-solved per surface role. Accent text on ground (`--accent-text` / `color.accent.ink`) and foreground text on a filled accent control (`--accent-foreground` / `color.accent.on`) are distinct tokens.
- **Liquid Glass is an intentional exception to Aloft's no-glass stance.** Content planes (`plane`, `raised`) stay opaque; only floating surfaces (`float`) blur/refract, and everything degrades cleanly to solid under Reduce Transparency or More Contrast, and still under Reduced Motion / Still intensity.
- **Authored art and documents are not chrome.** Never re-theme notes, handwriting, PDFs (`DocumentSurface` on Native), auth/landing/companion SVGs, Focus backdrops, or World art plates.

## UI implementation loop

### 1. Inspect before editing

- Read the target screen/component, its styles, hooks, state owners, and enclosing shell (`SylfAppShell` / `SidebarWrapper` on Web; `SpacesShell` / `HomePage` / `Workspace` on Native).
- Open nearby comparable UI in source and in the running app; inspect any user-supplied screenshots or references and adapt reference colors/typography to Aloft tokens.
- Check only task-relevant contracts via the [documentation index](../../../documentation/README.md) and [design index](../../../documentation/design/README.md) (source, tests, and schema resolve any doc drift).

### 2. Choose what to reuse

- **Native:** Build from `@sylf/design-system` primitives (`Press`, `Text`, `Plane`, `Marker`, `TravellingMarker`, `Stack`, `Row`, `Divider`, `Icon`) and components (`Button`, `IconButton`, `Segmented`, `Chip`, `Slider`, `TextField`, `Select`, `DateField`, `Popover`, `Menu`, `Sheet`, `Dialog`, `DocumentSurface`). Check [Native components](../../../documentation/native/design/components.md) before creating anything new.
- **Web:** Reuse [`app/components/aloft/ui.tsx`](../../../app/components/aloft/ui.tsx) (`Segmented`, `ChipGroup`, `CardGroup`, `Toggle`, `Button`, `IconButton`, `Slider`, `TextField`, `ProgressBar`, `Readout`, `Meter`, `Marker`), System Hub pages via [`app/settings/components/hub/index.ts`](../../../app/settings/components/hub/index.ts) (`HubPage`, `HubGrid`, `HubCard`, `StatTile`, `Ring`, `HubSheet`, `HubSkeleton`, `HubState`, `HubEmpty`), shared modals (`PublicProfileModal`, `ConfirmationModal`), and feature-local components.
- Check shell-owned navigation, scrolling, static viewport locking, safe-area insets, and floating companion / dock clearance before adding layout rules.
- Reuse established motion owners: `move()` / `fade()` on Native; [`lib/motion.ts`](../../../lib/motion.ts) (inside `MotionConfig reducedMotion="user"`) and `--aloft-duration-*` / `--aloft-ease-*` on Web.

### 3. Style for the actual surface, accessibility, and modes

- Style strictly through semantic tokens matched to the actual surface level (`ground`, `plane`/`surface-1`, `raised`, `float`).
- Preserve keyboard focus visibility, screen-reader semantics, touch targets (≥ 44 pt), and non-color state indicators across all inputs.
- Honor **Reduced Motion** (system + `Still` intensity), **More Contrast**, **Reduce Transparency**, and **Text Scale** (`--aloft-text-scale` / `textScale`).
- On **Web**, keep new or modified UI compatible with **Super Simple mode** ([`documentation/design/super-simple-mode.md`](../../../documentation/design/super-simple-mode.md)) using `data-simple-*` attributes (preferred for zero-flash hiding) or `useSuperSimple()`—never hide a page's core job, errors/recovery UI, or System Hub / Appearance.
- On **Web**, follow the **main page heading** rule ([`documentation/design/README.md`](../../../documentation/design/README.md#main-page-headings)): single short heading (`Dashboard`, `Timer`, `Social`, `Sylvie`, `Objectives`, `Calendar`, `Locker`, `Shop`, `Studio`); omit decorative eyebrows, greetings, protocol labels, and taglines.

### 4. Implement cleanly in the existing owner

- Make the smallest coherent change inside the existing component/owner; preserve handlers, API/data flow, state restoration, and business logic unless explicitly changing them.
- Respect hard repository guardrails detailed in the client references:
  - **Web CSS:** Never write `-webkit-backdrop-filter` after `backdrop-filter` (Lightning CSS collapses it and breaks Chrome; enforced by [`__tests__/app/backdrop-filter-pairs.test.ts`](../../../__tests__/app/backdrop-filter-pairs.test.ts)).
  - **Web hygiene:** Pause polling, intervals, and background work while `document.hidden` is true ([`__tests__/app/web-background-hygiene.test.tsx`](../../../__tests__/app/web-background-hygiene.test.tsx)).
  - **Web / Mobile boundary:** Keep server-only code out of client imports; check [`mobile/src/components/MobileRouteOutlet.tsx`](../../../mobile/src/components/MobileRouteOutlet.tsx) when changing shared screens.
  - **Native boundaries & R15 memory:** Import root `lib/` only through `@sylf/shared`; use `role`/`aria-*` (not `accessibility*`); set `tabIndex` on web only; never place a full-window SVG or animate shadows on resizing views; never duplicate the study session clock (`SessionParts` with `live={false}` when hidden).
- Do not perform unrelated refactors or cleanup.

### 5. Visually verify the rendered result

Code review and passing unit tests do **not** replace visual verification.

- **Sylf Native (`native/`):** Never use plain Expo web (`port 8081`) to verify signed-in UI—it has no backend and stops at the connection screen. Open and inspect in **Electron** with the throwaway loopback fixture:
  - Interactive visual inspection: `SYLF_INSPECT_QUERY="space=home&home=focus&theme=signature&mode=dark" npm run desktop:inspect` (from `native/`; rebuilds `apps/sylf/dist`).
  - Automated behavioral + screenshot proof: run or extend the relevant script in `native/apps/desktop/src/checks/` (e.g., `desktop:design-check`, `desktop:spaces-check`, `desktop:home-check`, `desktop:workspace-check`, `desktop:world-check`, `desktop:session-check`, `desktop:focus-tools-check`, `desktop:frontend-check`).
- **Sylf Web (`app/`):** Open the affected routes in a live browser against `npm run dev` (or use existing harnesses in [`scripts/qa/`](../../../scripts/qa/) such as celebrations or appearance QA), capture/inspect screenshots, and exercise real interactions.
- **Verification matrix (cover what applies to the change):**
  - **Viewports:** Desktop + compact/mobile width (and tablet width for Native).
  - **Themes & modes:** Light and dark modes; `signature` (default), `liquid` (Liquid Glass), `voxel` (block corners / zero radius — catches `.rounded-full` & overflow regressions), and a custom accent + mid-tone or inverted-polarity ground.
  - **Accessibility & special modes:** Reduced motion, More contrast / Reduce transparency (for floating glass), increased text scale; **Super Simple mode** (`data-simple="on"`) on Web.
  - **States:** Loading, empty, populated, error, disabled, focused (keyboard), open overlays/dialogs/sheets, and scroll/clipping/wrapping behavior.

### 6. Run checks, repair, and report

Fix any visual or functional regressions and re-inspect affected views (plus representative callers when shared UI changes). Run the required checks:

- **Web / shared changes (repo root):**
  - `npm run test -- --run <relevant-tests>` (include `__tests__/app/backdrop-filter-pairs.test.ts` for CSS changes, `__tests__/lib/aloft/` for Aloft changes, `__tests__/app/super-simple-mode.test.tsx` for Super Simple changes)
  - `npx next typegen && npm run typecheck` (or `npx tsc --noEmit`)
  - `npx eslint <changed-files>`
  - `npm run build` for routing, shell, shared-screen, or server/client boundary changes
  - `npm run mobile:build && npm run mobile:verify` whenever shared client screens/providers/tokens change
- **Native changes (from `native/`):**
  - `npm run verify` (runs typecheck, lint, unit tests, `check:boundaries`, `check:single-copy`, `build:web`, and `check:perf-budgets`)
  - Relevant `npm run desktop:<check>` suite(s)

In your final response, briefly summarize the change, the viewports/themes/modes/states actually verified, and any verification blockers or unverified surfaces.
