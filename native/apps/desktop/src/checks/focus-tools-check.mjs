// @ts-check
// Verification of the Focus Space's tools in the real Electron window (run with --sylf-focus-tools-check), signed in to the loopback
// fixture. Covers the Timer page's layout at three widths, the draggable dock, tool windows (several at once, Alt+digit, drag, minimize,
// maximize), the Tool Island, the sound window, screen dimming over a scene and over the plain ground in light and dark, the narrow-window
// sheet and the Voxel theme. Prints one SYLF_FOCUS_TOOLS_CHECK line and exits non-zero on any failure. Screenshots go to
// SYLF_FOCUS_TOOLS_CHECK_OUT for a person to look at.
import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { APP_ORIGIN } from "../security.mjs";

const sleep = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** @param {Electron.BrowserWindow} window */
export async function runFocusToolsCheck(window) {
  try { await runChecks(window); } catch (error) {
    console.log("SYLF_FOCUS_TOOLS_CHECK " + JSON.stringify({ passed: false, error: String(/** @type {any} */ (error)?.stack ?? error).slice(0, 800) }));
    app.exit(1);
  }
}

/** @param {Electron.BrowserWindow} window */
async function runChecks(window) {
  const contents = window.webContents;
  const out = process.env.SYLF_FOCUS_TOOLS_CHECK_OUT ?? path.join(app.getPath("temp"), "sylf-focus-tools-check");
  fs.mkdirSync(out, { recursive: true });
  /** @type {string[]} */
  const consoleErrors = [];
  contents.on("console-message", (/** @type {any} */ event) => {
    if (event?.level === "error" || event?.level === 3) consoleErrors.push(String(event?.message).slice(0, 300));
  });

  const js = (/** @type {string} */ code) => contents.executeJavaScript(code);
  const shot = async (/** @type {string} */ name) => {
    await sleep(350);
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const image = await contents.capturePage();
        if (!image.isEmpty()) return fs.writeFileSync(path.join(out, `${name}.png`), image.toPNG());
      } catch { /* retry */ }
      contents.invalidate();
      await sleep(400);
    }
    throw new Error(`capturePage failed for ${name}`);
  };
  const open = async (/** @type {string} */ query) => {
    await contents.loadURL(`${APP_ORIGIN}/?${query}`).catch(async (/** @type {any} */ error) => {
      if (error?.errno !== -3) throw error;
      await sleep(500);
      await contents.loadURL(`${APP_ORIGIN}/?${query}`);
    });
    await sleep(1500);
    await js("document.fonts.ready.then(() => true)");
  };
  const key = async (/** @type {string} */ keyCode, /** @type {any[]} */ modifiers = []) => {
    contents.sendInputEvent({ type: "keyDown", keyCode, modifiers });
    contents.sendInputEvent({ type: "keyUp", keyCode, modifiers });
    await sleep(200);
  };
  const click = async (/** @type {{ x: number, y: number }} */ point) => {
    contents.sendInputEvent({ type: "mouseMove", x: point.x, y: point.y });
    contents.sendInputEvent({ type: "mouseDown", x: point.x, y: point.y, button: "left", clickCount: 1 });
    contents.sendInputEvent({ type: "mouseUp", x: point.x, y: point.y, button: "left", clickCount: 1 });
    await sleep(160);
  };
  const drag = async (/** @type {{ x: number, y: number }} */ from, /** @type {{ x: number, y: number }} */ to, steps = 16) => {
    contents.sendInputEvent({ type: "mouseMove", x: from.x, y: from.y });
    contents.sendInputEvent({ type: "mouseDown", x: from.x, y: from.y, button: "left", clickCount: 1 });
    await sleep(40);
    for (let step = 1; step <= steps; step++) {
      contents.sendInputEvent({ type: "mouseMove", x: Math.round(from.x + ((to.x - from.x) * step) / steps), y: Math.round(from.y + ((to.y - from.y) * step) / steps), modifiers: ["leftbuttondown"] });
      await sleep(16);
    }
    await sleep(120);
    contents.sendInputEvent({ type: "mouseUp", x: to.x, y: to.y, button: "left", clickCount: 1 });
    await sleep(500);
  };
  const tid = (/** @type {string} */ id) => `[data-testid=${id}]`;
  const has = (/** @type {string} */ selector) => js(`!!document.querySelector(${JSON.stringify(selector)})`);
  const until = async (/** @type {string} */ selector, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await has(selector)) return true; await sleep(60); } return false; };
  /** @returns {Promise<{ x: number, y: number, right: number, bottom: number, width: number, height: number } | null>} */
  const rectOf = (/** @type {string} */ selector) => js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; })()`);
  const centerOf = async (/** @type {string} */ selector) => { const r = await rectOf(selector); return r ? { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } : null; };
  const clickOn = async (/** @type {string} */ selector) => {
    let point = await centerOf(selector);
    for (let wait = 0; wait < 50 && !point; wait++) { await sleep(100); point = await centerOf(selector); }
    if (!point) throw new Error(`nothing at ${selector}`);
    await click(point);
  };
  const overlaps = (/** @type {any} */ a, /** @type {any} */ b) => !!a && !!b && a.x < b.right - 0.5 && b.x < a.right - 0.5 && a.y < b.bottom - 0.5 && b.y < a.bottom - 0.5;
  /** Sets fields of the signed-in account's Focus preferences on disk; the next load reads them. */
  const patchPrefs = (/** @type {Record<string, unknown>} */ patch) => js(`(() => { const k = Object.keys(localStorage).find((key) => key.startsWith('sylf.native.focus-preferences.v1')) ?? 'sylf.native.focus-preferences.v1'; const p = JSON.parse(localStorage.getItem(k) ?? '{"version":1}'); const patch = ${JSON.stringify(patch)}; for (const [section, value] of Object.entries(patch)) p[section] = { ...(p[section] ?? {}), ...value }; localStorage.setItem(k, JSON.stringify(p)); return k; })()`);
  const enterFocus = async () => {
    await until(tid("focus-enter"), 8000);
    await clickOn(tid("focus-enter"));
    if (!(await until(tid("focus-environment"), 6000))) throw new Error("Focus Space did not open");
    await until(tid("focus-tools-dock"));
    await sleep(700);
  };

  /** @type {Record<string, boolean>} */
  const checks = {};
  /** @type {Record<string, unknown>} */
  const results = {};

  window.setMinimumSize(320, 400);

  // 1. The Timer page: Recent sessions sits beside the pickers when there is room, and right after them when there is not.
  window.setContentSize(1440, 900);
  await sleep(300);
  await open("space=home&home=focus&session=clear&theme=signature&mode=dark");
  await until(tid("focus-history"), 8000);
  await shot("01-timer-wide");
  const pickerWide = await rectOf(tid("focus-picker"));
  const historyWide = await rectOf(tid("focus-history"));
  checks.historyBesidePickersWide = !!pickerWide && !!historyWide && historyWide.x >= pickerWide.right - 1 && Math.abs(historyWide.y - pickerWide.y) < 2;
  window.setContentSize(880, 860);
  await sleep(700);
  await shot("02-timer-two-columns");
  const pickerMid = await rectOf(tid("focus-picker"));
  const historyMid = await rectOf(tid("focus-history"));
  checks.historyBesidePickersMid = !!pickerMid && !!historyMid && historyMid.x >= pickerMid.right - 1;
  window.setContentSize(600, 860);
  await sleep(700);
  await shot("03-timer-narrow");
  const pickerNarrow = await rectOf(tid("focus-picker"));
  const historyNarrow = await rectOf(tid("focus-history"));
  checks.historyBelowPickersNarrow = !!pickerNarrow && !!historyNarrow && historyNarrow.y >= pickerNarrow.bottom - 1;

  // 2. The Focus Space and its dock.
  window.setContentSize(1440, 900);
  await sleep(500);
  await enterFocus();
  await shot("04-focus-dock");
  checks.dockShows = await has(tid("focus-tools-dock"));

  // 3. The sound window, then a scene from it.
  await clickOn(tid("environment-sound"));
  checks.soundWindowOpens = await until(tid("focus-window-audio"));
  await until(tid("focus-audio-mixer"));
  await shot("05-sound-window");
  await clickOn(tid("audio-scene-rainy-library"));
  await sleep(900);
  checks.sceneBuildsMix = await until(tid("audio-mix"));
  await shot("06-sound-mix");

  // 4. Several windows at once: one from the keyboard, one from the dock, side by side.
  await key("2", ["alt"]);
  checks.altDigitOpens = await until(tid("focus-window-checklist"), 2000);
  await clickOn(tid("environment-scratchpad"));
  await until(tid("focus-window-scratchpad"));
  await sleep(600);
  const audio = await rectOf(tid("focus-window-audio"));
  const checklist = await rectOf(tid("focus-window-checklist"));
  const scratchpad = await rectOf(tid("focus-window-scratchpad"));
  checks.threeWindowsOpen = !!audio && !!checklist && !!scratchpad;
  checks.windowsSideBySide = !overlaps(audio, checklist) && !overlaps(audio, scratchpad) && !overlaps(checklist, scratchpad);
  await shot("07-three-windows");

  // 5. Carry a window by its title bar.
  const barStart = await centerOf(tid("focus-window-checklist-bar"));
  if (!barStart) throw new Error("no title bar");
  const beforeDrag = await rectOf(tid("focus-window-checklist"));
  await drag({ x: barStart.x - 60, y: barStart.y }, { x: barStart.x - 260, y: barStart.y - 160 });
  const afterDrag = await rectOf(tid("focus-window-checklist"));
  results.windowMoved = beforeDrag && afterDrag ? { dx: Math.round(afterDrag.x - beforeDrag.x), dy: Math.round(afterDrag.y - beforeDrag.y) } : null;
  checks.windowDrags = !!beforeDrag && !!afterDrag && afterDrag.x < beforeDrag.x - 100 && afterDrag.y < beforeDrag.y - 60;
  await shot("08-window-dragged");

  // 6. A press on a window behind brings it forward. Then minimize into the dock, bring back from it; fill the room
  // and restore.
  const padBar = await rectOf(tid("focus-window-scratchpad-bar"));
  if (!padBar) throw new Error("no scratchpad title bar");
  await click({ x: Math.round(padBar.x + 60), y: Math.round(padBar.y + padBar.height / 2) });
  await sleep(300);
  const padZ = await js(`Number(getComputedStyle(document.querySelector('[data-testid=focus-window-scratchpad]')).zIndex)`);
  const listZ = await js(`Number(getComputedStyle(document.querySelector('[data-testid=focus-window-checklist]')).zIndex)`);
  checks.pressBringsForward = padZ > listZ;
  await clickOn(tid("focus-window-scratchpad-minimize"));
  await sleep(400);
  checks.minimizes = !(await has(tid("focus-window-scratchpad")));
  await shot("09-minimized");
  await clickOn(tid("environment-scratchpad"));
  checks.restoresFromDock = await until(tid("focus-window-scratchpad"), 2000);
  await clickOn(tid("focus-window-audio-maximize"));
  await sleep(800);
  const filled = await rectOf(tid("focus-window-audio"));
  checks.maximizes = !!filled && filled.width > 1200;
  await shot("10-maximized");
  await clickOn(tid("focus-window-audio-maximize"));
  await sleep(700);

  // 7. Carry the dock by its grip.
  const dockBefore = await rectOf(tid("focus-tools-dock"));
  const grip = await centerOf(tid("focus-dock-grip"));
  if (!grip) throw new Error("no dock grip");
  await drag(grip, { x: 260, y: 140 }, 20);
  await sleep(500);
  const dockAfter = await rectOf(tid("focus-tools-dock"));
  checks.dockDrags = !!dockBefore && !!dockAfter && dockAfter.y < dockBefore.y - 300 && dockAfter.x < dockBefore.x - 300;
  results.dockAt = dockAfter ? { x: Math.round(dockAfter.x), y: Math.round(dockAfter.y) } : null;
  await shot("11-dock-moved");

  // 8. The Tool Island, and dimming from it.
  await clickOn(tid("environment-tools-more"));
  checks.islandOpens = await until(tid("focus-tool-island"));
  await shot("12-tool-island");
  await clickOn(`${tid("island-dim")} [role=switch]`);
  await sleep(500);
  await shot("13-tool-island-dim-on");
  await key("Escape");
  await sleep(500);
  checks.dimsInDark = await has(tid("focus-screen-dimmer"));
  await shot("14-dim-dark-scene");
  await clickOn(tid("environment-dim"));
  await sleep(500);
  checks.dockTogglesDim = !(await has(tid("focus-screen-dimmer")));

  // 9. Dimming in light mode, over a scene and over the plain Aloft ground.
  await patchPrefs({ comfort: { dimScreen: true, dimLevel: 0.5, warmth: 0.4 }, toolbar: { x: null, y: null } });
  await open("space=home&home=focus&theme=signature&mode=light");
  await enterFocus();
  checks.dimsInLight = await has(tid("focus-screen-dimmer"));
  await shot("15-dim-light-scene");
  await patchPrefs({ backdrop: { source: "classic", id: null }, vibe: { themeOverride: "app" } });
  await open("space=home&home=focus&theme=signature&mode=light");
  await enterFocus();
  checks.dimsOverClassic = await has(tid("focus-screen-dimmer"));
  await shot("16-dim-light-classic");
  await patchPrefs({ comfort: { dimScreen: false } });
  await open("space=home&home=focus&theme=signature&mode=light");
  await enterFocus();
  await clickOn(tid("environment-sound"));
  await until(tid("focus-window-audio"));
  await shot("17-sound-light-classic");

  // 10. Voxel: the sound window and its presses at full frame rate.
  await open("space=home&home=focus&theme=voxel&mode=dark");
  await enterFocus();
  await clickOn(tid("environment-sound"));
  await until(tid("focus-window-audio"));
  await shot("18-voxel-sound");
  await js(`window.__frames = new Promise((resolve) => { const stamps = []; let last = performance.now(); const tick = (t) => { stamps.push(t - last); last = t; if (stamps.length < 90) requestAnimationFrame(tick); else { const s = stamps.slice(5).sort((a, b) => a - b); resolve({ p50: +s[s.length >> 1].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1) }); } }; requestAnimationFrame(tick); }); true`);
  for (const id of ["audio-sound-wind", "audio-sound-cafe", "audio-sound-wind", "audio-sound-cafe"]) await clickOn(tid(id));
  results.voxelFrames = await js("window.__frames");

  // 11. Energy. While the Focus Space covers the screen the Space beneath rests (React's Activity keeps it but hides it
  // and stops its effects), and it comes back when the person leaves. In low power nothing animates without end, so
  // between the clock's ticks the page writes no styles; with low power off an animated scene drifts, which shows the
  // measure can see motion at all.
  const shown = (/** @type {string} */ selector) => js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); return !!e && e.getClientRects().length > 0; })()`);
  const styleWrites = (ms = 2500) => js(`new Promise((resolve) => { let n = 0; const o = new MutationObserver((list) => { for (const m of list) if (m.attributeName === 'style') n += 1; }); o.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['style'] }); setTimeout(() => { o.disconnect(); resolve(n); }, ${ms}); })`);
  await patchPrefs({ backdrop: { source: "scene", id: "aurora-drift" }, comfort: { dimScreen: false, lowPower: true }, vibe: { themeOverride: "app" } });
  await open("space=home&home=focus&theme=signature&mode=dark");
  await until(tid("focus-picker"), 8000);
  checks.stageShownBeforeFocus = await shown(tid("focus-picker"));
  await enterFocus();
  checks.stageRestsWhileFocusing = !(await shown(tid("focus-picker")));
  await sleep(600);
  results.lowPowerStyleWrites = await styleWrites();
  checks.lowPowerHoldsStill = /** @type {number} */ (results.lowPowerStyleWrites) < 12;
  await shot("20-low-power-scene");
  await clickOn(tid("environment-leave"));
  checks.stageReturnsAfterFocus = await until(tid("focus-picker"), 3000) && await shown(tid("focus-picker"));
  await patchPrefs({ comfort: { lowPower: false } });
  await open("space=home&home=focus&theme=signature&mode=dark");
  await enterFocus();
  await sleep(600);
  results.driftStyleWrites = await styleWrites();
  checks.motionMeasureSeesDrift = /** @type {number} */ (results.driftStyleWrites) > 30;
  await patchPrefs({ comfort: { lowPower: true }, backdrop: { source: "classic", id: null } });
  await clickOn(tid("environment-sound"));
  await until(tid("focus-window-audio"));

  // 12. A narrow window shows one tool in a sheet.
  window.setContentSize(640, 820);
  await sleep(800);
  checks.narrowUsesSheet = await until(tid("focus-tool-sheet"), 3000);
  await shot("19-narrow-sheet");

  const passed = Object.values(checks).every(Boolean);
  console.log("SYLF_FOCUS_TOOLS_CHECK " + JSON.stringify({ passed, checks, results, out, consoleErrors: consoleErrors.slice(0, 10) }));
  app.exit(passed ? 0 : 1);
}
