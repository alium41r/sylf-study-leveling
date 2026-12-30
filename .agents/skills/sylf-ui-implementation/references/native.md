# Sylf Native UI Reference (`native/`)

Sylf Native is the primary client and product source of truth: an **independent npm workspace** (`native/package.json`, own `node_modules`) targeting tablets (Expo / React Native) and desktop (Electron wrapping react-native-web). Root `tsc`, ESLint, and Vitest exclude `native/`.

Canonical docs (source wins on drift):
- Workspace & commands: [native/README.md](../../../../native/README.md)
- Aloft philosophy & engine: [documentation/native/design/README.md](../../../../documentation/native/design/README.md)
- Component catalog: [documentation/native/design/components.md](../../../../documentation/native/design/components.md)
- Liquid Glass: [documentation/native/design/liquid-glass.md](../../../../documentation/native/design/liquid-glass.md)
- Spaces shell & Timer Dock: [documentation/native/spaces/README.md](../../../../documentation/native/spaces/README.md)
- Home / Workspace / World: [home](../../../../documentation/native/home/README.md) · [workspace](../../../../documentation/native/workspace/README.md) · [world](../../../../documentation/native/world/README.md)

## 1. Package & boundary rules (enforced by `check:boundaries` & `check:single-copy`)

- **Root `lib/` access:** Import root `lib/` modules **only** through `@sylf/shared` (`native/packages/shared/src/index.ts`). Never import server-only code (Prisma, `auth-server`, `*/server/*`, `app/`).
- **Backend access:** Never call `fetch` from UI screens. Use `@sylf/backend`, which must remain behind dynamic `import()` in `native/apps/sylf/src/shell/backend.ts` so unconfigured builds show the connection screen without loading backend code. Rewards and authoritative time stay server-side.
- **Platform branching:** Never branch on OS/device names (`Platform.OS === ...` for layout). Check `detectCapabilities()` for capabilities and `useWindowClass()` / `windowSizeClass(width)` (`compact < 600`, `medium <= 1000`, `expanded > 1000`) for layout. Put platform-specific files in `*.native.ts` / `*.web.ts` reached via **relative imports** (Metro does not apply platform extensions to package `exports`).
- **World isolation:** Nothing outside `apps/sylf/src/spaces/world/` may statically import World or its host.
- **Phone companion:** Only app entry files may import `@sylf/phone`.
- **Electron security:** Keep the renderer sandboxed and context-isolated; no Node, no remote content, no auth tokens in the renderer. Any preload/permission change requires updating `apps/desktop/src/checks/self-test.mjs`.

## 2. Aloft design system (`@sylf/design-system`)

### Hooks & tokens
- `useTheme()` → `color`, `space`, `shape`, `material`, `marker`, `density`, `motion`, `icon`, `type`, `fonts`, `glass`, `surface(level, radius)`.
- `useThemedStyles(factory)` → memoized `StyleSheet` (define `factory` at module scope).
- `useAppearance()` / `useAppearanceStore()` → preference snapshot and store (`selectTheme`, `tweak`, `preview`, `undo`, `redo`, `saveAs`).
- `useWindowClass()`, `useInputFormat()`, `useControlHeight()`, `useInputMode()`.
- `useNotice()`, `useNoticeClearance(bottom)`, `useDismiss(active, onDismiss)`, `useFocusTrap(ref, active)`.
- `move()`, `fade()`, `surfaceOpacity()`, `emergeScale()`, `svgId()`, `useGlassLens(radius, size?)`.

### Primitives & components
- **Primitives:** `Press` (all interactive surfaces — owns hover, press, two-layer keyboard focus ring, disabled/busy, ≥ 44 pt touch hit slop), `Text` (`variant`: `hero`/`display`/`title`/`quote` [Voice], `heading`/`subheading`/`body`/`small`/`label`/`caption` [Interface], `readoutXL`/`readout`/`value`/`micro` [Instrument]; `tone`: `ink`, `soft`, `faint`, `accent`, `positive`, `caution`, `critical`), `Plane` (`level="plane" | "raised" | "float"`), `Marker`, `TravellingMarker` (`axis="x" | "y"`), `Stack`, `Row`, `Divider`, `Icon` (66 original icons on 20-unit grid), `SylfMark`.
- **Controls:** `Button` (`emphasis`, `solid`, `quiet`, `ghost`, `critical`), `IconButton` (requires `label`), `Toggle`, `Checkbox`, `RadioGroup`, `Segmented`, `Chip`, `Slider`, `TextField`, `Select`, `DateField`, `MiniCalendar`.
- **Overlays (via `OverlayHost`):** `Popover` (corner-tucked via `placeFloating()`), `Menu`, `ContextArea`, `Tooltip`, `Sheet` (bottom sheet on `compact`, edge panel otherwise), `Dialog`, `NoticeHost`.
- **Feedback & structure:** `Progress`, `Meter`, `Readout`, `Activity` (breathing Marker — never spinners), `Placeholder`, `Badge`, `Avatar`, `Keycap`, `Callout`, `EmptyState`, `SafeArea`, `Columns`, `ListRow`, `Disclosure`, `Splitter`, `Lift` (clamped via `clampRect`).
- **Documents:** Wrap notes, handwriting, PDFs, or authored documents in `DocumentSurface` so themes never touch them.
- **Scoped previews:** Use `ThemeScope` to render a subtree under alternate axes (used by Theme Studio and World sky ground).

### Strict Native UI rules
1. **No hardcoded values:** Never hardcode colors, font families, radii, or durations; add missing tokens to `lib/aloft/` / `@sylf/design-system`.
2. **No theme-id branching:** Read semantic tokens (`theme.surface(...)`, `theme.marker`, `theme.glass`, `theme.motion`).
3. **Motion:** Move everything through `move()` and `fade()`—never call `withSpring` directly. Never use spinners; use `Activity` / `Placeholder`.
4. **Accessibility:** Always use `role` and `aria-*` props (work on both RN and react-native-web; `accessibility*` does not map on web). Give every interactive surface a name (`label` on `Press`/`IconButton`). Set `tabIndex` **on web only** (`tabIndex={-1}` hides controls from Android TalkBack).
5. **Liquid Glass:** Only `float` surfaces are translucent/blurred; `plane` and `raised` stay opaque. Desktop uses `useGlassLens` when live; tablets are frosted; Reduce Transparency / More Contrast forces solid.

## 3. Spaces, Home, Workspace, World & Study Session

- **One Space mounted at a time:** Keep restorable state small and serializable in `@sylf/spaces` via `setSpaceSnapshot`, never only in component state. Read `useShellMetrics()` (`rail`, `contentTop`) and `useDockMetrics()` to clear the top-left Spaces switcher and top Timer Dock.
- **Home (`spaces/home/`):** Five destinations (`today`, `plan`, `focus`, `circle`, `progress`). Destinations mount on first visit and stay mounted while hidden to prevent R15 native heap growth. Hide inactive destinations with `opacity: 0`, disabled pointer events, `aria-hidden`, `importantForAccessibility`, and `visibility: "hidden"` on web—**never `display: "none"`**. Keep gamification quiet; no looping animations in settled Home (only Today's island exception, paused off-screen and under reduced motion).
- **One Study Session:** Owned exclusively by `createStudySessionModel` in `@sylf/spaces`. Never keep a second timer or read `snapshot` in screens. Render time via `shell/session/SessionParts.tsx` and pass `live={false}` whenever a view is hidden. Never label unsaved local sessions as settled records.
- **Workspace (`spaces/workspace/`):** Keep `native/packages/spaces/src/workspace/` in step with web `lib/workspace/` when changing canvas/window/tool behavior.
- **Android / R15 memory guardrails:**
  - **Never render a full-window SVG** (`react-native-svg` rasterizes bitmaps at view size; use tiled bitmaps or plain views).
  - **Never animate shadows on a resizing surface** (scale with transforms and fade in a static shadow layer instead).
  - Pass SVG IDs derived from labels through `svgId()`.

## 4. Visual inspection & verification (Electron + checks)

> **CRITICAL:** `npm run web` (Expo web, port 8081) has **no backend** and stops at the connection screen. Never use it to test signed-in UI. Always inspect Native in **Electron**.

Run all commands from `native/`:

1. **Open signed-in app visually (throwaway loopback fixture, real repo audio):**
   ```bash
   SYLF_INSPECT_QUERY="space=home&home=focus&theme=signature&mode=dark" npm run desktop:inspect
   ```
   - Rerun `desktop:inspect` after source edits (it builds `apps/sylf/dist`). To reopen with a new query without rebuilding: `npm --workspace @sylf/desktop run inspect`.
   - Useful query params (`apps/sylf/src/shell/links.ts`):
     - `space=home|workspace|world`, `home=today|plan|focus|circle|progress`, `chapter=<showcase-chapter>`
     - `theme=signature|liquid|studio|arcane|voxel|cozy|student`, `mode=light|dark|system`
     - `accent=<rrggbb>&day=<rrggbb>&night=<rrggbb>` (no `#`), `textScale=1.3`
     - `session=clear|running|paused&sessionLength=25|open`
     - `wsClear=1&wsOpen=notes,pdfs&wsZoom=0.5&wsLayout=split`
     - `worldSky=auto|day|dusk|night&worldSection=...&worldHost=normal|fail-load|fail-save|slow`
   - Wait for any previous Electron instance to exit (single-instance lock).
2. **Prove behavior & capture screenshots automatically:**
   - Run existing checks with an output folder, e.g.:
     - `SYLF_DESIGN_CHECK_OUT=<dir> npm run desktop:design-check`
     - `SYLF_SPACES_CHECK_OUT=<dir> npm run desktop:spaces-check`
     - `SYLF_HOME_CHECK_OUT=<dir> npm run desktop:home-check`
     - `SYLF_WORKSPACE_CHECK_OUT=<dir> npm run desktop:workspace-check`
     - `SYLF_WORLD_CHECK_OUT=<dir> npm run desktop:world-check`
     - `SYLF_SESSION_CHECK_OUT=<dir> npm run desktop:session-check`
     - `SYLF_FOCUS_TOOLS_CHECK_OUT=<dir> npm run desktop:focus-tools-check`
     - `npm run desktop:frontend-check`
   - To add a check, follow [`apps/desktop/src/checks/focus-tools-check.mjs`](../../../../native/apps/desktop/src/checks/focus-tools-check.mjs) (`executeJavaScript` + `sendInputEvent` + `capturePage`), and add its flag to `FIXTURE_CHECK` in `apps/desktop/src/main.mjs` if signed-in.
3. **Full verification before finishing:**
   ```bash
   npm run verify
   ```
   Runs `typecheck`, `lint`, `test`, `check:boundaries`, `check:single-copy`, `build:web`, and `check:perf-budgets`. For preload/host edits also run `npm run desktop:self-test`.
