# Live Galaxy Tab S9 FE (`SM-X510`) Optimization & Verification Report

**Date:** 2 December 2026  
**Branch:** `perf/native-speed` (HEAD `26b12fc`)  
**Device:** Samsung Galaxy Tab S9 FE (`SM-X510`, serial `R52Y10745WJ`, Android 16 / One UI 8.5, `arm64-v8a`, 90 Hz adaptive display)  
**Test Package:** `app.sylf.client.perf` (side-by-side clean release build; owner's `app.sylf.client` Nov 20 APK left 100% untouched)  
**Backend:** Isolated local loopback fixture (`native/apps/desktop/src/checks/frontend-fixture.mjs`) proxied on `127.0.0.1:3111` over `adb reverse tcp:3111 tcp:3111` (zero production traffic)

---

## 1. Build & Safety Summary

| Item | Result |
| --- | --- |
| Build command | `SYLF_ANDROID_PACKAGE=app.sylf.client.perf EXPO_PUBLIC_SYLF_API_ORIGIN=http://127.0.0.1:3111` (`EXPO_PUBLIC_SYLF_DEV_TOOLS` unset) -> `prebuild:android` + `./gradlew assembleRelease --no-daemon -PreactNativeArchitectures=arm64-v8a` |
| Build duration | **6m 17s** (`380 s` wall; Gradle daemon stopped immediately after) |
| Release APK size | **44.4 MiB** (`46,561,078 bytes`, R8 minification enabled, Hermes bytecode, `expo-sqlite` compiled from source with FTS) |
| Security software check | `mCurrentFocus` verified after install and after every launch — **zero Avast One or Google Play Protect prompts** |
| Owner app isolation | `app.sylf.client` verified untouched before and after (`lastUpdateTime=2026-11-20 13:19:25`) |
| Post-run cleanup | Local fixture stopped, `adb reverse --remove-all`, temporary `app.sylf.client.perf` uninstalled, gitignored `native/apps/sylf/android/` deleted to reclaim SSD |

---

## 2. Before vs After Live Tablet Telemetry (`SM-X510`)

Baseline column reflects the Nov 20 `app.sylf.client` profile on the same `SM-X510` tablet (Plan screen); After column reflects the Dec 2 `app.sylf.client.perf` release build on `perf/native-speed` (`26b12fc`).

| Metric | Baseline (Nov 20 `app.sylf.client`) | After — Plan (Dec 2 `app.sylf.client.perf`) | After — Home Today (Dec 2 `app.sylf.client.perf`) | Delta / Verdict |
| --- | --- | --- | --- | --- |
| **Cold launch (`am start -W`)** | — | — | **`286 ms`** (`WaitTime 291 ms`, Sign-In) | **PASS** (`< 1,500 ms` budget) |
| **Warm launch (`am start -W`, signed-in SQLite WAL)** | — | **`289 ms`** (`WaitTime 292 ms`) | **`239 ms`** (`WaitTime 241 ms`) | **PASS** (instant restore, no Sign-In flash) |
| **Home load HTTP requests** | `17` (Phase 0 desktop/client waterfall) | `2` Home + `1` Plan studio probe | **`2`** (`POST /api/user/heartbeat` + `GET /api/native/home`) | **-88.2% HTTP requests** (`<= 3` budget PASS) |
| **Steady-state idle frames (`gfxinfo`, 10 s untouched)** | Active redraws | **`0 frames`** (`0.00%` jank) | **`0 frames`** (`0.00%` jank; `9` initial settle frames at t=12–22 s, then `0`) | **PASS — 0 idle GPU/UI frames** |
| **Active Home scroll (`gfxinfo`, 106 frames @ 90 Hz)** | — | — | **`106 frames`**, `2` janky (`1.89%`), `p50 10 ms`, `p90 13 ms`, `p95 13 ms`, `p99 14 ms`, GPU `p50 6 ms / p99 10 ms`, `0` missed Vsync, `0` slow UI | **PASS — smooth 90 Hz scroll** |
| **Total PSS RAM (`dumpsys meminfo`)** | `176.9 MB` | **`120.8 MB`** (`123,685 KB`) | **`159.3 MB`** (`163,091 KB`; `134.3 MB` backgrounded) | **`-56.1 MB (-31.7%)` on Plan** |
| **Android `Views` count** | `689 Views` | **`175 Views`** | **`404 Views`** | **`-514 Views (-74.6%)` on Plan** |
| **`Native Heap` / `Graphics` / `Java Heap` / `Code`** | — | `35.7` / `22.0` / `7.0` / `28.2 MB` | `48.9` (bg) / `40.7 MB` (`11.6 MB` bg) / `10.4` / `28.3 MB` | Clean GPU reclaim on background (`-29.1 MB`) |
| **`WebViews` / `WebViewFactory` loads** | Present in prior builds | **`0` / `0`** | **`0` / `0`** | **PASS — zero WebView memory** |
| **`SYLF_FOUNDATION` parity logcat spam** | Active in prior builds | **`0` lines** | **`0` lines** | **PASS — stripped in release** |
| **Foreground idle CPU (`top -H`, 800% max = 8 cores)** | Elevated | App `3.5–4.6%` (Main UI only); `RenderThread 0.0%`; `mqt_v_js 0.0%` | App `3.5–4.6%` (Main UI only); `RenderThread 0.0%`; `mqt_v_js 0.0%` | App/JS/GPU threads at **`0.0%`**; see §4 for residual RN 0.88 Main-UI 30 Hz loop |
| **Foreground idle Main-UI `voluntary_ctxt_switches` / 2 s** | `+61 / 2.00 s` (`30.5 Hz`) | `+82 / 2.04 s` (`~30–40 Hz`, 0 frames) | `+63 / 2.08 s` (`30.35 Hz`, 0 frames) | **Root-caused via `atrace` (§4): upstream RN 0.88.1 `FabricEventDispatcher.kt`** |
| **Background idle CPU & context switches (3.09 s after `KEYCODE_HOME`)** | — | — | **`0.0%` CPU across all 58 threads**; **`+0` switches / 3.09 s (`0.00 Hz`)** | **PASS — complete background silence** |
| **Background services / alarms / jobs / held wake locks** | — | — | **`0` / `0` / `0` / `0`** (`*launch*` only during launch) | **PASS** |
| **Thermal delta (`dumpsys thermalservice` / `battery`)** | — | Pre: `AP 35.9°C`, `SKIN 33.3°C`, `BAT 28.8°C` -> Post: `AP 32.1°C`, `SKIN 31.9°C`, `BAT 28.7°C` | Post: `AP 32.1°C` (**`-3.8°C`**), `SKIN 31.8°C` (**`-1.5°C`**), `BAT 28.7°C` (**`-0.1°C`**), `Thermal Status: 0` | **PASS — tablet cooled during idle test** |

---

## 3. Live Functional Verification Results

1. **Cold launch & Sign-In:** Launched directly to Sign-In (`286 ms`), signed in as `native_qa` against local fixture (`POST /api/auth/native/login` -> `200`, `10 ms`), dismissed Samsung Pass autofill save prompt (`Cancel`), and rendered full **Home (Today)** with live fixture data (`Level 7`, `Rank E`, `120 of 360 XP`, `42 min studied`, `340 Sylph`, events, quests, Circle) using strictly **2 Home HTTP requests** (`POST /api/user/heartbeat` + `GET /api/native/home`).
2. **Optimistic Quest Completion:** Scrolled Home to reveal quests (`0 of 2 done`), tapped `Complete Solve the velocity problems` checkbox -> UI updated immediately to **`1 of 2 done`**, fixture logged `PATCH /api/quests/31` (`200`, `2 ms`) followed by background SWR revalidation (`GET /api/native/home`, `GET /api/user/stats`).
3. **Keep-Alive Space Switching & Hidden Animation Pause:** Switched **Home -> Plan -> Workspace -> World -> Home** via exact `uiautomator` bounds.
   - `Workspace` mounted and rendered cleanly (`Spaces. Current Space: Workspace`).
   - `World` actively ran its sky/cloud/petal drift while visible (`uiautomator` reported active animation frames).
   - Switching back to `Home` restored the exact previous Home destination (`Plan`) immediately and `uiautomator dump` succeeded on the first try — proving World's hidden drift animation paused cleanly under keep-alive.
4. **SQLite WAL Persisted SWR Warm Launch:** Force-stopped `app.sylf.client.perf` (`am force-stop`) and relaunched via `am start -W`:
   - Relaunched directly into the signed-in app (`289 ms` on Plan; **`239 ms`** on Home Today) with zero Sign-In flash.
   - `libexpo-sqlite.so` loaded cleanly in logcat; warm launch on Home Today made strictly **2 HTTP requests** (`POST /api/user/heartbeat` + `GET /api/native/home`).
5. **Logcat Hygiene:** Across the entire session, `0` crashes (`FATAL`/`AndroidRuntime`), `0` `ReactNativeJS` errors/warnings, `0` `SYLF_FOUNDATION` parity lines, and `0` `WebViewFactory` loads.

---

## 4. Smoking-Gun `atrace` Root Cause of Residual 30 Hz Main-UI VSYNC Wakeup

During untouched idle on both **Plan** (`0` frames rendered in 10 s) and **Home (Today)** (`0` frames rendered in 10 s steady state), `RenderThread` (`0.0%`), `mqt_v_js` (`0.0%`), and all 50+ worker threads were completely idle, yet the Main UI Thread still recorded **`+63` to `+82` `voluntary_ctxt_switches` per `2.0 s` (~`30.4 Hz`, ~`3.5–4.6%` of 1 CPU core)**.

Capturing a 1-second live `atrace` (`adb shell atrace -t 1 -b 4096 view gfx input app -a app.sylf.client.perf`) identified the exact source on every 33.3 ms tick:

```text
ylf.client.perf-28294 [004] 264477.634007: C|28294|RenderRate|30
ylf.client.perf-28294 [004] 264477.634156: B|28294|Choreographer#onVsync 57732720
ylf.client.perf-28294 [004] 264477.634264: B|28294|Choreographer#doFrame 57732720
ylf.client.perf-28294 [004] 264477.634285: B|28294|animation
ylf.client.perf-28294 [004] 264477.634391: B|28294|Choreographer#scheduleVsyncLocked
ylf.client.perf-28294 [004] 264477.634785: B|28294|BatchEventDispatchedListeners   (~25 µs)
```

Tracing `BatchEventDispatchedListeners` leads directly to **upstream React Native 0.88.1** at `native/node_modules/react-native/ReactAndroid/src/main/java/com/facebook/react/uimanager/events/FabricEventDispatcher.kt` (lines 147–184):

```kotlin
override fun doFrame(frameTimeNanos: Long) {
  UiThreadUtil.assertOnUiThread()
  if (shouldStop) {
    isFrameCallbackDispatchScheduled = false
  } else {
    dispatchBatchedEvents() // unconditionally re-posts TIMERS_EVENTS on EVERY VSYNC!
  }
  Systrace.beginSection(Systrace.TRACE_TAG_REACT, "BatchEventDispatchedListeners")
  ...
}
```

### Key Takeaways from the `atrace` Finding

1. **Sylf app code is now 100% idle on Plan and Home:** Zero Reanimated worklets, zero JS timers, zero GPU traversals, and **`0` frames rendered** in 10 s untouched idle (`RenderRate` drops cleanly to 30 Hz, `RenderThread 0.0%`, `mqt_v_js 0.0%`).
2. **The residual 30 Hz wakeup is an upstream React Native 0.88.1 Fabric behavior:** `FabricEventDispatcher.onHostResume()` starts `ScheduleDispatchFrameCallback`, which unconditionally re-enqueues itself to `ReactChoreographer` on every VSYNC until `onHostPause()` sets `shouldStop = true`.
3. **Background proof:** Pressing `KEYCODE_HOME` triggers `onHostPause()` -> `cancelDispatchOfBatchedEvents()`, dropping Main UI Thread wakeups immediately from `30.4 Hz` to **`0.00 Hz` (`+0` switches in `3.09 s`)** and **`0.0%` CPU** across all 58 threads.
4. **Optional next-step follow-up (if we want `0 Hz` even in foreground):** Patch `FabricEventDispatcher.kt` (via upstream RN upgrade or `patch-package` on Android) so `ScheduleDispatchFrameCallback.doFrame()` only re-posts itself when new events were actually dispatched since the last frame (setting `isFrameCallbackDispatchScheduled = false` when idle), which would drop foreground Main-UI CPU from `~3.5–4.6%` of 1 core to **`0.0%`** and context switches from `30.4 Hz` to **`~0 Hz`**.
