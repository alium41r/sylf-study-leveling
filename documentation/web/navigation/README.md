# Web navigation: Spaces

**4 December 2026.** The current contract for the website's global navigation. Source wins if anything here disagrees: [`lib/spaces-navigation.ts`](../../../lib/spaces-navigation.ts), [`app/components/Sidebar.tsx`](../../../app/components/Sidebar.tsx), [`app/components/SidebarWrapper.tsx`](../../../app/components/SidebarWrapper.tsx), [`app/components/spaces/`](../../../app/components/spaces/) and [`app/components/SylfAppShell.tsx`](../../../app/components/SylfAppShell.tsx). Tests: [`__tests__/lib/spaces-navigation.test.ts`](../../../__tests__/lib/spaces-navigation.test.ts) and [`__tests__/components/sidebar-animation.test.tsx`](../../../__tests__/components/sidebar-animation.test.tsx).

The website follows Sylf Native's three Spaces — Home, Workspace and Sylf World — and its navigation and motion design ([Native Spaces guide](../../native/spaces/README.md), [Home rail](../../native/home/README.md#2-the-rail)). It is an adaptation, not a copy: the web's pages differ from Native's, so the web keeps its own pages, page names and page icons and groups them into the Spaces below. The previous collapsible 280 px sidebar is gone.

## 1. Which page lives where

`lib/spaces-navigation.ts` is the only place that says this. Anything it does not classify belongs to Home, as Native opens on Home.

| Space | Rail (in order) | Also belongs here, without a rail entry |
| --- | --- | --- |
| **Home** | Today (`/dashboard`), Objectives (`/goals`, `/quests`), Calendar (`/calendar`), Timer (`/timer`), Social (`/social`, chats included) | The Planner preview (`/planner`, gated by capability, sits with Native's Plan), focus sessions and parties, profiles (`/profile/*`, as Native shows people in Circle), `/dashboard-design` |
| **Workspace** | Notes (`/notes`), Sylvie (`/system`), Resources (`/resources`; approved accounts only) | — |
| **Sylf World** | World (`/world`, computers only), then Locker (`/locker`) and Shop (`/inventory`, `/shop`) while they are switched on | — |

**Studio** (the focus-background catalog) is an administrator tool and is not on any rail. It lives in the System Hub's ADMIN group beside Resources access, at `/settings/studio` ([`app/settings/studio/`](../../../app/settings/studio/)). `/admin/background-studio`, `/studio` and `/studio/backgrounds` redirect there. Access is enforced on the server by `requireAdmin` in `/api/admin/focus-backgrounds*`; the Hub tile only hides the link from non-administrators.

Why: Native puts Planner and Calendar in Home's Plan ([ADR 0014](../../native/decisions/0014-home-hub-and-workspace-scope.md)), the session threshold in Home's Focus (the web's Timer page), friends in Home's Circle, Notes and Sylvie in Workspace, and the collection, Locker and Shop in World. The dashboard is labelled **Today**, as in Native, because the Space is now called Home.

The navigation is hidden on the same routes as before: `/`, `/login`, `/register`, `/onboarding`, `/companion-prototype`, `/focus`, `/world`, `/settings/*` and `/focus-party/*` (`showsSpacesNavigation`). Notes keeps the navigation like every other Workspace page, inside an open document too, so the Spaces icon and rail (or the mobile top bar) are always a way out of it; Notes' own header keeps its "Back to Sylf" in the library.

## 2. Desktop (768 px and wider)

- **The switcher.** One Spaces icon on a quiet plate in the top-left corner. The icon is a grid of four cells, and the empty cell's mark says the current Space (top left Home, top right Workspace, bottom right Sylf World). Pressing it grows the same plate into a bar with Home, Workspace and Sylf World (a `scaleX` from the icon's corner, no clipping, one still shadow that fades in last). Tabs fade in as the plate reaches them, and the accent Marker flies from the icon to the current Space. The bar drops its labels before it would leave the window.
- **Choosing a Space** opens the page last used in it, or its first page. Each Space remembers its last rail page per account on this device (`sylf.web.spaces.v1:<userId>` in `localStorage`; only page ids, validated on read; a remembered id that is no longer on the rail, such as the former Studio entry, is dropped).
- **The rail.** An 80 px column (`--spaces-rail-width`) under the icon with the current Space's pages, icon above label, vertically centred. The Marker travels along the rail's left edge to the current page and fades out on pages that have no rail entry. A new Space's rail arrives from the side that Space sits on in the bar.
- **The foot** keeps everything the old sidebar had: show/hide companion, notifications (opening to the right), the System Hub, and the account (avatar), whose menu has View profile and Logout.
- **The page** glides in from the new Space's side (24 px, scale 0.985, none into Workspace, as Native) when navigation crosses Spaces. Pages within one Space change without it. Only `transform` and `opacity` animate (Web Animations API on `<main>`), and nothing remounts.

| Input | Behaviour |
| --- | --- |
| Pointer | Click; hover shows tooltips on the icon-only controls. An outside click closes the bar without acting on what is underneath |
| Keyboard | Enter or Space on the icon opens the bar and focuses the current Space; Left/Right move and wrap, Home/End jump, Enter opens, Escape and Tab close, focus returns to the icon. The rail uses roving focus: Up/Down move and wrap, Tab leaves for the page. **Alt + 1, 2, 3** go straight to a Space (physical key, so it works on a Mac); they stand aside while typing and behind an open modal. Native's Cmd/Ctrl + digit is not used, because browsers reserve it for tabs |
| Screen readers | The icon names the current Space; the bar is a labelled navigation that is `inert` and `aria-hidden` while closed; the current Space and page carry `aria-current`; a Space change is announced through a polite live region |

## 3. Mobile (under 768 px)

The sticky top bar keeps the profile and status chips; its left button is now the Spaces icon. It opens the floating drawer, which holds the System Hub, notifications and profile card, then a tab per Space with the viewed Space's pages beneath. A tab shows that Space's pages (sliding in from its side) without navigating; a page opens on tap and closes the drawer. The current Space's tab lights its mark. Companion and Logout sit at the foot. The chat page still hides the mobile navigation.

## 4. Motion and appearance

Springs follow Native's Glide motion (lift for the plate, settle for the Marker, glide for a rail's entrance) through framer-motion, inside the app's `MotionConfig reducedMotion="user"`. With reduced motion everything becomes short fades. Colours are the semantic tokens only (`--surface-*`, `--text-*`, `--border-subtle`, `--accent-primary`, `--accent-text`), so light/dark mode and custom accents and backgrounds apply. The Spaces and Today glyphs are Native's own icon set (`app/components/spaces/SpaceGlyph.tsx`); page icons are the web's.

## 5. Changing it

1. Add or move a page in `SPACE_DESTINATIONS` (rail) or `SPACE_EXTRA_PREFIXES` (Space only), give a rail page an icon in `Sidebar.tsx`'s `DESTINATION_ICONS`, and extend the catalog test.
2. Keep one switcher, one rail and one persistence path. Do not add per-page navigation that duplicates them.
3. Verify at desktop and mobile widths, in light and dark mode and with a custom accent.

## 6. Sylf World: the /world page, and the Locker and Shop

Sylf World has two switches in [`lib/sylf-world.ts`](../../../lib/sylf-world.ts).

| Switch | Today | Controls |
| --- | --- | --- |
| `WORLD_GAME_ENABLED` | `true` | The **World** entry (`explore`, `/world`), first in the Space |
| `WORLD_ENABLED` | `false` | The Locker and the Shop (`/locker`, `/shop`, `/inventory`) and the links into them. Nothing is deleted |

**`/world`** is full screen like Focus, with its own way back to Home: no switcher, rail or mobile bars, a static viewport with no shell padding, and no top-right bar, System Hub modal, audio island (audio keeps playing) or floating Sylvie. Level-up overlays and session toasts still show. `isWorldGamePath` is the one rule for this. It needs a signed-in account (`proxy.ts`).

- **Choosing Sylf World** opens `/world`; a remembered Locker or Shop falls back to it while they are off.
- **Small screens.** It needs a computer. Under 768 px the mobile popover and drawer tag Sylf World **On a computer**, and selecting it shows a short note where its pages would be, never a link into `/world`. Opening `/world` directly shows the page's own device gate. The mobile (Capacitor) client shows a notice for `/world` and imports none of the 3D code.
- **Super Simple** does not list World among its destinations.
- With both switches off, the Space is tagged **Soon**, its rail is empty and choosing it opens `/locker`.

While `WORLD_ENABLED` is off:

- **World pages.** `/locker`, `/shop` and `/inventory` (and anything under them) show one in-development screen ([`app/components/world/WorldInDevelopment.tsx`](../../../app/components/world/WorldInDevelopment.tsx)) through `WorldGate` in each route's `layout.tsx`, and through `MobileRouteOutlet` on the mobile client. The pages never render. Redirects into the Locker (`/settings/profile`, `/companion-prototype`, `/dev/pixel-display`) land on the same screen. Photo, banner and bio stay editable outside World: the profile popup (`PublicProfileModal`, opened from your avatar, for example in Social) carries the profile editor, and Social's settings edit the bio.

**One profile.** Sylf has one profile view: the socials profile popup (`PublicProfileModal`, through `useProfileModal().openProfile`). The sidebar, Social, the Locker and the Dashboard all open it: the Dashboard's identity card ([ProfileIdentityCard](../../../app/dashboard/components/ProfileIdentityCard.tsx)) is drawn with the same Profile Studio engines as Social's card, and its View profile, pencil and Study Circle names open the popup. The old full-page profile is gone; `/profile/<username>` stays only so old links work, opening the popup over the Dashboard ([OpenProfile](../../../app/profile/[username]/OpenProfile.tsx)). The World APIs still answer.
- **Links elsewhere.** Links into the Locker are hidden (`hidesWorldLink`): the acoustics island's "Locker ↗", the dashboard design lab's "Customize", and the Collection's links to the Locker. The Collection also leaves out its Items and Pixel companion sections and their counts, and the Archive leaves out its Shop, Locker items, Companion Customizer and Profile Studio entries.

Tests: [`__tests__/lib/sylf-world.test.ts`](../../../__tests__/lib/sylf-world.test.ts), [`__tests__/app/world-routes.test.tsx`](../../../__tests__/app/world-routes.test.tsx), [`__tests__/profile/one-profile.test.tsx`](../../../__tests__/profile/one-profile.test.tsx), and the "switched off" cases in the navigation, sidebar, Collection and mobile Shop suites. The suites mock the switch on to keep covering World as it returns.

## Verification (4 December 2026)

Vitest (navigation catalog, rail, switcher, foot, drawer, companion, notification polling), `tsc`, ESLint on the changed files, `npm run build`, `npm run mobile:build` and `npm run mobile:verify` pass. The UI was checked in the browser at 1280 × 800 and at a phone width, in dark and light mode with a custom accent, with a sample user and every `/api` request stubbed in the browser (no sign-in against the hosted database). A signed-in walk through real pages, and real phones, were not checked.
