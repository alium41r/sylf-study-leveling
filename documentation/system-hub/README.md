# System Hub documentation

This area covers the **System Hub**, including Main, Appearance, Collection, and Achievements.

## Overlay

[`SettingsPanel`](../../app/components/SettingsPanel.tsx) opens as three cards: **You** (Stats, Rankings, Collection, Achievements), **Style** (Appearance, Backdrops, Modes) and **Config** (Account, Alerts, Logout), plus an Admin card for administrators. On a phone every group fits one screen without scrolling; tablets use two columns and desktops three. Super Simple keeps its flat list.

The former System Hub **Archive** and **Calendar** pages were removed. `/settings/archive` redirects to `/dashboard` and `/settings/calendar` to `/calendar` (see `next.config.ts`). The [archive catalog](../../lib/archive-catalog.ts) remains as Sylvie's knowledge source and is read by Sylf Native.

## Main

- [Stats](../../app/settings/stats/components/StatsSettingsScreen.tsx) presents study rhythm, subject allocation, objectives, recent sessions, level progression, and expandable cognitive investments. The activity chart supports 7- and 30-day views and keyboard, pointer, and touch inspection. Daily activity uses the API's user-local calendar dates; session timestamps use the account timezone. The chart covers 30 days, recent sessions and subject summaries cover 35 days, and lifetime focus is labeled separately.
- [Rankings](../../app/settings/rankings/components/RankingsSettingsScreen.tsx) combines personal standing with the global or friends ladder. Level, focus hours, weekly streak, and quest ordering still use the existing API. Friends standing uses `friendRank`; the global ladder shows up to 50 entries while retaining personal standing outside that list. Loading and failed requests cannot display a previous sort's scores. Unranked accounts have no invented percentile.
- [Modes](../../app/settings/modes/components/ModesSettingsScreen.tsx) retains all seven study modes and their timer setting keys, defaults, and ranges. Browsing a mode does not activate it. Configuration edits save automatically to the existing device-local `study_mode_config`; activation selects the mode for the next Focus session. The chooser sits beside settings on desktop and scrolls horizontally above settings on smaller screens. Failed storage writes are reported without claiming a successful save.

These screens share [Main Hub navigation and controls](../../app/settings/components/MainHubLayout.tsx), with page-specific CSS Modules and existing appearance tokens. Appearance-category screens and their shared stylesheet are separate from the Main redesign. The 16 October redesign report includes verification, screenshot evidence, and known unrelated test failures.

## Appearance category

- [Appearance](../../app/settings/appearance/components/AppearanceSettingsScreen.tsx) is the Theme Studio from Sylf Native: seven themes, fifteen axes, saved themes, undo/redo and accessibility preferences, applied to the whole site at once. The engine, persistence and account-sync rules are in [Aloft on the web](../design/aloft-web.md). Failed account synchronization is reported separately from the device-local save and can be retried.
- [Backdrops](../../app/settings/focus-backgrounds/components/FocusBackgroundsSettingsScreen.tsx) replaces the **Focus Environments** display name. The existing `/settings/focus-backgrounds` route and preference contracts are unchanged. Browsing previews an image before explicit activation. Discover shows the official catalog; Your library retains private uploads, naming, focal-point editing, timer placement, quota, and deletion. The existing [focus background hook](../../app/focus/hooks/useFocusBackground.ts) owns loading, selection, signed URLs, and synchronization. Its library response now also exposes the existing API quota and load error to this screen. Timer previews reuse the inert layout adapter and never start a session.
  - **Timer layout** (`TimerLayoutSettings`, anchor `#timer-layout`; `#timer-layout-room` opens the Focus Room tab) customises the **Focus timer** and the **Focus Room** separately: side (left/centre/right), height (top/middle/bottom), size (80–130%, CSS `zoom`), Full/Compact details, backdrop dim and blur, and for the room a backdrop of its own (or the Focus timer's). Defaults keep earlier behaviour: the Focus timer follows each backdrop, the room docks bottom centre. Phones keep the timer centred.
  - **Customise** on a built-in backdrop (Classic Sylf or an official scene) opens `PresetEditor` to override its timer placement and focal point (there is one timer framing, Classic, so no style choice; saved `style` values from earlier versions are dropped on read, and stored `classic`/`anime`/`landscape`/`fantasy` layout keys all render as Classic); only differences from Sylf's original are kept, and **Restore original** clears them. Personal backdrops keep their server-side editor.
  - These settings are device-local: [`lib/focus-timer-customization.ts`](../../lib/focus-timer-customization.ts) normalises and stores them (`sylf_focus_timer_custom_v1`, with same-tab and `storage` events), and `useFocusBackground` exposes them (`timerCustomization`, `updateTimerCustomization`, `resolveBackdrop`) and applies preset overrides to the active backdrop. `FocusScreen` and `FocusPartyRoom` resolve placement with `resolveTimerPlacement` and pass it to the layouts, `FocusPartyTimerLayoutRouter` and `FocusBackgroundRenderer`.

These screens use [Appearance Hub navigation](../../app/settings/components/AppearanceHubLayout.tsx), the existing Main control tokens, and native modal dialogs with focus restoration. Backdrops is also the label in System Hub, Collection, and the timer picker. The 17 October implementation report records responsive, appearance, interaction, and build verification.

## Collection and Achievements

Current entry points are [Collection](../../app/settings/collection/), [Achievements](../../app/settings/achievements/), [collection logic](../../lib/system-collection.ts), [achievement catalog](../../lib/achievements-catalog.ts), and [achievement API](../../app/api/achievements/route.ts).

The 1 October refresh audit is a historical implementation/audit report. It records retired content, reward changes, coverage, and its test/build results; it is not a standalone current feature specification. No separately associated evidence files were found for this report.

The `/system` conversation/Planner workspace is a distinct source area: [Sylvie screen](../../app/system/components/SystemScreen.tsx) and [Planner documentation](../planner/README.md).
Its conversational runtime, selective Archive retrieval and confirmation/Planner boundaries are described in the [Sylvie contract](../sylvie/README.md).

The AI companion is **Sylvie**. The sidebar, conversation headers and authors, quick assistant, focus tool, planner guidance, and AI persona prompts use that name. Its shared [crescent-and-sparkle icon](../../app/components/icons/SylvieIcon.tsx) replaces the old AI aperture. The app remains Sylf; progression, currency, System Hub, API routes, and stored message role identifiers keep their existing meaning.

- **Studio** ([`app/settings/studio/`](../../app/settings/studio/components/StudioScreen.tsx)) is the administrators' catalog of Focus Timer backgrounds: categories, uploads, focal point and timer placement, activation, ordering, replacement and deletion. It sits in the Hub's ADMIN group with Resources access, shown only to administrators, and was moved from the Workspace rail. The old `/admin/background-studio` and `/studio/*` addresses redirect to `/settings/studio`.
