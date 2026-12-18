# Canvas (web Workspace)

**Current contract** for the web Canvas at `/canvas`, the first destination of the Workspace Space. It is a web port of Sylf Native's Workspace ([Native Workspace contract](../native/workspace/README.md), [ADR 0006](../decisions/0006-workspace-canvas-and-windows.md)). Source wins if this file disagrees with it.

**Keep the two in step.** The engine in `lib/workspace/` is ported from `native/packages/spaces/src/workspace/`, and `lib/workspace/tools.ts` says so at its head. A behaviour change lands in both. Native is the source of truth for product decisions.

## 1. What it is

A large, finite dot-grid canvas where tools (Notes, PDFs, Whiteboard, Sylvie, Timer, Calculator, Resources) sit as windows, with a Command Center to open them, switch layouts and reach canvas controls. Audio is not on the shelf; it plays from the timer dock. Sylvie can move onto the canvas as cards on the grid ([section 8](#8-sylvie-on-the-canvas)).

Below 600 pt there is no canvas: one tool fills the screen and the Command Center switches between tools (`COMPACT_BELOW` in `app/canvas/components/CanvasScreen.tsx`).

## 2. Architecture map

| Layer | Location | Owns |
| --- | --- | --- |
| Engine (pure) | [`lib/workspace/canvas.ts`](../../lib/workspace/canvas.ts) | World, camera, zoom limits, clamping, framing, the grid's dot spacing |
| Engine (pure) | [`lib/workspace/windows.ts`](../../lib/workspace/windows.ts) | `WorkspaceState`, every change to it, placement, presets, split tree (`fill`), dock place |
| Engine (pure) | [`lib/workspace/lifecycle.ts`](../../lib/workspace/lifecycle.ts) | Which tools are seen, warm, background or suspended (budget 8 seen, 3 warm) |
| Engine (pure) | [`lib/workspace/sylvie-canvas.ts`](../../lib/workspace/sylvie-canvas.ts) | Sylvie's presence on the canvas: cards, branches, places |
| Tool contract | [`lib/workspace/tools.ts`](../../lib/workspace/tools.ts) | `TOOL_IDS`, `TOOLS` specs, `LAUNCHER_TOOLS` |
| Model and store | [`lib/workspace/model.ts`](../../lib/workspace/model.ts), [`store.ts`](../../lib/workspace/store.ts), [`react.tsx`](../../app/canvas/components/engine.tsx) | The one writer (`createWorkspaceModel`), the localStorage snapshot store, client-only engine provider |
| Route | [`app/canvas/page.tsx`](../../app/canvas/page.tsx), [`loading.tsx`](../../app/canvas/loading.tsx), [`error.tsx`](../../app/canvas/error.tsx) | Metadata, Suspense boundary, loading and error UI |
| Screen | [`components/CanvasScreen.tsx`](../../app/canvas/components/CanvasScreen.tsx) | Composes the parts; decides per window what it may do now (seen, stacked, fill, preset, compact) |
| Shell contracts | [`components/shell-contracts.ts`](../../app/canvas/components/shell-contracts.ts) | Props between the parts (`LiveCamera`, `WindowViewProps`, `DockShelfProps`, `ToolDrag`). Changing one means telling every owner |
| Canvas | [`components/canvas/`](../../app/canvas/components/canvas/) | `WorkspaceCanvas.tsx` gestures, `useCamera.ts` (live camera and resting commit), `DotGrid.tsx`, `canvas-input.ts` |
| Windows | [`components/window/`](../../app/canvas/components/window/) | `WorkspaceWindow.tsx` frame and gestures, `ToolHost.tsx` lazy tool registry, `resize.ts` |
| Command Center | [`components/dock/`](../../app/canvas/components/dock/) | `CommandCenter.tsx`, `DockShelf.tsx`, `LayoutMenu.tsx`, `WindowsSheet.tsx`, `dock-hover.ts` |
| Fill (tiles) | [`components/fill/`](../../app/canvas/components/fill/) | Full-screen split tiles, seams, drop zones |
| Sylvie | [`components/sylvie/`](../../app/canvas/components/sylvie/) | Session provider, cards, branches, status pill, ask bar, "Sylvie can see" strip, consent |
| Keys | [`components/useWorkspaceKeys.ts`](../../app/canvas/components/useWorkspaceKeys.ts) | Desktop shortcuts (section 6) |
| Tools | [`components/tools/`](../../app/canvas/components/tools/) | One default export per tool, plus `contract.ts` (`ToolProps`, `isSeen`) and `notes/` |
| UI | [`components/ui/`](../../app/canvas/components/ui/) | Primitives, icons, `TOOL_ICONS` |

Tests live in [`__tests__/canvas/`](../../__tests__/canvas/) (screen, window, dock, tools, camera, Sylvie UI) and [`__tests__/workspace/`](../../__tests__/workspace/) (engine, store, Sylvie model).

## 3. Adding a tool

1. Name its backend owner first, as the `owner` field. A tool with no owner does not belong here.
2. Add the id to `TOOL_IDS` and a spec to `TOOLS` in `lib/workspace/tools.ts`. Sizes sit on the 28 pt grid. Set `multiple: false` only where one authority forbids a second copy. Set `ownsPinch` if the tool zooms its own content.
3. Write `app/canvas/components/tools/<Name>Tool.tsx` with a default export taking `ToolProps` (`window`, `lifecycle`, `patch`) from `tools/contract.ts`. Keep `window.state` small: ids and scroll positions, never the document. Stop timers and animations unless `isSeen(lifecycle)`.
4. Add the lazy import to `REGISTRY` in `components/window/ToolHost.tsx`. Each tool is its own chunk.
5. Add the icon to `TOOL_ICONS` in `components/ui/tool-icons.ts`, and its glyph to `glyphs.ts`.
6. Add the tool to `LAUNCHER_TOOLS` only if it should be openable from the shelf. It is derived from `TOOL_IDS` otherwise.
7. Make the same change in native's `tools.ts`, and add a test under `__tests__/canvas/`.

Tools do not own a store, a toolbar or a theme. Documents are stored by their own owner (the Notes library, the study session, the server).

## 4. Persistence

- One localStorage record per signed-in user, `sylf.web.workspace.v1:<userId>` (`workspaceStorageKey(userId)`; `WORKSPACE_STORAGE_KEY` is the prefix). It holds two snapshots: `workspace` (windows, positions, camera, layout, dock place, saved layouts) and `sylvieCanvas` (card places and her canvas state). The engine in `react.tsx` is created only once the user id is known (the skeleton shows until then) and is flushed and rebuilt if the user changes.
- Sylvie's window-sharing consent is per user too (`sylf.web.sylvie.workspace-consent.v1:<userId>`); `react.tsx` sets the owner through `setConsentOwner`.
- Logout cleanup: `clearClientCache` removes every `sylf.web.workspace.*` and `sylf.web.sylvie.*` key, and a clear hook drops the in-memory engine without flushing (the store is disposed, so nothing writes the layout back) and forgets the consent owner and answer.
- "Reset canvas layout" on the error screen calls `resetWorkspaceEngine()`, which disposes the engine and removes the user's record so the bad state is not written back on page hide.
- Writes are debounced: `setSpaceSnapshot` schedules a flush after 240 ms (`SNAPSHOT_DELAY_MS`), so a drag settles into one write, with a 2 s max wait (`SNAPSHOT_MAX_WAIT_MS`) so a continuous stream of changes still persists.
- `bindFlushOnHide` (in `react.tsx`) flushes both models on `visibilitychange` to hidden and on `pagehide`. Canvas also flushes on unmount.
- A corrupt record loads as empty; a storage error never stops the page. A window the engine cannot read is dropped and the rest survive.
- The camera in motion is not persisted. The resting camera is committed when a gesture ends.
- Only ids, pointers and small state are stored. Documents live in their own owners' stores.

## 5. Performance design

Mostly inherited from [Native's performance rules](../native/workspace/README.md#7-performance-rules), restated for the web:

1. **The camera is a live object, not React state.** `LiveCamera` (`createLiveCamera` in `useCamera.ts`) holds the camera during a gesture. Subscribers are called at most once per animation frame. Pan and zoom write `transform` on the world layer and the dot plate directly; nothing re-renders while the camera moves.
2. **The camera commits at rest.** `commit()` writes to the model (and so to storage) only when a gesture comes to rest. Momentum and animated moves run on `requestAnimationFrame` and honour reduced motion.
3. **The dot grid is one plate.** `DotGrid.tsx` sizes one oversized plate and translates it. Only a change of dot spacing (zoom) resets `backgroundSize`. Dots keep one size at every zoom, and spacing doubles below 8 pt (`gridDots` in `canvas.ts`).
4. **Visibility is checked in steps.** `CanvasScreen` recomputes which windows are in view only when the camera crosses a quantised key (`cameraKey`), and it sets React state only when the seen set changes.
5. **Budget.** `planLifecycles` gives at most 8 seen tools and 3 warm ones (`DEFAULT_BUDGET`). A hidden tool is kept mounted but hidden (`inert`, `aria-hidden`, opacity 0), so its state survives. Tools beyond the budget unmount and resume from their snapshot.
6. **A hidden tab suspends everything.** `useDocumentVisible` empties the lifecycle plan while the document is hidden.
7. **Lazy tools.** Each tool is `React.lazy` in `ToolHost.tsx`. Audio lazily embeds the Focus mixer, and playback lives in the global audio providers. Restored windows mount in recency order, `FILL_STEP_MS` (48 ms) apart, so a busy canvas shows its frames at once and fills in.
8. **Off-screen windows cost a resting view.** `ToolResting` renders an icon and a name until a tool is mounted. In overview (zoom below `OVERVIEW_ZOOM`, 0.45) each window is one large press target.
9. **Pinch belongs to the content, not the canvas.** `pinchRegions(state)` lists rects of tools with `ownsPinch`, so a pinch there is theirs and the canvas stays still.

## 6. Loading, errors and fallbacks

| Stage | What the user sees | Where |
| --- | --- | --- |
| Route suspends | `CanvasSkeleton` | `page.tsx` Suspense fallback, and `loading.tsx` |
| Engine not ready | The same skeleton. The engine is created on the client only, so server and first render match | `CanvasScreen.tsx` (`Inner`), `react.tsx` (`useWorkspaceReady`) |
| Engine ready | Canvas mounts; the skeleton fades out 240 ms later (`leaving` class) | `CanvasScreen.tsx` |
| Tool chunk loading | `ToolLoading` (role `status`, four bars) inside the window | `ToolHost.tsx` Suspense |
| Tool crashes | "This tool hit a problem" with Retry, only in that window. Retry remounts it through the boundary's `attempt` key | `ToolBoundary` in `ToolHost.tsx` |
| Route crashes | `error.tsx`: "The canvas hit a problem", **Try again**, **Reset canvas layout** (asks to confirm, then removes `sylf.web.workspace.v1`, so Notes are not affected), and a link to Notes | `app/canvas/error.tsx` |
| Notes not open yet | A dock notice ("Your notes are not open yet…"); a PDF drop waits up to 8 s (`LIBRARY_WAIT_MS`) for the library | `CanvasScreen.tsx` `importPdf` |
| Resources not approved | Its pending, requested or revoked state, with a message | `tools/ResourcesTool.tsx` |

`error.tsx` is a client component that does not use the shell, so it renders even when the engine cannot. Its reset clears the saved arrangement; the next load starts with the default windows.

## 7. Keyboard shortcuts

From [`useWorkspaceKeys.ts`](../../app/canvas/components/useWorkspaceKeys.ts). Keys are matched by physical code (`event.code`), so Option on a Mac still works. Nothing fires while Command or Control is held, or while focus is in a text field (`isTyping`, or `data-canvas-keys="ignore"`).

| Keys | Action |
| --- | --- |
| Alt+1 to Alt+7 | Open the launcher tool at that position (Alt+8, 9 and 0 do nothing: there are seven launcher tools) |
| Alt+W | Close the focused window |
| Alt+M | Minimize the focused window |
| Alt+] and Alt+[ | Focus the next or previous window |
| Alt+F, Alt+S, Alt+A | Single window, Split screen, Assistant layout |
| Alt+D | Return to Canvas |
| Shift+1 | Fit the workspace |
| Shift+2 | Frame the focused window |
| Shift+0 | Reset view (middle, 100%) |
| `+` or `=`, `-` | Zoom in or out |
| Escape | Leave a preset layout for Canvas (only when not already free) |
| Space (hold) | Hand: any drag pans, even over windows. Released on key up and on window blur |
| Arrow keys | Pan 112 px, only when no control has focus (`onControl`) |

Note that the native contract lists Alt+F as Expand one window. The web code maps Alt+F to Single window, and expansion is in the window's title bar.

## 8. Sylvie on the canvas

- **Where.** Only in the free Canvas layout on a screen 600 pt or wider. Her window steps aside and she appears as cards on the grid, joined by branches, with a status pill (Follow, Stop, Window) and an ask bar beside the Command Center (`canvasSylvieWindow` in `lib/workspace/sylvie-canvas.ts`, `SylvieCanvasProvider.tsx`).
- **Turns.** Canvas turns send `surface: "canvas"` to the existing Sylvie chat route (`useSylvieChat.ts`, `lib/ai/sylvie/chat-client.ts`). The route runs the same runtime as the chat window. Steps, questions with choices and sources are read from the reply's trailers (`readSylvieTrailers`). Her answer stays under her question.
- **Consent.** The first time there are windows she could see, the "Sylvie can see" strip asks once: Yes, No or Choose. The answer is stored on this device under `sylf.web.sylvie.workspace-consent.v1` (`consent.ts`). No answer shares nothing.
- **What is shared** (only with "yes", and only with a turn on the canvas surface). Each open window the student has not hidden: notes (title and the start of the text), PDFs (title, page and that page's text where available), whiteboards (title only), the calculator (expression and result), the timer (the study session's state, read-only), and resources (titles). Sylvie herself and audio are never described. The client keeps within the server's bounds: 12 windows, 3,000 characters an excerpt, 15,000 in all (`WORKSPACE_SHARE_LIMITS`, `workspace-context.ts`). The server checks again.
- **Hiding and showing.** The strip lets the student hide a window or change the choice. Show Sylvie a whiteboard sends a picture instead of its title.
- **Cards.** Card places are kept with the `sylvieCanvas` snapshot. Keep as note and Add to my note are available on cards.
- **Stop and Follow.** Stop ends the turn. Moving the canvas by hand turns Follow off (`userMoved`).

## 9. Known limitations

- **Whiteboard is a paged ink notebook.** It is the Notes board document opened in `DocumentTool` with `mode="board"` (`WhiteboardTool.tsx`). It is not an infinite board, and it has no text boxes or images yet (native Phase 14 scope).
- **Timer window is a read-only mirror.** It shows the one study session and links to `/focus` ("Start a focus session") and `/timer` ("Choose subject"). It does not run a second timer, because a second writer would break the leader invariant in `lib/timer-leader.ts`.
- **Resources needs access.** Until the account's Resources access is approved, the window shows its pending, requested or revoked state and does not list documents.
- **Audio is not a launcher tool.** Saved Audio windows still open, but new sound is played from the timer dock.
- **Drops need Notes.** Dropping a PDF or a note waits for the Notes library. A signed-out user is told to sign in.
- **Notes, PDFs and Whiteboard need a Drive connection.** The canvas opens the same library as `/notes`. Where Notes shows *Connect Drive* (Drive not connected, or not at this site's Notes address, as on a local dev server), these windows show *Connect Drive* too, and a drop is refused with that message.
- **Calculator takes keys only when it is the active window.** The Focus calculator listens to the whole page, so the canvas passes `acceptKey` and drops keys held with Alt, Ctrl or Cmd, which are canvas shortcuts.
- **Compact screens have no canvas.** Below 600 pt, one tool fills the screen and the window positions are kept but not shown.
- **Sylvie canvas on narrow screens.** Her cards and ask bar move above the Command Center below 900 pt of usable width (`ASK_BESIDE_FROM`).
- **Tablet and Electron checks are native-only.** Native's tablet verification is outstanding, and the web has no equivalent of `npm run desktop:workspace-check`. Web coverage is the Vitest suites in `__tests__/canvas/` and `__tests__/workspace/`.

Other limits are in code comments under `app/canvas/` and `lib/workspace/`.
