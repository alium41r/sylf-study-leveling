# Social: Rooms, Classic, Messages, Groups, and Focus Room (web)

**Current contract** for `/social` (`SocialScreen`), `/social/chat/[conversationId]` (`ChatThreadPanel`), and the pure engine in `lib/social-rooms/`. Source wins over this page: inspect `lib/social-rooms/`, `app/social/components/rooms/`, `app/social/components/ChatThreadPanel.tsx`, and `app/social/components/focus-party/`.

## Workspace Architecture (`SocialScreen` & `SocialRoomsContext`)

`app/social/page.tsx` renders `SocialScreen` (`app/social/components/SocialScreen.tsx`), which is also lazy-loaded by `mobile/src/components/MobileRouteOutlet.tsx` (so `app/social/` and `lib/social-rooms/` contain zero server-only or Node built-in imports).

`SylfAppShell` classifies `/social` and `/social/chat/*` as static-viewport routes (`isStaticViewportRoute`), locking outer document scroll so panels scroll independently inside `h-full min-h-0`.

`SocialRoomsContext` (`app/social/components/rooms/SocialRoomsContext.tsx`) coordinates:

- Live social queries via `fetchCachedJSON` (`/api/friends`, `/api/friends/requests`, `/api/conversations`) and `/api/user/privacy`.
- Real-time updates via `useRealtimePresence`, `usePostgresChanges`, and visibility-aware polling fallbacks.
- A shared 1 Hz visible-only `StudyTicker` (`useSocialStudyNow`) so studying timers never spawn per-row intervals or tick while the tab is hidden.
- Bridge to `FocusPartyContext` (`useFocusParty`), URL deep-links (`?tab=friends|messages|groups|party|requests`, `?chat=<id>`, `?invite=<code>`), and `Cmd/Ctrl+K` (`QuickSearchModal`).

## Layouts & Arrange Customization (`lib/social-rooms/layout-engine.ts`)

| Mode | Behavior |
| --- | --- |
| **Rooms** (default) | Floating perimeter widgets (`Dock`, `You`, optional `Search`, `Now box`), resizable `Channels` sidebar (`200–360px`, default `248px`), main stage, and optional `Side panel`. Supports `Apart` (gapped rounded cards) and `Joined` (edge-to-edge split panels). |
| **Classic** | Slim top title strip with `SylfMark`, anchored full-height left server/DM rail with Aloft Marker and bottom `You` controls, and a joined workspace card. |

**Arrange mode** (`Alt+A` to toggle in Rooms mode, `Escape` to exit) scales the stage frame to `0.90` and provides:

- **4 Presets**: `Dock below` (`bottom-middle`), `Dock left` (`left-top`), `Top bar` (`top-left`), and `Chat only` (`bottom-middle`, hides `Channels`).
- **13 Widget Slots**: 12 perimeter slots (`top-left|middle|right`, `left-top|middle|bottom`, `right-top|middle|bottom`, `bottom-left|middle|right`) plus `channel-bottom` (restricted to `you` and `nowBox`).
- **Interactions**: 5px-threshold pointer drag between zones (with dynamic horizontal/vertical `-3deg` drag ghost and `Join`/`Split` seam pills), click-to-open `WidgetInspectorPopover` (`Always there` / `Pop out on hover` / `Hide`, `Full` / `Compact`, slot `<select>`, `← Move earlier` / `Move later →`, and `Channels` width slider), plus the bottom-left `Not showing` tray.
- **Mobile (`<768px`)**: slides `Channels` into an accessible drawer and pins a bottom pill bar with `>=44px` touch targets.

## Channels, Folders, Stories, and Study Servers

- **ChannelsSidebar**: Houses `Find a chat` (`Cmd/Ctrl+K`), `Your people`, `Focus Room`, collapsible `Folders` (`ChatFolder` persisted per-user), `Direct Messages`, and `Study Servers` (categories + `text`/`voice`/`focus` channels).
- **Stories**: `StoryModal` (`Picture` with WebP canvas downscale `<=720px`, `Text` with 6 gradient backgrounds, `Share` event) and `StoryViewerModal` with 24-hour TTL (`STORY_TTL_MS`) and user-scoped storage caps.
- **Study Servers & DSL (`lib/social-rooms/server-dsl.ts`)**: `ServerModal` supports `Start fresh` (`# general` + `Study lounge` focus channel), `From code` (live syntax-highlighted DSL editor with line-numbered `DslDiagnostic`s and `.sylf`/`.txt` file upload), and `Join` (`encodeServerInvite` / `decodeServerInvite` supporting bare `sylf1_...` tokens or `?invite=` / `/invite/` links).

## Appearance & Aloft Token Compliance (`lib/social-rooms/appearance.ts`)

- Scoped CSS variables compile onto `[data-social-rooms-root]` via `compileSocialAppearanceVars(state, systemDark)`.
- `follow-aloft` (default) leaves global Aloft / `app/globals.css` tokens untouched (emitting only `--social-text-scale` when `!= 1`).
- Provides 8 solid themes (`dark`, `light`, `midnight`, `dim`, `ocean`, `forest`, `rose`, `paper`) + `match-system` + `Make your own` custom ground, 6 backdrop gradients (`aurora`, `sunset`, `lagoon`, `grape`, `ember`, `mint`), 14 accent swatches, 7 two-tone profile card color pairs, and a WCAG solver (`solveOnAccentColor`, `solveAccentTextColor`) guaranteeing `>= 4.5:1` contrast across all theme/accent combinations.
- Modals use native `<dialog>` (`showModal()`, `closedby="any"` + bounding-rect fallback, `overscroll-behavior: contain`); popovers use `[popover]` with corner-tucked Aloft radii; animations respect `prefers-reduced-motion: reduce`, `[data-motion="off"]`, and `[data-aloft-motion-reduced="true"]`.

## Profile Studio & profile cards

`ProfileCustomizationStudio` (`app/components/profile/`) edits one `ProfileStyleConfig`, which is stored in `characterConfig.profileStyle` and sanitised by `lib/profile-style.ts` (the catalogs, presets, `sanitizeProfileStyle`, `applyProfilePreset`, `randomizeProfileStyle` and `compileProfileStyleVars`). The same style renders in `PublicProfileModal`, the Rooms `You` widget (`RoomsWidgets`) and the studio preview.

- **Catalogs**:

  | Category | Options |
  | --- | --- |
  | Presets | 40, in 7 collections |
  | Card materials | 14 |
  | Frames | 17 |
  | Corner radii | 4 |
  | Avatar shapes | 9 |
  | Avatar decorations | 52 |
  | Profile effects | 46, with density and motion speed |
  | Animated banner scenes | 38 |
  | Gradient presets | 24 |
  | Banner patterns | 27, with strength and drift |
  | Background effects | 36 |
  | Name effects | 42 |
  | Name fonts | 18 |
  | Two-tone pairs | 47, in 7 families |
  | Accent swatches | 24 dark + 24 light |
  | Tag icons | 36 |

  Fields added after the original studio (`accentColor`, `cardRadius`, `effectDensity`, `motionSpeed`, `bannerPatternOpacity`, `bannerPatternMotion`) fall back to defaults when a saved style lacks them.
- **Rendering** (`app/components/profile/visuals/`):
  - `AvatarDecorations` draws decorations as SVG.
  - `ProfileEffects` drives effects with a seeded particle engine. Density sets the particle count, and `--ps-speed` scales every duration.
  - `BannerScenes` builds animated banners from layered, seamlessly looping SVG scenes. Patterns are SVG tiles whose ink turns dark on light banners.
  - `Cards.module.css` provides card materials (`::before`) and frames (`::after`).
  - `profileCardSkinClass(style)` composes the card from those materials and frames.
  - `DecoratedAvatar` with `plate` cuts the backing plate to the avatar shape.
- **Studio UI**:
  - Six tabs: Presets, Identity, Decorations, Effects, Banner & BG, Colours & Card. Each tab uses the shared `StudioGallery` (search, category chips, `LazyMount` previews that animate only on hover, focus or selection).
  - Phones and narrow tablets (under 900px) show one pane at a time: an **Edit / Preview** switch (`data-pane` on the split body) swaps the editor for the live preview, the Save / Discard bar stays reachable in both, header actions collapse to icons under 600px, text fields use 16px so iOS Safari does not zoom, and the studio fills the screen inside the safe areas.
  - The Colours & Card palette shows each two-tone pair as a miniature card (avatar, name and handle lines in the pair's own colours), with a sheen on hover.
  - Switching tabs jumps the editor back to the top instantly.
  - Undo and redo coalesce edits made within 450 ms (`⌘Z` / `⇧⌘Z`).
  - **Surprise me** builds a coherent random look, and a contrast readout shows the WCAG ratio.
  - The live preview has a motion pause toggle (`data-motion="off"`) and an "Elsewhere in Sylf" row of mini cards.
- **Contrast and motion**:
  - `compileProfileStyleVars` solves ink, accent and name colours to `>= 4.5:1` against the card colour. A colour that falls short is walked lighter or darker in its own hue (`getSafeAccentText`).
  - On light cards (`profileSurfaceTone`), names carry `data-surface="light"`, so fixed-palette name effects swap to deeper palettes. `ProfileEffectLayer surface="light"` passes every particle colour through `deepenParticleColor(hex, accent)`, which walks it down in its own hue to `>= 3.2:1` against white (colourless whites borrow the `accent` prop's hue), swaps the ambient layers (rays, fog, flash, bolts) for deep variants, and outlines particles in the card accent.
  - Secondary studio text uses `--studio-ink-quiet`, a mix of the Aloft soft and faint inks that holds `>= 4.5:1` in light mode, dark mode and with custom accents.
  - Name swatches follow the card's polarity, like the accent swatches.
  - All animation stops under `prefers-reduced-motion: reduce`, `[data-motion="off"]` and `[data-aloft-motion-reduced="true"]`. The studio's **Pause motion** sets `data-motion="off"` on the studio root, freezing the preview, gallery tiles and chrome.

## Chat Threads & Focus Room

- **Chat Threads (`ChatThreadPanel`)**: Shared by embedded Rooms DM/Group views and standalone `/social/chat/[conversationId]`. Preserves Supabase Realtime `postgres_changes`, visibility-aware polling fallback, optimistic send/edit/delete, cursor pagination, in-chat search, and `ChatDetailsDrawer`.
- **Focus Room** (user-facing name of Focus Party; code, APIs and routes keep the `focus-party` names): works like a voice channel. `FocusPartySection` renders `FocusRoomEntry` (`FocusRoom.module.css`, Aloft tokens and the `ChannelsStage` controls): the room name, the faces and count of session participants who have not left (all members, faded, when nobody is inside), and one centred button.
  - **Join** calls `enterFocus`, marks the auto-start hand-off and navigates straight to `/focus-party/[id]/focus`; **Return to room** navigates without re-entering; with no room yet, **Open a room** calls `createParty("<first name>'s room")` and navigates, where the room page's gate enters the session.
  - Pending invites (shown when you have no room) join the inviter's room in one click; secondary actions are Invite (hidden at 4/4), Leave room (`leaveParty`, confirmed) and, for the owner, Remove via a member's face (`kickMember`, confirmed).
  - The Focus Room row's green dot (sidebar and compact rail) shows only while a session is live, i.e. someone is in the room; the mobile tab is labelled **Room**.
  - There is no lobby, drop-in countdown, campfire meter or personal target picker. `FocusPartyRoom` keeps its HUD: people on the left with live timers, the Solo-matched timer dock (bottom centre by default, centred on the screen above 1180px and beside the people panel below that), play/pause, **Social** (back, staying in the room) and **Leave** (`leaveFocus`, banks time).
  - Members shape their own room in System Hub → Backdrops → **Timer layout → Focus Room**: timer style, side, height, size, details, dim, blur and a room backdrop of its own (device-local; see the [System Hub index](../../system-hub/README.md)). A left-docked timer stays beside the people panel at every width; with a room backdrop chosen, the room's backdrop button links to that setting instead of opening the picker.

## Verification

- `__tests__/social/social-rooms-engine.test.ts` covers layout presets/13 slots/ordering/fallbacks, WCAG `>= 4.5:1` contrast across all themes/accents/gradients/custom grounds, Server DSL parsing/diagnostics/roundtrip/invites, and user-scoped stores (folders, 24h story expiry).
- `__tests__/social/profile-style.test.ts` covers profile catalogs and their uniqueness, sanitisation of every field, including legacy styles, preset application, compiled vars, and `>= 4.5:1` contrast across presets and random styles. Test 9 of `__tests__/social/social-rooms-ui.test.tsx` drives the Profile Studio flow, and `__tests__/social/profile-visuals-surface.test.tsx` covers the light-card treatment of names and effects.
- `__tests__/focus/focus-party-*.test.tsx` and `__tests__/security/s3-social-authz.test.ts` cover Focus Room flows and social authorization invariants.
