# Sylf Web (`app/`) & Mobile (`mobile/`) UI Reference

Sylf Web is Next.js 16 App Router, React 19, strict TypeScript, Tailwind CSS 4 + CSS Modules. `mobile/` is a Vite + Capacitor Android wrapper that renders canonical `app/` screens inside the same `AloftProvider` → `GlobalSystemWrapper` → `SylfAppShell` stack.

Canonical docs (source wins on drift):
- Design index & headings: [documentation/design/README.md](../../../../documentation/design/README.md)
- Aloft on the web: [documentation/design/aloft-web.md](../../../../documentation/design/aloft-web.md)
- Spaces navigation: [documentation/web/navigation/README.md](../../../../documentation/web/navigation/README.md)
- Super Simple mode: [documentation/design/super-simple-mode.md](../../../../documentation/design/super-simple-mode.md)
- Celebrations: [documentation/design/celebrations.md](../../../../documentation/design/celebrations.md)
- Web Canvas (`/canvas`): [documentation/canvas/README.md](../../../../documentation/canvas/README.md)

## 1. Shell, layout & navigation

- **Composition chain:** [`app/layout.tsx`](../../../../app/layout.tsx) (OFL font faces, polarity defaults, `ALOFT_BOOT_SCRIPT`, `SUPER_SIMPLE_BOOT_SCRIPT`) → `ThemeProvider` (legacy stub — do not build new theme logic on it) → `AloftProvider` → `AuthProvider` → [`GlobalSystemWrapper.tsx`](../../../../app/components/GlobalSystemWrapper.tsx) (`MotionConfig reducedMotion="user"`, `#app-bg-layer`, global modals/toasts/island/top-right bar) → [`SylfAppShell.tsx`](../../../../app/components/SylfAppShell.tsx).
- **Static viewport routes:** `isStaticViewportRoute` in `SylfAppShell.tsx` locks `100dvh` / `overflow-hidden` and wires `useVisualViewportKeyboard` (`--vvh`, `--vv-offset-top`, `html[data-keyboard-open="true"]`) for `/focus`, `/focus-party/*`, `/planner`, `/system`, `/social`, `/notes`, `/canvas`, and `/resources/read/*`. Scrollable authenticated routes automatically get bottom clearance for the mobile bottom nav (`--mobile-bottom-nav-height`, `56px` mobile / `0px` desktop) + floating companion (`5.5rem`) + `env(safe-area-inset-bottom)`. Do not duplicate shell scroll locking or safe-area padding inside pages.
- **Spaces navigation ([`lib/spaces-navigation.ts`](../../../../lib/spaces-navigation.ts)):**
  - Desktop (`>= 768px`): top-left Spaces switcher + `84px` (`--spaces-rail-width`) left rail; `Alt+1/2/3` shortcuts.
  - Mobile (`< 768px`): sticky top bar with Spaces icon opening floating drawer + bottom nav (hidden on mobile active chat via `html[data-social-chat-active="true"]`).
  - Spaces: **Home** (`Today /dashboard`, `Objectives /goals`, `Calendar /calendar`, `Timer /timer`, `Social /social`; extra: `/planner`, `/focus`, `/focus-party`, `/profile`), **Workspace** (`Canvas /canvas`, `Notes /notes`, `Sylvie /system`, `Resources /resources` [gated]), **Sylf World** (`Locker /locker`, `Shop /inventory`).
  - **Sylf World gate:** `WORLD_ENABLED = false` in [`lib/sylf-world.ts`](../../../../lib/sylf-world.ts) shows `WorldInDevelopment` on `/locker`, `/shop`, `/inventory`, tags World "Soon", and hides World links (`hidesWorldLink`). Preserve this gate when touching World-adjacent UI.
  - **One profile:** All profile entry points open [`PublicProfileModal.tsx`](../../../../app/components/PublicProfileModal.tsx) via `useProfileModal().openProfile`. Do not build separate profile pages.
- **Main page headings:** Sidebar destinations use a single short heading (`Dashboard`, `Timer`, `Social`, `Sylvie`, `Objectives`, `Calendar`, `Locker`, `Shop`; admin studio uses `Studio`). Omit decorative eyebrows, greetings, protocol labels, and taglines.

## 2. Aloft on the web (tokens, typography, glass & kits)

[`lib/aloft/css.ts`](../../../../lib/aloft/css.ts) compiles the resolved Aloft theme onto `<html>` (`--aloft-*`, legacy semantic bridge, Tailwind v4 theme vars, and `data-aloft-*` / `data-surface-polarity` / `data-mode` attributes).

### Tokens & hooks to use
- **Surfaces & borders:** `--app-canvas` (`--aloft-ground`), `--surface-1` (`--aloft-plane`), `--surface-2` (inset inputs/tracks), `--surface-raised` (`--aloft-float`), `--aloft-raised`, `--border-subtle`, `--border-strong`, `--border-active`, `--aloft-border-color`, `--aloft-hover`, `--aloft-press`, `--aloft-selected`, `--aloft-focus`.
- **Text & contrast:** `--text-primary` (`--aloft-ink`), `--text-secondary` (`--aloft-ink-soft`), `--text-muted` (`--aloft-ink-faint`), `--accent-primary` (`--aloft-accent`), `--accent-text` (`--aloft-accent-ink`, accent text on ground), `--accent-foreground` (`--aloft-accent-on`, text on filled accent controls), `--status-green|gold|red` + `-dim` (or `--aloft-positive|caution|critical`).
- **Shape, shadow, density & motion:** `--aloft-radius-xs|sm|md|lg|xl|full|control`, `--aloft-shadow-plane|raised|float`, `--aloft-control-size` / `--aloft-row-size` (auto-adapts for `pointer: coarse`), `--aloft-duration-settle|lift|glide`, `--aloft-ease-settle|lift|glide`.
- **Three font voices (self-hosted OFL in `public/fonts/aloft/`, zero CDN requests):**
  - `--aloft-font-voice` (`font-serif` / `--font-voice`): authored titles & quotes
  - `--aloft-font-interface` (`font-sans` / `--font-ui`): UI controls & body
  - `--aloft-font-instrument` (`font-mono` / `--font-instrument`): timers, counters, codes — add `data-instrument` (or `.tabular-nums`) for tabular digits
- **Built-in global hooks (`app/globals.css`):**
  - `.aloft-surface` (+ `data-level="raised" | "float"`), `.aloft-marker`, `.aloft-label` / `[data-aloft-label]` (opt-in uppercase/tracking — do not force on fixed-width buttons), `svg[data-aloft-icon]` / `svg.lucide` (follows icon stroke/cap/join), `data-keep-round` (opt out of Voxel's `data-aloft-shape="block"` squaring of `.rounded-full`), `data-keep-motion` (rare progress/spinner opt-out), `.sylf-shimmer` (reduced-motion-safe skeleton).
  - **Liquid Glass:** [`LiquidGlass.tsx`](../../../../app/components/aloft/LiquidGlass.tsx) attaches Chromium SVG refraction lenses, pointer light bloom, drifting water pools, and spring press physics automatically to `.liquid-glass-floating`, `.liquid-glass-dock`, `.liquid-glass-sidebar`, `.aloft-surface[data-level="float"]`, and `[data-aloft-lens]` when `data-aloft-glass="live"`. Never manually re-implement glass refraction or bypass `data-aloft-glass`.
- **Previews:** Wrap live multi-theme previews in `ThemeScope` from [`AloftProvider.tsx`](../../../../app/components/aloft/AloftProvider.tsx).

### Reusable web UI kits
- **Aloft web kit ([`app/components/aloft/ui.tsx`](../../../../app/components/aloft/ui.tsx)):** `Marker`, `Segmented`, `ChipGroup`, `CardGroup`, `Toggle`, `Button`, `IconButton`, `Slider` (preview-on-drag, commit-on-release), `Disclosure`, `Callout`, `Readout`, `Meter`, `ProgressBar`, `TextField`, `Field`.
- **System Hub kit ([`app/settings/components/hub/index.ts`](../../../../app/settings/components/hub/index.ts)):** Every `/settings/*` page uses `HubPage` (owns back button, `h1`, gutters, max width) + `HubGrid` (2 cols mobile, 4 from `640px`) + `HubCard` (note: `onClick` renders a `<button>` — never nest buttons/links inside it), `StatTile`, `Ring`, `HubSheet`, `HubSkeleton`, `HubState`, `HubEmpty`, `HubLink`, `HubChip`.
- **Focus backgrounds:** Extend `app/focus/hooks/useFocusBackground.ts` and `lib/focus-background-preference.ts`; do not create parallel stores.
- **Celebrations:** [`app/components/celebration/`](../../../../app/components/celebration/) (`starfall` / `skybreak`, WebGL2) must keep still fallbacks (`LevelUpOverlay.tsx`) for reduced motion, missing WebGL2, and Super Simple (suppressed).
- **Web Canvas (`/canvas`):** Pure engine in `lib/workspace/` mirrors Native `native/packages/spaces/src/workspace/`. Keep `LiveCamera` outside React state during gestures, respect tool lifecycle budgets (`isSeen(lifecycle)`), and keep behavior in step with Native.

## 3. Super Simple mode contract

State lives in `localStorage` (`sylf.web.superSimple.v1`), applied pre-paint as `<html data-simple="on">` by `SUPER_SIMPLE_BOOT_SCRIPT` ([`lib/super-simple.ts`](../../../../lib/super-simple.ts)), with CSS hooks in [`app/super-simple.css`](../../../../app/super-simple.css) and React store in [`app/components/super-simple/SuperSimple.tsx`](../../../../app/components/super-simple/SuperSimple.tsx).

- **Prefer CSS attributes for zero-flash hiding/trimming:**
  - `data-simple-hide` (hide block/control)
  - `data-simple-only` (show only in Super Simple)
  - `data-simple-text="secondary"` (hide helper text/subtitles/descriptions)
  - `data-simple-decor` (hide decorative flourishes/eyebrows/codes)
  - `data-simple-clamp` (1-line clamp)
  - In CSS Modules: `:global(html[data-simple="on"]) .foo { ... }` or `--simple-on` (`0` / `1`).
- **Use JS (`useSuperSimple()`, `SimpleHide`, `SimpleOnly`, `SimpleSwap`)** only when structure, data, or handlers change. Keep SSR/pre-hydration normal layout harmless.
- **Non-negotiable rules:** Never hide a page's core job; never hide errors, sign-in/reconnect, unsaved-change warnings, or destructive confirmations; never hide System Hub or Appearance; keep `aria-live` regions and accessible names intact.

## 4. Hard web guardrails & Mobile (`mobile/`) boundaries

1. **`backdrop-filter` CSS guard (Vitest enforced):** Write **only** standard `backdrop-filter: ...` in stylesheets—never follow it with `-webkit-backdrop-filter`. Next/Lightning CSS collapses the pair to `-webkit-` alone, breaking blur in Chrome. Checked by [`__tests__/app/backdrop-filter-pairs.test.ts`](../../../../__tests__/app/backdrop-filter-pairs.test.ts).
2. **Background hygiene (Vitest enforced):** Pause polling, intervals, and heartbeats while `document.hidden` is true, and resume cleanly on `visibilitychange`. Never auto-register `/sw.js` or fire OS notifications without explicit opt-in. Checked by [`__tests__/app/web-background-hygiene.test.tsx`](../../../../__tests__/app/web-background-hygiene.test.tsx).
3. **Press hit stability:** Do not shrink or shift button hit boxes on `:active` in ways that drop clicks near edges (see `app/globals.css` `@layer base` press rule).
4. **Mobile (`mobile/`) client:** [`MobileApp.tsx`](../../../../mobile/src/MobileApp.tsx) and [`MobileRouteOutlet.tsx`](../../../../mobile/src/components/MobileRouteOutlet.tsx) lazy-load canonical `app/` screens using **exact** path matching and receive Aloft first-paint CSS via `aloftShellPlugin` in [`mobile/vite.config.ts`](../../../../mobile/vite.config.ts).
   - Never import server-only modules (`next/headers`, Prisma, `auth-server`, `server-only`) into shared client screens or components.
   - When adding a new top-level screen or changing shared providers/routes, check whether `MobileRouteOutlet.tsx` needs an entry, and run `npm run mobile:build && npm run mobile:verify`.

## 5. Web visual inspection & verification

- Run `npm run dev` (or use feature QA harnesses in `scripts/qa/`, e.g., `scripts/qa/celebrations/`, `scripts/qa/appearance.ts`) and inspect rendered pages in a real browser.
- Verify:
  - Desktop (`>= 1280px`) and mobile (`~390px`) widths, including virtual-keyboard/static-viewport behavior where applicable.
  - Light & dark modes; `signature`, `liquid` (Liquid Glass), `voxel` (block corners / uppercase labels), and a custom accent + contrasting or mid-tone ground.
  - **Super Simple mode** (`localStorage.setItem("sylf.web.superSimple.v1", "1")` + reload, or toggle in System Hub → Appearance).
  - Reduced motion, keyboard navigation (`Tab`, `Escape`, arrow keys on radiogroups/rail), loading/empty/error/overlay states.
- Run commands from repo root:
  - `npm run test -- --run <matching-tests>` (plus `__tests__/app/backdrop-filter-pairs.test.ts` for CSS edits, `__tests__/app/super-simple-mode.test.tsx` for Super Simple edits, `__tests__/lib/aloft/` for Aloft edits)
  - `npx next typegen && npm run typecheck`
  - `npx eslint <changed-files>`
  - `npm run build` (for routing, shell, or client/server boundary changes)
  - `npm run mobile:build && npm run mobile:verify` (for shared client changes)
