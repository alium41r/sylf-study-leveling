# System Hub documentation

This area covers the **System Hub** pages.

## Overlay

[`SettingsPanel`](../../app/components/SettingsPanel.tsx) opens over a blurred page as three cards: **You** (Stats, Rankings, Collection, Achievements) across the top and, side by side below it from 640px, **Style** (Appearance, Backdrops, Modes) and **Config** (Account, Alerts, Logout), plus a full-width Admin card for administrators. On a phone the cards stack and fit one screen. Write `backdrop-filter` without a hand-written `-webkit-` line: the build drops the standard property when both are present, and Chrome then shows no blur. Super Simple keeps its flat list.

The former System Hub **Archive** and **Calendar** pages were removed. `/settings/archive` redirects to `/dashboard` and `/settings/calendar` to `/calendar` (see `next.config.ts`). The [archive catalog](../../lib/archive-catalog.ts) remains as Sylvie's knowledge source and is read by Sylf Native.

## Page kit and rules

Every page is the [`HubPage`](../../app/settings/components/hub/HubPage.tsx) frame (icon-only back, voice-font title, 72rem max width, optional action and tabs) with one hero visual and a small bento of `HubCard`/`StatTile`. The kit lives in [`app/settings/components/hub/`](../../app/settings/components/hub/index.ts) (`HubPage`, `HubGrid`, `HubCard`, `StatTile`, `Ring`, `HubSheet`, `HubEmpty`, `HubState`, `HubSkeleton`, `HubLoading`). Rules:

- Words are titles, labels of one to three words and numbers. Errors, destructive consequences and empty states are the only sentences. Meaning removed from sight stays as `aria-label`/`title`.
- Secondary controls and long lists open in a bottom-rising `HubSheet` or sit behind a segmented control. First screen at 375px shows the hero and the main action.
- Aloft tokens only (see [Aloft on the web](../design/aloft-web.md)); radius, border and shadow come from tokens so every theme works. Touch targets are 44px, inputs 16px, and nothing overflows at 320px.
- Each route's `loading.tsx` renders `HubLoading` (the same frame with a skeleton, no copy).
- Screens keep their exported names and paths because the Capacitor client imports them.

## Pages

- [Stats](../../app/settings/stats/components/StatsSettingsScreen.tsx): a study-clock and rhythm hero (7/30 days) with level ring, subject ring, quest completion, recent sessions and cognitive attributes below it. Daily activity uses user-local dates; session timestamps use the account timezone.
- [Rankings](../../app/settings/rankings/): a podium of the top three with a "You" bar, a global/friends switch and sort chips; the ladder (up to 50) sits under the podium and personal standing stays visible outside it. Friends use `friendRank`. Failed or loading requests never show a previous sort's scores, and unranked accounts get no invented percentile.
- [Modes](../../app/settings/modes/components/ModesSettingsScreen.tsx): a dial of the seven study modes around a ring of the selected mode's timer; durations are tuned in a sheet (`ModeTuneSheet`). Browsing does not activate a mode; edits save to the device-local `study_mode_config`, and failed writes are reported.
- [Appearance](../../app/settings/appearance/components/AppearanceSettingsScreen.tsx): a theme carousel stage (swipe to preview, **Use** to apply) above grouped axis tiles that open their controls in sheets, plus saved themes, undo/redo and the Super Simple card. Engine and sync rules are in [Aloft on the web](../design/aloft-web.md).
- [Backdrops](../../app/settings/focus-backgrounds/components/FocusBackgroundsSettingsScreen.tsx): a stage preview with a backdrop rail (Discover / Your library). Timer placement (`TimerAdjust`, `PlacementGrid`, `FocalPicker`), preset overrides (`PresetEditor`) and private-upload editing (`BackdropEditor`) open from the stage. Route `/settings/focus-backgrounds` and preferences are unchanged; browsing previews only and never starts a session. Anchors `#timer-layout` and `#timer-layout-room` still open the Focus timer / Focus Room layout.
  - These settings are device-local: [`lib/focus-timer-customization.ts`](../../lib/focus-timer-customization.ts) normalises and stores them (`sylf_focus_timer_custom_v1`), and the [focus background hook](../../app/focus/hooks/useFocusBackground.ts) owns loading, selection, signed URLs, synchronization and the placement resolution used by `FocusScreen` and `FocusPartyRoom`. Built-in backdrops keep only differences from Sylf's original; **Restore original** clears them.
- [Collection](../../app/settings/collection/components/CollectionSettingsScreen.tsx): an equipped hero with progress rings per category; each category opens in a sheet. Shop and companion sections hide while Sylf World is off.
- [Achievements](../../app/settings/achievements/components/AchievementsSettingsScreen.tsx): an overall ring, a "Next up" card and medallions by category; details open in `AchievementSheet`/`OverallSheet`. Logic in [`achievementsLogic.ts`](../../app/settings/achievements/components/achievementsLogic.ts).
- [Account](../../app/settings/account/components/AccountSettingsScreen.tsx): an identity hero and a grid of tiles (profile, security, sessions, privacy, connected accounts, danger), each opening a sheet. Danger actions (log out, log out everywhere, reset progress, delete account) keep their proofs (password or emailed code) and consequence text.
- [Alerts](../../app/settings/notifications/components/NotificationsSettingsScreen.tsx): an alert dial for the overall level with per-category tiles and a segmented level control.
- [Logout](../../app/settings/logout/page.tsx): a single narrow confirmation card.
- Admin only: [Resources access](../../app/settings/resources-access/components/ResourcesAccessScreen.tsx) (requests first, then approved/removed, search to approve anyone) and Studio (below).

## Collection and Achievements

Current entry points are [Collection](../../app/settings/collection/), [Achievements](../../app/settings/achievements/), [collection logic](../../lib/system-collection.ts), [achievement catalog](../../lib/achievements-catalog.ts), and [achievement API](../../app/api/achievements/route.ts).

The 1 October refresh audit is a historical implementation/audit report. It records retired content, reward changes, coverage, and its test/build results; it is not a standalone current feature specification. No separately associated evidence files were found for this report.

The `/system` conversation/Planner workspace is a distinct source area: [Sylvie screen](../../app/system/components/SystemScreen.tsx) and [Planner documentation](../planner/README.md).
Its conversational runtime, selective Archive retrieval and confirmation/Planner boundaries are described in the [Sylvie contract](../sylvie/README.md).

The AI companion is **Sylvie**. The sidebar, conversation headers and authors, quick assistant, focus tool, planner guidance, and AI persona prompts use that name. Its shared [crescent-and-sparkle icon](../../app/components/icons/SylvieIcon.tsx) replaces the old AI aperture. The app remains Sylf; progression, currency, System Hub, API routes, and stored message role identifiers keep their existing meaning.

- **Studio** ([`app/settings/studio/`](../../app/settings/studio/components/StudioScreen.tsx)) is the administrators' catalog of Focus Timer backgrounds: categories, uploads, focal point and timer placement, activation, ordering, replacement and deletion. It sits in the Hub's ADMIN group with Resources access, shown only to administrators, and was moved from the Workspace rail. The old `/admin/background-studio` and `/studio/*` addresses redirect to `/settings/studio`.
