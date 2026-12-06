# Social: Focus Party, Messages and Groups (web)

**Current contract** for the website's Focus Party flow and the Messages and Groups tabs on `/social`. Source wins over this page: start at `app/social/components/focus-party/` and `app/social/components/comms/`.

## Focus Party

State has a single owner, `FocusPartyContext` (`useFocusParty`). The screens below only present it.

| Screen | Component | What it shows |
| --- | --- | --- |
| Party hub (no party) | `FocusPartyEmptyState` | A solo stage with your character and two open seats, a party-name field with a name dice (`rollPartyName`), **Create party**, and pending invitations with Join/Decline. |
| Lobby | `FocusPartyLobby` + `PartyStage` | Up to four members on pedestals (you in the centre, the leader crowned) with a state ribbon (In lobby, In focus room, Focusing, Paused). Then a launch bar: the campfire meter, your target picker and **Drop in**. Below sits the squad feed, shown only when it has entries. Friends are invited by clicking an open seat. |
| Focus room | `FocusPartyRoom` at `/focus-party/[id]/focus` | A light HUD over your own focus background. A left panel holds the party name, studying count and campfire, the squad with live timers, and your target. The rest of the screen is the timer. Feed toasts appear briefly at the top right. |

Members without pixel companion art appear as a block character with their initial (`PartyCharacter` / `BlockBuddy` in `PartyVisuals.tsx`).

### Entering focus

1. **Drop in** saves your target, plays a 3-2-1 countdown (skipped under reduced motion) and calls `enterFocus()` at the same time.
2. Once both are finished, the lobby marks the party for auto-start (`markPartyAutostart`, sessionStorage, 2-minute TTL) and navigates to the room. `FocusPartySection` no longer redirects on `viewMode`, so the lobby controls when navigation happens.
3. In the room, `consumePartyAutostart` starts your timer once. Without the mark (a reload, a direct link, or arriving via **Return to room**) you press Start as before.

Leaving the room (**Lobby**) keeps your timer state. **Leave focus** calls `leaveFocus()`. Timer time is still derived from epoch snapshots by the context, and none of these screens record time themselves.

### Room timer and auto-hide

`FocusPartyTimerLayoutRouter` shows the same dock as Solo Focus for the member's backdrop: the full-size dock of the backdrop's layout (Classic, Anime, Landscape, Fantasy), placed by the backdrop's timer position. An explicit left, right or centre setting wins; `auto` docks opposite the focal point. Placement applies from `md` up, and below that the dock is centred. Landscape docks low, as in Solo Focus, and the other layouts are centred vertically. Backdrop, layout and position come from the existing focus background preference (System Hub > Backdrops).

**Hide** (`useIdleHide`) is a device-local toggle (`sylf:party-room-autohide`). When it is on, everything except the timer, including the cursor, fades after 4 seconds without input and returns on any pointer, touch, wheel or key input.

### Campfire, target and feed

- **Campfire** (`getCampfireProgress`) tiers the session's `collectiveSeconds`: Spark from 1 s, Kindling at 15 min, Campfire at 1 h, Bonfire at 3 h, Beacon at 6 h. It is presentation only and grants no rewards.
- **Target** (`readPartyTarget` / `writePartyTarget`) is a personal, device-local choice (Open, 25, 50 or 90 min, plus an optional label), stored in localStorage per user. The party session API has no per-member goals, so no other member ever sees it.
- **Squad feed** (`usePartyFeed`, `diffPartySnapshots`) is derived by diffing successive party/session snapshots: joins, leaves, drop-ins, focus, pauses, resumes, leaving focus with time banked, and campfire tier-ups. Because it is derived from snapshots, it works the same under Supabase Realtime and the polling fallback, and it starts empty on page load.

## Messages and Groups

`SocialScreen` renders `MessagesHub` and `GroupsHub` (in `app/social/components/comms/`) for the `messages` and `groups` tabs.

- **Messages**: an "Online now" dock of friends (studying first; tap to open a DM), an All/Unread filter, search, and threads with presence, rank, a live "Studying" tag and a NEW chip.
- **Groups**: squad cards with the group image or a generated pixel crest (`PixelCrest`, derived from the group id and name), a member stack, online count and the latest message, plus a **New group** tile.
- **Create group**: `CreateGroupModal` takes a name, an emblem (upload downscaled to 400 px webp, an image link, or the generated crest) and a friend picker. It posts to `/api/conversations` through `SocialScreen.handleCreateGroup`, as before.

Chat threads (`/social/chat/[id]`) keep their logic; only their header, bubbles and composer were restyled. Own-message bubbles use `--accent-foreground` on the accent fill.

## Appearance

Type follows the rest of the site: upright Rajdhani headings in title case, with small uppercase labels only on buttons, tabs and status tags. Copy is limited to titles, buttons and status. Explanations live in tooltips or not at all.

Styles live in `FocusParty.module.css` and `Comms.module.css` and use the semantic tokens from `app/globals.css`, so light/dark mode, custom accents and custom backgrounds apply. Filled accent controls use `--accent-foreground`. Animations stop under `prefers-reduced-motion` and `[data-motion="off"]`.

## Tests

`__tests__/focus/focus-party-*.test.tsx` cover the screens and flows. `__tests__/focus/focus-party-lobby-helpers.test.ts` covers the campfire tiers, feed diffing, target storage, the auto-start hand-off, room auto-hide and the formatters.
