# Focus tools overhaul and low-power Focus Space (Sylf Native), 4 December 2026

This report records one run. The current contract is the [Focus guide](../../focus/README.md); source wins over both.

## What changed

- **Tools dock.** It can be dragged by its grip, moved with the arrow keys, or double-clicked to go home. It can stand upright, and its position is saved as fractions of the room. **More** opens the Tool Island, modeled on the web Focus page's "more" view. The island lists every tool and has four sections: Screen, Windows, Session and Keys. Alt+1 to Alt+6 open the tools and Alt+D dims.
- **Tool windows.** A pure window manager (`tools/windows.ts`, 11 unit tests) keeps up to two windows side by side, or three from 1440 points. Windows open bottom-right and then leftward. They can be dragged by the title bar, resized from the corner, minimized to the dock, maximized and tidied. A press on a window behind brings it forward. Under 900 points the front tool shows in a sheet instead.
- **Sound tool.** Rebuilt around a Now playing panel with master volume and two tabs:
  - **Ambience:** scenes, your mix of up to five layers with their own levels, and sounds by category.
  - **Music:** the library, plus playing a file from the device.
- **Dimming.** A single overlay covers the whole space, so it works over every backdrop in light mode and in dark, with an optional warm cast.
- **Timer page.** Subjects and quests show six items each, with a Show all link. Recent sessions moves to a column beside them when the window has room, so it is no longer pushed below a long list.
- **Voxel.** The old Stepped motion quantized every animation to 12 frames a second. It is now Snap: critically damped springs with no overshoot.
- **Energy.**
  - While the Focus Space covers the screen, the Space beneath it rests in a hidden React `<Activity>`. It keeps its state, but it is not drawn and its reads, polls and readouts stop.
  - **Low power**, on by default, stops scene drift and the level meters.
  - The idle timer resets at most once a second from pointer moves.
- **Agents.** The new `npm run desktop:inspect` command opens the packaged app signed in to the loopback fixture at a given app link. It is documented in [`native/README.md`](../../../../native/README.md#opening-the-app-in-electron-for-agents) and referenced from `AGENTS.md`.

## Verification

| What | Result |
| --- | --- |
| `npm run verify` (native: typecheck, lint, 1037 tests, boundaries, single copy, web build) | Pass |
| `npm run desktop:self-test` | Pass |
| `npm run desktop:focus-tools-check`, 26 checks at 1440×900 and 600–880 wide, Signature dark and light, Voxel | Pass, [result](evidence/focus-tools-check.json) |
| Low power: style writes over 2.5 s on an animated scene | 0 (150 with low power off) |
| Voxel frame time while pressing in the sound window | p50 16.7 ms, p95 17.6 ms |

Screenshots are in [`evidence/`](evidence/).

## Limits of this run

- The loopback fixture serves only two audio files. The scene layers in the sound screenshots therefore show **Failed**; the app is behaving correctly there.
- Android and iOS were not run. `<Activity>` hiding and low power are cross-platform code, but tablet energy use was not measured.
- Custom accent colors were not captured in this run.
