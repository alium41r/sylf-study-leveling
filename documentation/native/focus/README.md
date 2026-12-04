# Focus on Sylf Native

How a student sets up and enters a study session. The session itself is the one study session of [ADR 0008](../decisions/0008-study-session-and-timer-dock.md), and the modes and environment are decided in [ADR 0015](../decisions/0015-session-modes-focus-environment-and-parties.md). Source wins over this page.

## The pieces

| Piece | Where | Does |
| --- | --- | --- |
| Mode rules | `lib/timer-modes.ts`, `@sylf/shared` as `modes` | Seven modes, their settings, and `modeStart`, `modeNext`, `modePattern`, `onDemandBreak`. Pure. Web imports the same file |
| Session | `packages/spaces/src/session/model.ts` | `mode`, `modeSettings`, `phase`. Phases advance in `settle`, at each deadline, however long the app was away. Breaks add to `breakMs` |
| Threshold | `spaces/home/destinations/FocusDestination.tsx` | What (subject, today's quests), Rhythm (`ModeChooser`), Where (backgrounds), and **Enter**. Subjects and quests show six each with a Show all. Recent sessions and On this device sit in a column beside them when the window has room (two columns from the medium size class, three from 1000 points of content), and right after them otherwise |
| Environment | `shell/focus/FocusEnvironment.tsx`, `environment.ts` | Full window above the Spaces. No dock, no Spaces icon. Leave is not End |
| Entry | `shell/focus/enter.tsx` | `useEnterFocus` starts the session if idle, asks once about alerts for a timed rhythm, then opens the environment. Used by Today's Begin, the dock panel, Workspace's Timer and the Threshold |
| Backgrounds | `shell/focus/useFocusBackground.ts` | The account's own preference, so web shows the same one. Decoded on entry, released on exit |
| Audio | `shell/audio/engine.ts` | One engine. The Audio tool and the environment are views of it |
| Tools dock | `shell/focus/tools/FocusToolsDock.tsx` | A draggable dock (its grip, arrow keys or double-click home), horizontal or upright, its position kept as fractions of the room in `preferences.toolbar`. Six tools, dim, and **More**, which opens the Tool Island: every tool, Screen (dim, dimness, warmth, low power), Windows (several at once, upright dock, Tidy, Close all, Reset dock), Session and keys. Alt+1 to Alt+6 toggle tools, Alt+D dims, Escape closes the front window |
| Tool windows | `shell/focus/tools/windows.ts`, `FocusToolWindow.tsx`, `FocusToolsLayer.tsx` | A pure window manager: up to two windows side by side, three from 1440 points, one with multi-window off. New windows open bottom-right, then leftward beside the others. Drag by the title bar, resize from the corner, minimize to the dock, maximize into the room. Under 900 points the front tool shows in a sheet instead |
| Sound tool | `shell/focus/tools/FocusAudioMixerTool.tsx` | Now playing with master volume, then Ambience (scenes, your mix of up to five layers with their own levels, sounds by category) or Music (the library and a file from the device) |
| Comfort | `shell/focus/ScreenDimmer.tsx`, `preferences.comfort` | A dimmer over the whole space, every backdrop and both modes, with an optional warm cast. **Low power** (on by default) stops everything that animates without end: scene drift and the level meters |
| Alerts | `shell/focus/alerts.ts` | One local notification at a timed phase's end when the app is away, cancelled on return. No push service |

## Rules that hold

- One clock. Nothing here counts time: surfaces read the session.
- The environment keeps the screen awake only while open, and releases on every exit.
- **The Space beneath rests.** Once the environment has painted, `SpacesShell` puts the Space stage in a hidden React `<Activity>`: its state stays, but it is off the screen and its effects stop, so its reads, polls, readouts and animations cost nothing until the person leaves (R17, a hidden screen reads nothing). Nothing the environment needs lives in the stage: the session, audio and preferences are shell services.
- In low power, between the clock's ticks the page writes no styles. `npm run desktop:focus-tools-check` measures it.
- **Take a break** appears for Free Flow and Flowtime only, in `SessionActions`, so every surface shows it. Scheduled modes break by themselves.
- Mode settings stay on the device, as web's `study_mode_config` does. There is no server sync.
- The Native session never shows HP ([ADR 0017](../decisions/0017-hp-stays-off-native.md)).

## Not built

- Foreground chime: no asset yet, so a phase change is silent when the app is in front.
- Another device's session is noted, not adopted.
- Uploading a background stays on the web.
