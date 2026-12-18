# Super Simple mode (web)

Current behaviour of the web-only **Super Simple** mode. It is an optional, per-device layer on top of the normal website. Sylf Native is not affected, and no Super Simple state is stored on the account.

## What it is

- A switch in **System Hub → Appearance**: the "Super Simple" card sits above the Theme Studio ([`SuperSimpleCard.tsx`](../../app/settings/appearance/components/SuperSimpleCard.tsx), placed by [`AppearanceSettingsScreen.tsx`](../../app/settings/appearance/components/AppearanceSettingsScreen.tsx)).
- When on, the site shows less text, fewer features and flatter layouts: the three Spaces with fewer destinations each, a shorter System Hub, and per-page simplifications listed in [the surface table](#per-surface-summary).
- When off, the site renders exactly as before. Super Simple is a mode, not a replacement: both layouts stay and any user can switch at any time.
- Per device and per browser. It is not synced to the account, so the same user can have it on at home and off on a laptop.

## How it works

**Storage.** The state lives in `localStorage` under `sylf.web.superSimple.v1` ([`SUPER_SIMPLE_STORAGE_KEY`](../../lib/super-simple.ts)). Only `"1"`, `"true"` or `"on"` mean on; anything else, including a missing key or blocked storage, means off. Writes use `"1"` / `"0"`.

**Pre-paint boot script.** [`SUPER_SIMPLE_BOOT_SCRIPT`](../../lib/super-simple.ts) is injected into `<head>` in [`app/layout.tsx`](../../app/layout.tsx) next to the Aloft theme boot script. It reads storage and sets `<html data-simple="on">` before first paint, so CSS hooks apply with no flash. It never throws.

**Module-level store.** [`app/components/super-simple/SuperSimple.tsx`](../../app/components/super-simple/SuperSimple.tsx) is an external store (`useSyncExternalStore`), not a context, so it works anywhere with no provider. The server snapshot is always `false`, so hydration matches; the client reads storage lazily. Exports:

- `useSuperSimple()` returns `{ simple, setSimple, toggle }`.
- `getSuperSimple()` / `setSuperSimple(on)` for non-React code.
- `SimpleHide`, `SimpleOnly`, `SimpleSwap`: component helpers (see the contract below).

`setSuperSimple` writes storage, sets or removes the attribute, and notifies subscribers.

**Cross-tab sync.** A `storage` listener, attached on first subscribe and removed when the last subscriber leaves, re-reads the key when another tab changes it and updates the attribute and subscribers.

**Stylesheet.** [`app/super-simple.css`](../../app/super-simple.css) is imported from [`app/globals.css`](../../app/globals.css). It defines `--simple-on` (0 or 1) and the attribute-driven hooks below. It sets no colours.

## Developer contract

Make a surface Super-Simple-aware with the smallest tool that works:

| Need | Use | Notes |
| --- | --- | --- |
| Hide a block or control | `data-simple-hide` | Applies before hydration. |
| Show only in Super Simple | `data-simple-only` | Hidden in normal mode. |
| Shorten helper text, descriptions, subtitles | `data-simple-text="secondary"` | Hidden in Super Simple. |
| Decorative flourishes (icons, codes, eyebrows) | `data-simple-decor` | Hidden in Super Simple. |
| Cut long text to one line | `data-simple-clamp` | Line-clamp to one line. |
| Digits or a dock that a layout styles differently | `data-simple-digits`, `data-simple-dock` | Used by the classic timer layout ([`classic-simple.css`](../../app/focus/components/layouts/classic-simple.css)). |
| CSS-only rule for a CSS Module | `:global(html[data-simple="on"]) .className { … }` | Use in `*.module.css`. Also `--simple-on` for `calc()` math. |
| Different copy, structure or a different tree | JS: `useSuperSimple()`, `SimpleSwap`, `SimpleHide`, `SimpleOnly` | Needs React. |

**Attributes or JS?**

- Prefer attributes for hiding, shortening and copy-free decoration. They take effect before hydration, so the first paint is already simple.
- Use JS only when the structure, data or handlers change. Examples: per-Space simple destinations, a single-column Dashboard, a Sylvie conversation-only tab, or a Timer list instead of the full timer.
- JS-branched screens render the normal layout until hydration, then switch. The boot script does not cover them. Keep the normal layout's first paint harmless.

**Rules.**

1. Never hide a page's core job. The primary action and the main data must survive.
2. Never hide error, recovery or data-loss UI: sign-in and reconnect prompts, failed-save messages, conflict and "unsaved changes" warnings, and destructive-action confirmations.
3. Never hide the System Hub or Appearance entry. They are the only way to turn the mode off.
4. Keep the copy short but clear. Super Simple may rename a button ("Save", "Done") but must not change what it does.
5. Keep `aria-live` regions and accessible names, even when their visible text is hidden.

## Navigation

- The three Spaces stay, with the same top-left Spaces switcher (desktop rail and mobile popover) and Alt+1/2/3 shortcuts as normal mode. Each Space's rail keeps only `SIMPLE_DESTINATION_IDS` = **Today, Objectives, Timer, Social, Notes, Sylvie**: Home shows Today, Objectives, Timer, Social; Workspace shows Notes, Sylvie; Sylf World behaves as in normal mode. [`simpleDestinationsFor(space)`](../../lib/super-simple.ts) is `destinationsFor` filtered by that list, so admin, resources and world gating still apply.
- Calendar, Resources, Locker and Shop leave navigation but still open by URL. Their pages are not removed.
- Mobile: the top bar keeps the Space button and the full-screen toggle; streak and rank line are hidden. The Spaces popover keeps Settings (System Hub) and Logout, without Alerts or the companion switch. On the Social route, where the top bar is not drawn, the bottom nav also gets a Settings tab (`showSettingsTab`).
- The full-screen (immersive) button stays available in Super Simple: top-right bar, mobile top bar, Focus, Focus party, Sylvie, Planner, Social chat and Notes.
- Desktop: the rail foot keeps the System Hub button. The notification bell is hidden.
- The [Spaces navigation contract](../web/navigation/README.md) describes the normal switcher, which is unchanged when Super Simple is off.

## System Hub

- `SIMPLE_SETTINGS_SECTIONS` = **Account, Appearance, Alerts (`notifications`), Logout**. [`SettingsPanel.tsx`](../../app/components/SettingsPanel.tsx) shows them as one flat list with no category headings, titled "Settings".
- Admin tiles remain for admins; they are role-gated and kept.
- The System Hub's own sub-navigation (`MainHubLayout`, `AppearanceHubLayout`) is marked `data-simple-hide`.
- Appearance keeps the Super Simple card and the Theme Studio reduced to presets and mode only ([`ThemeStudio.tsx`](../../app/settings/appearance/components/ThemeStudio.tsx), `.studioSimple`).

## Per-surface summary

Read from the diffs of each changed file. "Keeps" is the core job. "Hides" is what Super Simple removes or shortens; everything else is unchanged.

| Surface | Keeps | Hides or changes |
| --- | --- | --- |
| Dashboard / Today ([`DashboardScreen.tsx`](../../app/dashboard/components/DashboardScreen.tsx)) | Profile card (compact: avatar, name, level and rank, View profile) with a thin XP bar, focus and quota numbers, one primary "start focus" action, quest checklist | Single column; Health bar, briefing, streak card, study circle and insights removed. |
| Objectives: Goals ([`GoalsTab.tsx`](../../app/goals/components/GoalsTab.tsx)) | New, name field, save, goal list with progress bar | Descriptions, deadlines, eyebrows, decorative copy; form labels shortened ("Name", "Save"). |
| Objectives: Quests ([`QuestsTab.tsx`](../../app/goals/components/QuestsTab.tsx)) | New, name, minutes, save, quest list | Goal theme line, weekly quest banner, duration hint, eyebrows. |
| Calendar ([`CalendarWorkspace.tsx`](../../app/calendar/components/CalendarWorkspace.tsx), [`EventEditor.tsx`](../../app/calendar/components/EventEditor.tsx)) | Schedule grid, events, "New" | Utility bar, study cells, week heading, daily section and footer, ink actions, schedule hints; editor advanced and extra fields. |
| Planner, Student Workspace ([`StudentPlannerWorkspace.tsx`](../../app/components/planner/student/StudentPlannerWorkspace.tsx)) | Schedule tab (forced), "New plan", "Continue", "Add plan" | Hero, study-plan heading, clarification block, retained-draft and long-outcome warnings, optional "changes or focus" field. |
| Timer ([`TimerScreen.tsx`](../../app/timer/components/TimerScreen.tsx), [`Timer.module.css`](../../app/timer/Timer.module.css)) | Today's total, list of quests and subjects, a start button per row | Full timer screen replaced by the list. |
| Subject modal ([`SubjectModal.tsx`](../../app/timer/components/SubjectModal.tsx)) | Name, save | Code field, colour picker, form grid, subtitle. The code is derived from the name. |
| Focus session ([`FocusScreen.tsx`](../../app/focus/components/FocusScreen.tsx), [`FocusSessionBar.tsx`](../../app/focus/components/FocusSessionBar.tsx), [`ClassicTimerLayout.tsx`](../../app/focus/components/layouts/ClassicTimerLayout.tsx)) | Nearly everything: huge digits, session bar (mode, title, backdrop, size, full screen), session dots, tools dock and window (all six tools), Controls panel, backdrop picker, shortcuts; "Viewing only" in a second tab | Tool and picker descriptions, helper copy, Elapsed/Daily total labels and the flowtime nudge; time-up copy simplified ("Done", "More time"); card chrome. |
| Focus party ([`focus-party/[id]/focus/page.tsx`](../../app/focus-party/[id]/focus/page.tsx), [`FocusPartyRoom.tsx`](../../app/social/components/focus-party/FocusPartyRoom.tsx)) | Room, joining state | HUD side stats, toasts, eyebrow, extra stats box. |
| Social: layout ([`RoomsShell.tsx`](../../app/social/components/rooms/RoomsShell.tsx)) | Channels and chat in a classic-style layout | Side panel and arrange widgets. |
| Social: sidebar ([`ChannelsSidebar.tsx`](../../app/social/components/rooms/ChannelsSidebar.tsx), [`MobileSocialHub.tsx`](../../app/social/components/rooms/MobileSocialHub.tsx)) | Direct messages (no folders), search row, room list | Folders and section headers, message snippets and times, filter chips, privacy box. |
| Social: people ([`YourPeopleStage.tsx`](../../app/social/components/rooms/YourPeopleStage.tsx)) | Friend list, "No friends yet" | Stories, server strip, roster controls, friend stats and card heads. |
| Social: chat ([`ChatHeader.tsx`](../../app/social/components/ChatHeader.tsx), [`ChatInputBar.tsx`](../../app/social/components/ChatInputBar.tsx), [`ChatEmptyState.tsx`](../../app/social/components/ChatEmptyState.tsx), [`MessageItem.tsx`](../../app/social/components/MessageItem.tsx), [`ChatThreadPanel.tsx`](../../app/social/components/ChatThreadPanel.tsx)) | Messages, input labelled "Message", send | Header details panel and rank decor, input hint and attachments, thread panel, message actions. |
| Social: channel ([`ServerChannelStage.tsx`](../../app/social/components/rooms/ServerChannelStage.tsx)) | Messages, input labelled "Message" | Topic, pinned banner, channel intro, stage actions. |
| Social: study together ([`StudyTogetherButton.tsx`](../../app/social/components/study/StudyTogetherButton.tsx), [`MobileSocialHub.tsx`](../../app/social/components/rooms/MobileSocialHub.tsx), [`YourPeopleStage.tsx`](../../app/social/components/rooms/YourPeopleStage.tsx)) | "Study together" in DM and group headers and on profiles; on a friend row and in "Studying now" while that friend is studying; group rows | "Studying now" when nobody is studying and its count; mobile "Direct messages" and "Groups" headers and the empty "Start a study group" row. |
| Social: study rooms ([`StudyRoomScreen.tsx`](../../app/social/components/study-room/StudyRoomScreen.tsx), [`StudyRoomOverlay.tsx`](../../app/social/components/study-room/StudyRoomOverlay.tsx), [`StudyRoomPeopleGrid.tsx`](../../app/social/components/study-room/StudyRoomPeopleGrid.tsx), [`StudyRoomChat.tsx`](../../app/social/components/study-room/StudyRoomChat.tsx), [`StudyRoomLobby.tsx`](../../app/social/components/study/StudyRoomLobby.tsx), [`CreateStudyRoomModal.tsx`](../../app/social/components/rooms/CreateStudyRoomModal.tsx)) | Room bar, the Focus page, the people page (reached from the room bar's people button), ranked timer cards, chat messages and sender names, lobby join, room name field, the delete warning | Page dots, avatar strip, join and leave toasts, people-page counts and "together" total, chat timestamps, lobby topic and explainer, create-room helper and category picker (the default category is used). |
| Social: settings ([`SocialSettingsModal.tsx`](../../app/social/components/rooms/SocialSettingsModal.tsx)) | Only tabs in `SIMPLE_SETTINGS_TABS` | Group labels; descriptions and subtitles (CSS). |
| Notes ([`NotesScreen.tsx`](../../app/notes/components/NotesScreen.tsx), [`Notes.module.css`](../../app/notes/Notes.module.css)) | One column of notes, "New note", search | Onboarding trust and privacy copy, navigation hints and footer, subject details, card actions, extra headings. Shorter copy ("Connect Drive"). |
| Notes: document toolbar ([`DocumentWorkspace.tsx`](../../app/notes/components/workspace/DocumentWorkspace.tsx), [`NotesToolbar.tsx`](../../app/notes/components/workspace/NotesToolbar.tsx)) | Core editing actions | Paper and background, versions and details menu items; PDF text box, comment, pen/finger toggle, search, insert, fullscreen, recolour swatches, arrange. |
| Sylvie ([`SystemScreen.tsx`](../../app/system/components/SystemScreen.tsx), [`ConversationPanel.tsx`](../../app/system/components/ConversationPanel.tsx)) | In Workspace navigation; conversation (forced to the conversation tab), New chat, full screen; "Ask anything" | Mode switcher, archives, eyebrows, starter prompts. |
| Resources ([`ResourcesScreen.tsx`](../../app/resources/components/ResourcesScreen.tsx), [`ResourcePaperScreen.tsx`](../../app/resources/components/ResourcePaperScreen.tsx), [`ResourceDocumentList.tsx`](../../app/resources/components/ResourceDocumentList.tsx), [`ResourceSubjectScreen.tsx`](../../app/resources/components/ResourceSubjectScreen.tsx)) | Subjects, papers, documents | Subject counts, filter bar and result line (saved filters are ignored, so every paper stays reachable), paper codes, long notes, worksheet copy. |
| Library and Resources request ([`MyLibraryScreen.tsx`](../../app/resources/components/MyLibraryScreen.tsx), [`ResourcesRequestScreen.tsx`](../../app/resources/components/ResourcesRequestScreen.tsx)) | Empty-state and request status | Descriptions, detail lines. |
| System Hub shell ([`SettingsPanel.tsx`](../../app/components/SettingsPanel.tsx), [`MainHubLayout.tsx`](../../app/settings/components/MainHubLayout.tsx), [`AppearanceHubLayout.tsx`](../../app/settings/components/AppearanceHubLayout.tsx), [`SystemLibrary.tsx`](../../app/settings/components/SystemLibrary.tsx)) | Flat list of four tiles plus admin tiles | Category headings, sub-navigation, library eyebrow. Title becomes "Settings". |
| Account ([`AccountSettingsScreen.tsx`](../../app/settings/account/components/AccountSettingsScreen.tsx)) | Account settings | Plan badge and extra controls (`SimpleHide`), descriptions. |
| Alerts ([`NotificationsSettingsScreen.tsx`](../../app/settings/notifications/components/NotificationsSettingsScreen.tsx)) | Alert switches that are not progression | Descriptions, progression alert section (see limits). |
| Theme Studio ([`ThemeStudio.tsx`](../../app/settings/appearance/components/ThemeStudio.tsx)) | Single column with the studio's simple branch | Studio sections that the component hides in Super Simple (`simple ? null : …`). |
| Global: top bar ([`TopRightBar.tsx`](../../app/components/TopRightBar.tsx), [`SidebarWrapper.tsx`](../../app/components/SidebarWrapper.tsx)) | Full-screen button (top-right on desktop, top bar on mobile); mobile Space button | Sylph and streak badges, mobile rank line and streak. |
| Global: rail and bottom nav ([`Sidebar.tsx`](../../app/components/Sidebar.tsx), [`MobileBottomNav.tsx`](../../app/components/MobileBottomNav.tsx)) | Spaces switcher, per-Space simple destinations, System Hub | Calendar, Resources, Locker and Shop entries; notification bell; companion switch. |
| Global: Acoustics island ([`AcousticsDynamicIsland.tsx`](../../app/components/AcousticsDynamicIsland.tsx)) | Island while a track is playing | Expanding the pill, its labels. |
| Global: Sylvie companion ([`SystemAIProvider.tsx`](../../app/components/system/SystemAIProvider.tsx)) | Sylvie pages (by URL and navigation) | Floating companion presence while the companion is visible. |
| Global: toasts and overlays ([`SessionEndToast.tsx`](../../app/components/SessionEndToast.tsx), [`SessionInviteToast.tsx`](../../app/components/SessionInviteToast.tsx), [`LevelUpOverlay.tsx`](../../app/components/LevelUpOverlay.tsx)) | Short session summary, "Accept" on invites | Level-up celebration is acknowledged immediately and not shown. |
| Global: profile modal ([`PublicProfileModal.tsx`](../../app/components/PublicProfileModal.tsx)) | Name and core profile | Extra sections (lean view, unless previewing). |

## Known limits

- **Per device only.** Storage is per browser profile. Clearing site data resets it to off.
- **JS-branched screens show the normal layout until hydration.** Attribute-based hiding applies before paint; `SimpleSwap`, `SimpleHide` and `useSuperSimple` branches do not.
- **Saved view preferences persist.** The Calendar week view and the Notes list view are saved. Their switches are hidden in Super Simple, so the saved choice still applies.
- **Progression alert toggles are hidden.** The alert switches for progression are not shown in Super Simple. Other alert switches remain.
- **Deleting subjects is not available** in Super Simple. Subjects can still be created and renamed.
- **Subject codes are derived from the name** in Super Simple, so the code field is not shown.
- Super Simple does not change any data, permissions, reward logic or the timer. It only changes presentation and navigation.

## Tests

- [`__tests__/lib/super-simple.test.ts`](../../__tests__/lib/super-simple.test.ts): storage parsing and serialisation, the boot script, simple destinations and settings sections.
- [`__tests__/app/super-simple-mode.test.tsx`](../../__tests__/app/super-simple-mode.test.tsx): render tests in both modes for the Appearance toggle (storage + `<html data-simple>`), the System Hub tiles, the mobile bottom nav, the Theme Studio and the chat composer. jsdom loads no stylesheet, so attribute-hidden controls are checked by their `data-simple-*` contract; verify visual hiding in a browser at desktop and mobile widths.
