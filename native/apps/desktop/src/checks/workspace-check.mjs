// @ts-check
// Automated verification of Workspace in the real Electron window (run with --sylf-workspace-check). Drives the canvas, the
// Command Center and the windows with real mouse, wheel, keyboard and two-finger touch events, checks restoration, walks window
// sizes and themes, and measures frames and retention. Prints one SYLF_WORKSPACE_CHECK line and exits non-zero on any failure. Evidence goes to
// SYLF_WORKSPACE_CHECK_OUT. SYLF_WORKSPACE_CHECK_ONLY=<group,group> runs part of it.
import fs from "node:fs";
import path from "node:path";
import { app, BrowserWindow } from "electron";
import { APP_ORIGIN } from "../security.mjs";

const THEMES = ["signature", "liquid", "studio", "arcane", "voxel", "cozy", "student"];
const TOOL_IDS = ["notes", "pdfs", "whiteboard", "sylvie", "timer", "calculator", "audio", "resources"];
// Audio plays from the timer dock, so Workspace's shelf no longer offers it; a saved Audio window still opens.
const SHELF_TOOLS = TOOL_IDS.filter((tool) => tool !== "audio");
const WINDOWS = [{ name: "wide", width: 1680, height: 1000 }, { name: "expanded", width: 1280, height: 820 }, { name: "medium", width: 820, height: 900 }, { name: "short", width: 900, height: 480 }, { name: "compact", width: 480, height: 800 }];
const sleep = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));
const GROUPS = (process.env.SYLF_WORKSPACE_CHECK_ONLY ?? "").split(",").filter(Boolean);
const runs = (/** @type {string} */ group) => !GROUPS.length || GROUPS.includes(group);

/** @param {Electron.BrowserWindow} window @param {any} [fixture] The loopback fixture, for what Sylvie's requests carried. */
export async function runWorkspaceCheck(window, fixture = null) {
  try { await runChecks(window, fixture); } catch (error) {
    console.log("SYLF_WORKSPACE_CHECK " + JSON.stringify({ passed: false, error: String(error?.stack ?? error).slice(0, 800) }));
    app.exit(1);
  }
}

/** @param {Electron.BrowserWindow} window @param {any} fixture */
async function runChecks(window, fixture) {
  const contents = window.webContents;
  const out = process.env.SYLF_WORKSPACE_CHECK_OUT ?? path.join(app.getPath("temp"), "sylf-workspace-check");
  fs.mkdirSync(out, { recursive: true });
  window.setMinimumSize(320, 400);
  /** @type {string[]} */
  const consoleErrors = [];
  contents.on("console-message", (/** @type {any} */ event) => { if (event?.level === "error" || event?.level === 3) consoleErrors.push(String(event?.message).slice(0, 300)); });

  const js = (/** @type {string} */ code) => contents.executeJavaScript(code);
  const capture = async (/** @type {string} */ name, /** @type {Electron.Rectangle | undefined} */ area = undefined) => {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const image = await contents.capturePage(area);
        if (!image.isEmpty()) return fs.writeFileSync(path.join(out, `${name}.png`), image.toPNG()), image;
      } catch { /* retry */ }
      contents.invalidate();
      await sleep(400);
    }
    throw new Error(`capturePage failed for ${name}`);
  };
  const shot = async (/** @type {string} */ name) => { await capture(name); };
  const key = async (/** @type {string} */ keyCode, /** @type {any[]} */ modifiers = []) => {
    contents.sendInputEvent({ type: "keyDown", keyCode, modifiers });
    const char = keyCode === "Return" ? "\r" : keyCode === "Space" ? " " : keyCode.length === 1 ? keyCode : null;
    if (char) contents.sendInputEvent({ type: "char", keyCode: char, modifiers });
    contents.sendInputEvent({ type: "keyUp", keyCode, modifiers });
    await sleep(90);
  };
  const open = async (/** @type {string} */ query) => {
    // A window macOS counts as covered is throttled: its timers slow down and it stops painting, so saves and captures lag. Raise it
    // (without taking focus) before every page the check opens.
    window.showInactive();
    window.moveTop();
    const ready = new Promise((resolve) => {
      const listener = (/** @type {any} */ event) => { if (String(event?.message).startsWith("SYLF_FOUNDATION ")) { contents.off("console-message", listener); resolve(true); } };
      contents.on("console-message", listener);
    });
    await contents.loadURL(`${APP_ORIGIN}/${query ? `?${query}` : ""}`).catch(async (/** @type {any} */ error) => {
      // A load that lands while the last page is still unloading is aborted by Chromium, and says nothing about the app.
      if (error?.errno !== -3) throw error;
      await sleep(500);
      await contents.loadURL(`${APP_ORIGIN}/${query ? `?${query}` : ""}`);
    });
    await Promise.race([ready, sleep(8000)]);
    await sleep(700);
    await js("document.fonts.ready.then(() => true)");
  };
  const click = async (/** @type {{ x: number, y: number }} */ point, /** @type {"left" | "right"} */ button = "left") => {
    contents.sendInputEvent({ type: "mouseMove", x: point.x, y: point.y });
    contents.sendInputEvent({ type: "mouseDown", x: point.x, y: point.y, button, clickCount: 1 });
    contents.sendInputEvent({ type: "mouseUp", x: point.x, y: point.y, button, clickCount: 1 });
    await sleep(120);
  };
  const center = (/** @type {string} */ selector) => js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()`);
  const rect = (/** @type {string} */ selector) => js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
  const clickOn = async (/** @type {string} */ selector, /** @type {"left" | "right"} */ button = "left") => {
    let point = await center(selector);
    for (let wait = 0; wait < 40 && !point; wait++) { await sleep(100); point = await center(selector); }
    if (!point) throw new Error(`nothing at ${selector}`);
    await click(point, button);
  };
  const drag = async (/** @type {{ x: number, y: number }} */ from, /** @type {{ x: number, y: number }} */ to, steps = 14, stepMs = 16) => {
    contents.sendInputEvent({ type: "mouseMove", x: from.x, y: from.y });
    contents.sendInputEvent({ type: "mouseDown", x: from.x, y: from.y, button: "left", clickCount: 1 });
    await sleep(40);
    for (let step = 1; step <= steps; step++) {
      contents.sendInputEvent({ type: "mouseMove", x: Math.round(from.x + ((to.x - from.x) * step) / steps), y: Math.round(from.y + ((to.y - from.y) * step) / steps), modifiers: ["leftbuttondown"] });
      await sleep(stepMs);
    }
    await sleep(120);
    contents.sendInputEvent({ type: "mouseUp", x: to.x, y: to.y, button: "left", clickCount: 1 });
    await sleep(200);
  };
  const wheel = async (/** @type {{ x: number, y: number }} */ point, /** @type {number} */ deltaX, /** @type {number} */ deltaY, /** @type {any[]} */ modifiers = []) => {
    contents.sendInputEvent({ type: "mouseWheel", x: point.x, y: point.y, deltaX: -deltaX, deltaY: -deltaY, canScroll: true, modifiers });
    await sleep(40);
  };
  const stored = () => js(`JSON.parse(localStorage.getItem('sylf.native.spaces.v1') ?? 'null')`);
  const workspace = async () => (await stored())?.snapshots?.workspace ?? null;
  // A flung canvas coasts before it commits, so this waits for the saved camera to stop changing.
  const settled = async (ms = 320) => {
    await sleep(ms);
    let last = JSON.stringify((await workspace())?.camera ?? null);
    for (let wait = 0; wait < 40; wait++) {
      await sleep(150);
      const next = JSON.stringify((await workspace())?.camera ?? null);
      if (next === last && next !== "null") break;
      last = next;
    }
    return workspace();
  };
  const has = (/** @type {string} */ selector) => js(`!!document.querySelector(${JSON.stringify(selector)})`);
  const count = (/** @type {string} */ selector) => js(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  const overflow = () => js(`document.documentElement.scrollWidth > window.innerWidth + 1 || document.documentElement.scrollHeight > window.innerHeight + 1`);
  const plant = async (/** @type {string | null} */ record) => {
    await contents.loadURL(`${APP_ORIGIN}/metadata.json`);
    await js(`${record === null ? "localStorage.removeItem('sylf.native.spaces.v1')" : `localStorage.setItem('sylf.native.spaces.v1', ${JSON.stringify(record)})`}; true`);
  };
  const fresh = async (/** @type {string} */ query) => { await plant(null); await open(`space=workspace&${query}`); };
  const resize = async (/** @type {number} */ width, /** @type {number} */ height) => { window.setContentSize(width, height); await sleep(420); };
  const dock = (/** @type {string} */ tool) => `[data-testid=dock-${tool}]`;
  const windowSel = (/** @type {string} */ id) => `[data-testid=workspace-window-${id}]`;
  const openIds = async () => (await workspace())?.windows?.filter((/** @type {any} */ w) => !w.minimized).map((/** @type {any} */ w) => w.id) ?? [];

  /** @type {Record<string, any>} */
  const results = {};
  /** @type {Record<string, boolean>} */
  const checks = {};
  const env = { contents, js, shot, capture, key, open, click, center, rect, clickOn, drag, wheel, stored, workspace, settled, has, count, overflow, plant, fresh, resize, dock, windowSel, openIds, results, checks, sleep, out, consoleErrors, fixture };

  await resize(1280, 820);
  if (runs("canvas")) await canvasGroup(env);
  if (runs("dots")) await dotsGroup(env);
  if (runs("pinch")) await pinchGroup(env);
  if (runs("dock")) await dockGroup(env);
  if (runs("dock-places")) await dockPlacesGroup(env);
  if (runs("tools")) await toolsGroup(env);
  if (runs("windows")) await windowsGroup(env);
  if (runs("layouts")) await layoutsGroup(env);
  if (runs("restore")) await restoreGroup(env);
  if (runs("lifecycle")) await lifecycleGroup(env);
  if (runs("keys")) await keysGroup(env);
  if (runs("compact")) await compactGroup(env);
  if (runs("a11y")) await accessibilityGroup(env);
  if (runs("contrast")) await contrastGroup(env);
  if (runs("frames")) await framesGroup(env);
  if (runs("sizes")) await sizesGroup(env);
  if (runs("themes")) await themesGroup(env);
  if (runs("retention")) await retentionGroup(env);
  if (runs("probe")) await probeGroup(env);
  if (runs("homescroll")) await homeScrollGroup(env);
  if (runs("notes")) await notesGroup(env);
  if (runs("gallery")) await galleryGroup(env);
  // Last: it leaves a Sylvie conversation in the fixture, which earlier groups expect to be empty.
  if (runs("sylvie-blocks")) await sylvieBlocksGroup(env);
  if (runs("sylvie-canvas")) await sylvieCanvasGroup(env);
  if (runs("sylvie-workspace")) {
    // A step that cannot find what it needs fails this group's remaining checks, not the whole run, so the record says how far it got.
    try { await sylvieWorkspaceGroup(env); } catch (error) { checks.sylvieWorkspaceRanToTheEnd = false; results.sylvieWorkspaceError = String(error?.stack ?? error).slice(0, 600); }
  }
  if (runs("sylvie-research")) {
    try { await sylvieResearchGroup(env); } catch (error) { checks.sylvieResearchRanToTheEnd = false; results.sylvieResearchError = String(error?.stack ?? error).slice(0, 600); }
  }
  if (GROUPS.includes("visual")) await visualGroup(env);
  else if (GROUPS.includes("visual-scroll")) await visualGroup(env, true);

  checks.noConsoleErrors = consoleErrors.length === 0;
  results.consoleErrors = consoleErrors.slice(0, 10);
  const failed = Object.entries(checks).filter(([, value]) => !value).map(([name]) => name);
  const summary = { passed: failed.length === 0, total: Object.keys(checks).length, failed };
  fs.writeFileSync(path.join(out, "electron-workspace-check.json"), JSON.stringify({ summary, checks, results }, null, 2));
  console.log("SYLF_WORKSPACE_CHECK " + JSON.stringify(summary));
  app.exit(summary.passed ? 0 : 1);
}

/**
 * Sylvie's window draws every block she can write (cards, a drawing, a chart, flashcards, a quiz, a checklist and callouts) from the fixture's fixed
 * reply, which is text, not a model. Checks the drawing lost its script, image and handler, the interactions work, no directive or fence shows as
 * text, and captures each card in dark, light and a custom accent, wide and compact.
 * @param {any} t
 */
async function sylvieBlocksGroup(t) {
  const { checks, results, js } = t;
  const id = (/** @type {string} */ name) => `[data-testid=${name}]`;
  const reply = (/** @type {string} */ name) => `${id("sylvie-reply")} ${id(name)}`;
  const until = async (/** @type {() => Promise<boolean>} */ test, tries = 100) => { for (let attempt = 0; attempt < tries; attempt++) { if (await test()) return true; await t.sleep(100); } return false; };
  const says = (/** @type {string} */ text) => js(`document.body.innerText.includes(${JSON.stringify(text)})`);
  // A window macOS counts as covered stops painting, and then nothing measures its size (the chart) or shows in a capture. This keeps it painting
  // without taking focus: raise it, nudge the pointer, and ask for a frame.
  const wake = async () => {
    const owner = BrowserWindow.fromWebContents(t.contents);
    owner?.showInactive();
    owner?.moveTop();
    t.contents.sendInputEvent({ type: "mouseMove", x: 4, y: 300 });
    t.contents.invalidate();
    await t.sleep(150);
  };
  const reveal = async (/** @type {string} */ selector) => { const found = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false; e.scrollIntoView({ block: "start" }); return true; })()`); await wake(); return found; };
  const CARDS = ["diagram", "practice", "facts", "quiz", "today"];
  const looks = /** @type {[string, string][]} */ ([["dark", "theme=signature&mode=dark"], ["light", "theme=cozy&mode=light"], ["custom", "theme=voxel&mode=dark&accent=edca64&night=1f2e28"]]);
  const title = await js("document.title");
  await t.resize(1280, 820);
  await t.fresh(`wsOpen=sylvie&wsLayout=focus&${looks[0][1]}`);
  await wake();
  await until(() => t.has(id("sylvie-input")));
  await t.clickOn(id("sylvie-input"));
  t.contents.insertText("Help me with forces on a slope");
  await t.sleep(200);
  await t.clickOn(id("sylvie-send"));
  // While the reply arrives, a drawing still being written waits as a placeholder rather than half an SVG.
  let sawPending = false;
  for (let attempt = 0; attempt < 160 && !(await t.has(reply("sylvie-quiz"))); attempt++) {
    if (!sawPending && await t.has(`${id("sylvie-streaming")} ${id("sylvie-pending-block")}`)) {
      sawPending = true;
      await t.sleep(120);
      await t.shot("sylvie-blocks-streaming");
      // The thread's saved copy of the question waits while the live turn shows it, so it is never shown twice.
      results.sylvieBlocksQuestionCopiesWhileStreaming = await js(`[...document.querySelectorAll("div")].filter((e) => e.childElementCount === 0 && e.textContent === "Help me with forces on a slope").length`);
    }
    await t.sleep(40);
  }
  results.sylvieBlocksSawPendingPlaceholder = sawPending;
  checks.sylvieBlocksQuestionShownOnceWhileStreaming = results.sylvieBlocksQuestionCopiesWhileStreaming === 1;
  checks.sylvieBlocksReplyRecorded = await until(() => t.has(reply("sylvie-quiz")));
  checks.sylvieBlocksCardsAreSections = (await Promise.all(CARDS.map((card) => t.has(reply(`sylvie-card-${card}`))))).every(Boolean) && await says("Block on a slope") && await says("Practice this week");
  checks.sylvieBlocksNoDirectiveText = !(await says(":::")) && !(await says("```"));
  checks.sylvieBlocksCallouts = (await t.has(reply("sylvie-callout-tip"))) && (await t.has(reply("sylvie-callout-warning")));
  // Maths is typeset (KaTeX as MathML): inline $…$ and \(…\), and a \[…\] display block, with no raw LaTeX left on screen.
  await until(async () => (await t.count(`${id("sylvie-reply")} math`)) >= 3, 60);
  results.sylvieBlocksMath = await js(`(() => { const r = document.querySelector(${JSON.stringify(id("sylvie-reply"))}); return { inline: r.querySelectorAll("[data-testid=math] math").length, block: r.querySelectorAll("[data-testid=math-block] math[display=block]").length, fractions: r.querySelectorAll("mfrac").length, raw: /\\\\(?:frac|theta|mu|sin|cos)|\\\\[()\\[\\]]/.test(r.innerText) }; })()`);
  checks.sylvieBlocksMathTypeset = results.sylvieBlocksMath.inline >= 2 && results.sylvieBlocksMath.block === 1 && results.sylvieBlocksMath.fractions >= 1 && !results.sylvieBlocksMath.raw;
  results.sylvieBlocksDrawing = await js(`(() => {
    const svg = document.querySelector(${JSON.stringify(`${reply("sylvie-drawing")} svg`)});
    if (!svg) return null;
    const all = [...svg.querySelectorAll("*")];
    return {
      tags: [...new Set(all.map((e) => e.tagName.toLowerCase()))],
      handlers: all.filter((e) => [...e.attributes].some((a) => /^on/i.test(a.name) || /href/i.test(a.name))).length,
      texts: [...svg.querySelectorAll("text")].map((e) => e.textContent),
      markers: [...svg.querySelectorAll("marker")].map((e) => e.id),
      ends: [...svg.querySelectorAll("line")].map((e) => e.getAttribute("marker-end")),
      slope: svg.querySelector("polygon")?.getAttribute("stroke"),
      block: svg.querySelector("rect")?.getAttribute("fill"),
    };
  })()`);
  const drawing = results.sylvieBlocksDrawing;
  checks.sylvieBlocksDrawingDropsUnsafe = !!drawing && !drawing.tags.some((/** @type {string} */ tag) => ["script", "image", "foreignobject", "use", "a", "style"].includes(tag)) && drawing.handlers === 0 && (await js("document.title")) === title;
  checks.sylvieBlocksDrawingKeepsContent = !!drawing && drawing.texts.includes("mg") && drawing.texts.includes("R") && drawing.texts.some((/** @type {string} */ text) => text.includes("θ"));
  checks.sylvieBlocksDrawingIdsArePrivate = !!drawing && drawing.markers.length === 1 && drawing.markers[0] !== "arrow" && drawing.ends.every((/** @type {string} */ end) => end === `url(#${drawing.markers[0]})`);
  checks.sylvieBlocksDrawingTakesThemeInk = !!drawing && !["black", "#000", "#000000"].includes(String(drawing.slope).toLowerCase()) && String(drawing.block).toLowerCase() !== "white";
  // The chart measures its width before it draws.
  await until(async () => { await wake(); return (await t.count(`${reply("sylvie-chart")} svg rect`)) > 0; }, 60);
  results.sylvieBlocksChartBars = await t.count(`${reply("sylvie-chart")} svg rect`);
  checks.sylvieBlocksChartDraws = results.sylvieBlocksChartBars === 10 && await says("Slopes") && await says("Pulleys");
  for (const [look, query] of looks) {
    if (look !== "dark") {
      await t.open(`space=workspace&wsClear=1&wsOpen=sylvie&wsLayout=focus&${query}`);
      // A window that never appears must fail here, not leave blank screenshots behind.
      await wake();
      checks[`sylvieBlocksShows_${look}`] = await until(() => t.has(reply("sylvie-quiz")), 200);
    }
    await reveal(id("sylvie-reply")); await t.sleep(250); await t.shot(`sylvie-blocks-${look}-answer`);
    for (const card of CARDS) { await reveal(reply(`sylvie-card-${card}`)); await t.sleep(250); await t.shot(`sylvie-blocks-${look}-${card}`); }
    checks[`sylvieBlocksNoOverflow_${look}`] = !(await t.overflow());
  }
  // Interactions, in the custom look: flip and step the flashcards, answer the quiz, tick the checklist.
  await reveal(reply("sylvie-card-facts"));
  await t.sleep(200);
  const flashLabel = () => js(`document.querySelector(${JSON.stringify(reply("sylvie-flashcard"))})?.getAttribute("aria-label") ?? ""`);
  results.sylvieBlocksFlashcardFront = await flashLabel();
  await t.clickOn(reply("sylvie-flashcard"));
  results.sylvieBlocksFlashcardBack = await flashLabel();
  await t.shot("sylvie-blocks-custom-flashcard-flipped");
  await t.clickOn(reply("sylvie-flashcard-next"));
  results.sylvieBlocksFlashcardNext = await flashLabel();
  checks.sylvieBlocksFlashcardsFlipAndStep = String(results.sylvieBlocksFlashcardFront).startsWith("Card 1 of 3: Weight component down the slope") && String(results.sylvieBlocksFlashcardBack).startsWith("Answer 1 of 3") && String(results.sylvieBlocksFlashcardNext).startsWith("Card 2 of 3");
  await reveal(reply("sylvie-card-quiz"));
  await t.sleep(200);
  await t.clickOn(reply("sylvie-quiz-choice-1-0"));
  await t.clickOn(reply("sylvie-quiz-show-2"));
  await t.sleep(150);
  // Since Stage 6 the choices are shown shuffled (`choiceOrder`), so the right answer's letter is read from where it stands.
  const rightLetter = await js(`(() => { const right = [...document.querySelectorAll('[data-testid^="sylvie-quiz-choice-1-"]')].find((e) => (e.getAttribute("aria-label") ?? "").endsWith(", right answer")); return (right?.getAttribute("aria-label") ?? "").slice(0, 1); })()`);
  results.sylvieBlocksQuizRightLetter = rightLetter;
  checks.sylvieBlocksQuizMarksAndReveals = !!rightLetter && (await says(`Not quite. The answer is ${rightLetter}.`)) && (await says("Friction")) && (await js(`document.querySelector(${JSON.stringify(reply("sylvie-quiz-score"))})?.textContent ?? ""`)) === "0 of 1 right";
  await t.shot("sylvie-blocks-custom-quiz-answered");
  await reveal(reply("sylvie-card-today"));
  await t.sleep(200);
  const ticked = () => js(`[...document.querySelectorAll(${JSON.stringify(`${reply("sylvie-checklist")} [role=checkbox]`)})].map((e) => e.getAttribute("aria-checked"))`);
  results.sylvieBlocksChecklistBefore = await ticked();
  await t.clickOn(reply("sylvie-check-1"));
  results.sylvieBlocksChecklistAfter = await ticked();
  checks.sylvieBlocksChecklistTicks = JSON.stringify(results.sylvieBlocksChecklistBefore) === JSON.stringify(["true", "false", "false"]) && JSON.stringify(results.sylvieBlocksChecklistAfter) === JSON.stringify(["true", "true", "false"]);
  await t.shot("sylvie-blocks-custom-checklist-ticked");
  // A compact window: the blocks fit a phone-sized width with no sideways scroll.
  await t.resize(480, 800);
  await t.open(`space=workspace&wsClear=1&wsOpen=sylvie&wsLayout=focus&${looks[1][1]}`);
  await wake();
  checks.sylvieBlocksShows_compact = await until(() => t.has(reply("sylvie-quiz")), 200);
  for (const card of ["diagram", "practice", "quiz"]) { await reveal(reply(`sylvie-card-${card}`)); await t.sleep(250); await t.shot(`sylvie-blocks-compact-light-${card}`); }
  checks.sylvieBlocksCompactNoOverflow = !(await t.overflow());
  await t.resize(1280, 820);
}

/**
 * Sylvie on the grid (Stage 2): a Sylvie window opens as a window, goes onto the canvas, answers there as cards placed clear of each
 * other and of windows, joined by dotted lines, with the camera following; a card drags and stays; a pan stops Follow; places survive a
 * restart; another layout shows her window again; the overview shows titles only; forty cards keep panning smooth; and she goes back
 * to a window. Captures in dark, light and a custom accent. The fixture's reply is text, not a model.
 * @param {any} t
 */
async function sylvieCanvasGroup(t) {
  const { checks, results, js } = t;
  const id = (/** @type {string} */ name) => `[data-testid=${JSON.stringify(name)}]`;
  const until = async (/** @type {() => Promise<boolean>} */ test, tries = 100) => { for (let attempt = 0; attempt < tries; attempt++) { if (await test()) return true; await t.sleep(100); } return false; };
  const wake = async () => {
    const owner = BrowserWindow.fromWebContents(t.contents);
    owner?.showInactive();
    owner?.moveTop();
    t.contents.sendInputEvent({ type: "mouseMove", x: 4, y: 300 });
    t.contents.invalidate();
    await t.sleep(150);
  };
  const CARD = '[data-testid^="sylvie-canvas-card-"]';
  const cards = () => js(`[...document.querySelectorAll(${JSON.stringify(CARD)})].map((e) => { const r = e.getBoundingClientRect(); return { key: e.dataset.testid.slice(19), x: r.x, y: r.y, width: r.width, height: r.height }; })`);
  const canvasRecord = async () => (await t.stored())?.snapshots?.sylvieCanvas ?? null;
  const threadCards = async () => { const record = await canvasRecord(); const threads = Object.values(record?.threads ?? {}); return /** @type {any} */ (threads.sort((/** @type {any} */ a, /** @type {any} */ b) => b.used - a.used)[0])?.cards ?? {}; };
  const sylvieWindow = async () => (await t.workspace())?.windows?.find((/** @type {any} */ w) => w.tool === "sylvie") ?? null;
  const frames = (/** @type {number} */ n) => `window.__frames = new Promise((resolve) => { const stamps = []; let last = performance.now(); const tick = (now) => { stamps.push(now - last); last = now; if (stamps.length < ${n}) requestAnimationFrame(tick); else { const s = stamps.slice(5).sort((a, b) => a - b); resolve({ frames: s.length, p50: +s[s.length >> 1].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), max: +s[s.length - 1].toFixed(1) }); } }; requestAnimationFrame(tick); }); true`;
  // Panned over open canvas, beside her window, and back to where it started, so the measurement moves nothing a later step aims at.
  const panFrames = async () => { await wake(); await js(frames(150)); const mid = { x: 1100, y: 420 }; for (let i = 0; i < 60; i++) await t.wheel(mid, i % 20 < 10 ? 30 : -30, i % 12 < 6 ? 14 : -14); return js("window.__frames"); };
  const ask = async (/** @type {string} */ words) => {
    // Typed words can be lost to the focus a closing menu hands back, so they are typed again until the field holds them.
    for (let attempt = 0; attempt < 4; attempt++) {
      await t.sleep(attempt ? 400 : 0);
      await t.clickOn(id("sylvie-ask"));
      t.contents.insertText(words);
      await t.sleep(150);
      if ((await js(`document.querySelector('[data-testid=sylvie-ask]')?.value ?? ''`)).includes(words)) break;
    }
    await t.clickOn(id("sylvie-ask-send"));
  };
  const answered = async (/** @type {number} */ count) => until(async () => (await t.count(CARD)) >= count && !(await t.has(id("sylvie-canvas-marker"))) && !(await t.has(id("sylvie-pill-stop"))), 250);
  const dark = "theme=signature&mode=dark";

  await t.resize(1280, 820);
  await t.fresh(`wsOpen=sylvie&${dark}`);
  await wake();
  await until(() => t.has(id("sylvie-to-canvas")));
  const before = await sylvieWindow();
  checks.sylvieCanvasOpensAsAWindow = !!before && (await t.has(id(`workspace-window-${before.id}`))) && !(await t.has(id("sylvie-pill")));
  results.sylvieCanvasBaselinePan = await panFrames();
  await t.clickOn(id("sylvie-to-canvas"));
  // The record is saved a moment after a change, so the check waits for it.
  checks.sylvieCanvasToggleShowsPillAndAskBar = (await until(() => t.has(id("sylvie-pill")))) && (await t.has(id("sylvie-ask"))) && !(await t.has(id(`workspace-window-${before.id}`))) && (await until(async () => (await sylvieWindow())?.state?.presence === "canvas", 30));
  await t.shot("sylvie-canvas-dark-empty");
  // Her ask bar sits on the Command Center's line, beside it, rather than over it.
  const askBox = await t.rect(id("sylvie-ask-bar"));
  const toolsBox = await t.rect("[data-testid=workspace-dock]");
  results.sylvieAskBeside = { ask: askBox, tools: toolsBox };
  checks.sylvieCanvasAskBesideTools = !!askBox && !!toolsBox && askBox.x >= toolsBox.x + toolsBox.width && askBox.width >= 400 && Math.abs(askBox.y + askBox.height - (toolsBox.y + toolsBox.height)) <= 2;
  // Crossing from the tools to the ask bar keeps the tools grown, so the ask bar does not slide away under the pointer; arriving
  // from the canvas does not grow them.
  const dockGrown = () => js(`document.querySelector('[data-testid=workspace-dock-frame]')?.dataset.grown ?? null`);
  const toolsAt = await t.center("[data-testid=workspace-dock]");
  t.contents.sendInputEvent({ type: "mouseMove", x: toolsAt.x, y: toolsAt.y });
  await t.sleep(800);
  const askGrown = await t.rect(id("sylvie-ask-bar"));
  if (!askGrown) throw new Error("Sylvie's ask bar is missing after the grid button");
  t.contents.sendInputEvent({ type: "mouseMove", x: Math.round(askGrown.x + 60), y: Math.round(askGrown.y + askGrown.height / 2) });
  await t.sleep(1000);
  const askHeld = await t.rect(id("sylvie-ask-bar"));
  checks.sylvieAskKeepsToolsSteady = (await dockGrown()) === "yes" && Math.abs(askHeld.x - askGrown.x) <= 1;
  t.contents.sendInputEvent({ type: "mouseMove", x: 640, y: 300 });
  await t.sleep(1100);
  const askRest = await t.rect(id("sylvie-ask-bar"));
  t.contents.sendInputEvent({ type: "mouseMove", x: Math.round(askRest.x + 60), y: Math.round(askRest.y + askRest.height / 2) });
  await t.sleep(900);
  checks.sylvieAskDoesNotGrowTools = (await dockGrown()) === "no" && Math.abs((await t.rect(id("sylvie-ask-bar"))).x - askRest.x) <= 1;
  await t.shot("sylvie-canvas-dark-ask-beside");
  // With the tools upright on a side, the ask bar keeps the bottom to itself.
  // The submenu can fail to open when the tools are still growing under the pointer (the flake earlier reports describe), so the
  // menu is opened again, a few times, until the place to choose is there.
  const placeDock = async (/** @type {string} */ label) => {
    const move = `[role=menu] [aria-label="Move the toolbar"]`;
    const place = `[role=menu] [aria-label="${label}"]`;
    for (let attempt = 0; attempt < 4 && !(await t.has(place)); attempt++) {
      if (attempt) { await t.key("Escape"); await t.sleep(400); await t.key("Escape"); await t.sleep(400); }
      if (!(await t.has(move))) { await t.clickOn("[data-testid=dock-layout]"); await t.sleep(500); }
      if (await t.has(move)) { await t.clickOn(move); await t.sleep(500); }
    }
    await t.clickOn(place);
    await t.sleep(500);
    t.contents.sendInputEvent({ type: "mouseMove", x: 640, y: 300 });
    await t.sleep(1100);
  };
  await placeDock("Left side");
  const sideTools = await t.rect("[data-testid=workspace-dock]");
  const bottomAsk = await t.rect(id("sylvie-ask-bar"));
  const wide = await js("innerWidth");
  checks.sylvieAskKeepsBottomWithToolsOnSide = !!sideTools && !!bottomAsk && sideTools.height > sideTools.width * 3 && Math.abs(bottomAsk.x + bottomAsk.width / 2 - (wide + sideTools.x + sideTools.width / 0.66) / 2) <= 40 && bottomAsk.x > sideTools.x + sideTools.width;
  await t.shot("sylvie-canvas-dark-tools-left");
  await placeDock("Bottom, centred");

  // One question: cards appear as she writes, with her marker, and the camera follows.
  await ask("Help me with forces on a slope");
  let sawMarker = false;
  let slid = false;
  for (let attempt = 0; attempt < 200 && !(await t.has(id("sylvie-pill-stop"))); attempt++) await t.sleep(30);
  for (let attempt = 0; attempt < 120; attempt++) {
    if (!sawMarker && await t.has(id("sylvie-canvas-marker"))) {
      sawMarker = true;
      await t.sleep(400);
      await wake();
      await t.shot("sylvie-canvas-dark-writing");
      // While she writes, the dots on the branches into her row slide along them.
      const offset = () => js(`(() => { const strip = document.querySelector('[data-testid=sylvie-branch-active] > div'); return strip ? getComputedStyle(strip).transform : null; })()`);
      const a = await offset();
      await t.sleep(170);
      await wake();
      const b = await offset();
      slid = a !== null && b !== null && a !== b;
    }
    if (!(await t.has(id("sylvie-pill-stop")))) break;
    await t.sleep(60);
  }
  checks.sylvieCanvasMarkerWhileWriting = sawMarker;
  results.sylvieCanvasBranchesSlid = slid;
  checks.sylvieCanvasAnswersAsCards = await answered(7);
  await t.sleep(800);
  await wake();
  const first = await cards();
  results.sylvieCanvasFirstCards = first;
  const stored = await threadCards();
  results.sylvieCanvasStoredKeys = Object.keys(stored);
  checks.sylvieCanvasPlacesKeptUnderSavedKeys = Object.keys(stored).length >= 7 && Object.keys(stored).every((key) => /^\d+:/.test(key));
  checks.sylvieCanvasCardsDoNotOverlap = !first.some((/** @type {any} */ a, /** @type {number} */ i) => first.some((/** @type {any} */ b, /** @type {number} */ j) => i < j && a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1));
  checks.sylvieCanvasConnectors = (await t.count(`${id("sylvie-canvas")} svg line`)) >= first.length - 1;
  checks.sylvieCanvasBranchesSlideWhileWriting = slid;
  checks.sylvieCanvasBranchesStillWhenDone = !(await t.has(id("sylvie-branch-active")));
  // The newest turn's cards (its keys have the highest message number), not the rightmost card: an earlier turn may reach further.
  const latest = Math.max(...first.map((/** @type {any} */ card) => Number(card.key.split(":")[0])));
  const newest = first.filter((/** @type {any} */ card) => Number(card.key.split(":")[0]) === latest).sort((/** @type {any} */ a, /** @type {any} */ b) => b.x - a.x)[0];
  checks.sylvieCanvasFollowShowsNewestCard = !!newest && newest.x >= 0 && newest.x + Math.min(newest.width, 200) <= 1280 && newest.y >= 0 && newest.y < 820;
  checks.sylvieCanvasBlocksDrawOnCards = (await t.has(`${CARD} [data-testid=sylvie-drawing]`)) && (await t.has(`${CARD} [data-testid=sylvie-quiz]`));
  await t.shot("sylvie-canvas-dark-answered");

  // A card dragged by its title bar stays where it was put, snapped to the grid. Follow may have moved the view, so it is one in view.
  const answer = first.find((/** @type {any} */ card) => !card.key.endsWith(":q") && card.x > 140 && card.x + 200 < 1180 && card.y > 80 && card.y + 40 < 640);
  if (answer) {
    const bar = await t.center(`[data-testid="sylvie-canvas-bar-${answer.key}"]`);
    await t.drag({ x: bar.x - 60, y: bar.y }, { x: bar.x - 60 - 140, y: bar.y + 120 }, 24, 16);
    await t.sleep(500);
    const place = (await threadCards())[answer.key];
    results.sylvieCanvasDragged = place;
    checks.sylvieCanvasDragMovesAndKeepsACard = !!place && place.moved === true && place.x % 28 === 0 && place.y % 28 === 0;
  } else checks.sylvieCanvasDragMovesAndKeepsACard = false;

  // Moving the view yourself stops Follow; the eye button turns it back on.
  await t.wheel({ x: 640, y: 120 }, 0, 120);
  await t.sleep(400);
  checks.sylvieCanvasPanStopsFollow = (await canvasRecord())?.follow === false;
  await t.clickOn(id("sylvie-follow"));
  await t.sleep(200);
  checks.sylvieCanvasFollowTurnsBackOn = (await canvasRecord())?.follow === true;

  // A restart: places, presence and the conversation all come back.
  const kept = await threadCards();
  await t.open(`space=workspace&${dark}`);
  await wake();
  checks.sylvieCanvasRestartRestores = (await until(async () => (await t.count(CARD)) >= 7, 150)) && JSON.stringify(await threadCards()) === JSON.stringify(kept) && (await t.has(id("sylvie-pill")));

  // Another layout shows her window; the Canvas layout puts her back with her cards where they were.
  await t.open(`space=workspace&wsLayout=split&${dark}`);
  await wake();
  checks.sylvieCanvasOtherLayoutsShowTheWindow = (await until(() => t.has(id(`workspace-window-${before.id}`)))) && !(await t.has(id("sylvie-pill"))) && (await t.has(id("sylvie-canvas-later")));
  await t.shot("sylvie-canvas-split-fallback");
  await t.open(`space=workspace&wsLayout=free&${dark}`);
  await wake();
  const backCount = await until(async () => (await t.count(CARD)) >= 7, 150);
  const back = await threadCards();
  results.sylvieCanvasLayoutBackDiff = Object.keys({ ...kept, ...back }).filter((key) => JSON.stringify(kept[key]) !== JSON.stringify(back[key])).map((key) => ({ key, kept: kept[key] ?? null, back: back[key] ?? null }));
  checks.sylvieCanvasCanvasLayoutPutsHerBack = backCount && results.sylvieCanvasLayoutBackDiff.length === 0;

  // Far out, cards show their titles only.
  await t.open(`space=workspace&wsZoom=0.3&${dark}`);
  await wake();
  await until(async () => (await t.count(CARD)) >= 7, 150);
  checks.sylvieCanvasOverviewShowsTitlesOnly = (await t.count(CARD)) >= 7 && !(await t.has(`${CARD} [data-testid=sylvie-drawing]`));
  await t.shot("sylvie-canvas-dark-overview");

  // Forty cards and more: the canvas still pans at full speed.
  await t.open(`space=workspace&wsZoom=0.6&${dark}`);
  await wake();
  for (let round = 2; round <= 6; round++) { await ask(`Round ${round}: more on slopes`); await answered(round * 7); }
  await t.sleep(600);
  results.sylvieCanvasCardCount = await t.count(CARD);
  results.sylvieCanvasFullPan = await panFrames();
  checks.sylvieCanvasFortyCards = results.sylvieCanvasCardCount >= 40;
  const all = await cards();
  results.sylvieCanvasOverlaps = all.flatMap((/** @type {any} */ a, /** @type {number} */ i) => all.filter((/** @type {any} */ b, /** @type {number} */ j) => i < j && a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1).map((/** @type {any} */ b) => [a, b]));
  results.sylvieCanvasPlacesAtForty = await threadCards();
  checks.sylvieCanvasFortyCardsDoNotOverlap = !all.some((/** @type {any} */ a, /** @type {number} */ i) => all.some((/** @type {any} */ b, /** @type {number} */ j) => i < j && a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1));
  // Branches run only across and down: every line is level or upright.
  checks.sylvieCanvasBranchesAreStraight = await js(`[...document.querySelectorAll('[data-testid^=sylvie-branch] svg line')].every((line) => line.getAttribute('x1') === line.getAttribute('x2') || line.getAttribute('y1') === line.getAttribute('y2'))`);
  checks.sylvieCanvasFortyCardsPanHolds60 = results.sylvieCanvasFullPan.p95 < 25 && results.sylvieCanvasFullPan.p95 <= results.sylvieCanvasBaselinePan.p95 + 8;
  await t.open(`space=workspace&wsZoom=0.45&${dark}`);
  await wake();
  await t.shot("sylvie-canvas-dark-forty");

  // Stage 3: her steps in a column under the question, a step that did not work and Try again, a question answered with a tap and one
  // answered in the student's own words, and all of it drawn again after a restart. The fixture streams fixed steps and a fixed question.
  const ending = (/** @type {string} */ suffix) => `${CARD}[data-testid$=${JSON.stringify(suffix)}]`;
  const cardText = (/** @type {string} */ words) => js(`[...document.querySelectorAll(${JSON.stringify(CARD)})].some((e) => e.textContent.includes(${JSON.stringify(words)}))`);
  /** Pans until an element is well inside the window, so a click lands on it. */
  const bringIntoView = async (/** @type {string} */ selector) => {
    let sign = 1;
    let last = Infinity;
    for (let attempt = 0; attempt < 14; attempt++) {
      const box = await t.rect(selector);
      if (!box) return false;
      const dx = box.x + box.width / 2 - 640;
      const dy = box.y + box.height / 2 - 380;
      if (box.x >= 40 && box.x + Math.min(box.width, 400) <= 1240 && box.y >= 80 && box.y + Math.min(box.height, 300) <= 660) return true;
      const distance = Math.hypot(dx, dy);
      if (distance > last) sign = -sign;
      last = distance;
      await t.wheel({ x: 640, y: 380 }, sign * Math.max(-240, Math.min(240, dx)), sign * Math.max(-240, Math.min(240, dy)));
      await t.sleep(220);
    }
    return false;
  };
  await t.open(`space=workspace&wsZoom=0.8&${dark}`);
  await wake();
  await until(async () => (await t.count(CARD)) >= 7, 150);
  await ask("Show me your steps for slopes");
  let sawWorking = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    const words = await js(`[...document.querySelectorAll('[data-testid^=sylvie-step-status-]')].map((e) => e.textContent)`);
    if (!sawWorking && words.some((/** @type {string} */ word) => ["Searching", "Thinking", "Reading"].includes(word))) {
      sawWorking = true;
      await wake();
      await t.shot("sylvie-canvas-dark-steps-working");
      results.sylvieStepsWhileWorking = { words, pill: await js(`document.querySelector('[data-testid=sylvie-pill-label]')?.textContent ?? null`) };
    }
    if (!(await t.has(id("sylvie-pill-stop"))) && attempt > 5) break;
    await t.sleep(100);
  }
  checks.sylvieStepsShowWhileSheWorks = sawWorking && /Working on|Thinking/.test(results.sylvieStepsWhileWorking?.pill ?? "");
  await until(async () => (await t.count(ending(":step-example"))) === 1 && !(await t.has(id("sylvie-pill-stop"))), 100);
  await t.sleep(900);
  await wake();
  const stepKeys = ["forces", "resolve", "example"];
  const stepBoxes = await Promise.all(stepKeys.map((name) => t.rect(ending(`:step-${name}`))));
  const stepKey = await js(`document.querySelector(${JSON.stringify(ending(":step-forces"))})?.dataset.testid.slice(19) ?? null`);
  const askedBox = stepKey ? await t.rect(`[data-testid="sylvie-canvas-card-${Number(stepKey.split(":")[0]) - 1}:q"]`) : null;
  results.sylvieSteps = { stepKey, asked: askedBox, steps: stepBoxes };
  checks.sylvieStepsSavedUnderTheReply = !!stepKey && /^\d+:step-forces$/.test(stepKey);
  checks.sylvieStepsHangInAColumnUnderTheQuestion = !!askedBox && stepBoxes.every((box) => !!box && Math.abs(box.x - askedBox.x) <= 1)
    && stepBoxes.every((box, index) => box.y > (index ? stepBoxes[index - 1].y + stepBoxes[index - 1].height : askedBox.y + askedBox.height));
  const statusWords = await js(`${JSON.stringify(stepKeys)}.map((name) => document.querySelector('[data-testid=sylvie-step-status-' + name + ']')?.textContent ?? null)`);
  results.sylvieStepWords = statusWords;
  checks.sylvieStepsSayHowTheyWent = JSON.stringify(statusWords) === JSON.stringify(["Done", "Done", "Didn't work"]) && (await cardText("The example would not load"));
  checks.sylvieStepBranchesRunDownTheColumn = await js(`[...document.querySelectorAll('[data-testid^=sylvie-branch] svg line')].filter((line) => line.getAttribute('x1') === line.getAttribute('x2')).length >= 3`);
  const allNow = await cards();
  checks.sylvieStepsDoNotOverlap = !allNow.some((/** @type {any} */ a, /** @type {number} */ i) => allNow.some((/** @type {any} */ b, /** @type {number} */ j) => i < j && a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1));
  await bringIntoView(id("sylvie-step-retry-example"));
  await wake();
  await t.shot("sylvie-canvas-dark-steps");
  // Try again asks her for that step again, in the same conversation.
  const cardsBeforeRetry = await t.count(CARD);
  await t.clickOn(id("sylvie-step-retry-example"));
  checks.sylvieStepTryAgainAsksAgain = (await until(() => cardText("Retry the step Fetch a worked example"), 60)) && (await until(async () => !(await t.has(id("sylvie-pill-stop"))) && (await cardText("worked this time")), 100));
  results.sylvieRetryCards = { before: cardsBeforeRetry, after: await t.count(CARD) };

  // A question, answered with a tap: it is sent as her question's answer, and stays under the question.
  await ask("Ask me which exam board I'm on");
  checks.sylvieQuestionCardOffersChoices = await until(async () => (await t.has(id("sylvie-ask-board"))) && (await t.has(id("sylvie-ask-choice-0"))) && !(await t.has(id("sylvie-pill-stop"))), 100);
  checks.sylvieQuestionNotRepeatedAsAnAnswer = !(await js(`[...document.querySelectorAll(${JSON.stringify(CARD)})].some((e) => e.dataset.testid.endsWith(':answer') && e.textContent.includes('Which exam board are you on?'))`));
  await bringIntoView(id("sylvie-ask-board"));
  await wake();
  await t.shot("sylvie-canvas-dark-question");
  await t.clickOn(id("sylvie-ask-choice-0"));
  checks.sylvieTappedAnswerStaysUnderTheQuestion = (await until(async () => (await js(`document.querySelector('[data-testid=sylvie-ask-answer-board]')?.textContent ?? ''`)).includes("AQA"), 60)) && !(await t.has(id("sylvie-ask-choice-0")));
  checks.sylvieTappedAnswerIsSentAsAnAnswer = await until(async () => !(await t.has(id("sylvie-pill-stop"))) && (await cardText("I'll use AQA")), 100);
  await bringIntoView(id("sylvie-ask-board"));
  await wake();
  await t.shot("sylvie-canvas-dark-question-answered");

  // Or in the student's own words, through the ask bar, which says it is taking an answer.
  await ask("Ask me again please");
  await until(async () => (await t.has(id("sylvie-ask-own-words"))) && !(await t.has(id("sylvie-pill-stop"))), 100);
  await bringIntoView(id("sylvie-ask-own-words"));
  await t.clickOn(id("sylvie-ask-own-words"));
  await t.sleep(300);
  const answeringBar = await js(`({ placeholder: document.querySelector('[data-testid=sylvie-ask]')?.getAttribute('placeholder') ?? null, send: document.querySelector('[data-testid=sylvie-ask-send]')?.textContent ?? null, focused: document.activeElement?.getAttribute('data-testid') ?? null })`);
  results.sylvieAnsweringBar = answeringBar;
  checks.sylvieOwnWordsArmsTheAskBar = answeringBar.placeholder === "Your answer…" && answeringBar.send === "Answer" && answeringBar.focused === "sylvie-ask";
  t.contents.insertText("WJEC");
  await t.sleep(150);
  await t.clickOn(id("sylvie-ask-send"));
  checks.sylvieOwnWordsAnswerIsKept = (await until(async () => !(await t.has(id("sylvie-pill-stop"))) && (await cardText("I'll use WJEC")), 100))
    && (await js(`[...document.querySelectorAll('[data-testid=sylvie-ask-answer-board]')].some((e) => e.textContent.includes('WJEC'))`));

  // A restart reads the thread again: her steps, the failed one, and both answered questions are drawn from the stored reply.
  await t.open(`space=workspace&wsZoom=0.8&${dark}`);
  await wake();
  await until(async () => (await t.count(ending(":step-example"))) >= 1, 150);
  await t.sleep(600);
  const redrawn = await js(`({
    steps: [...document.querySelectorAll('[data-testid^=sylvie-step-status-]')].map((e) => e.dataset.testid.slice(19) + ':' + e.textContent),
    answers: [...document.querySelectorAll('[data-testid=sylvie-ask-answer-board]')].map((e) => e.textContent),
    choices: document.querySelectorAll('[data-testid^=sylvie-ask-choice-]').length,
  })`);
  results.sylvieRedrawn = redrawn;
  checks.sylvieRestartRedrawsStepsAndQuestions = ["forces:Done", "resolve:Done", "example:Didn't work"].every((word) => redrawn.steps.includes(word))
    && redrawn.answers.some((/** @type {string} */ text) => text.includes("AQA")) && redrawn.answers.some((/** @type {string} */ text) => text.includes("WJEC")) && redrawn.choices === 0;
  const afterRestart = await cards();
  checks.sylvieStepsAndQuestionsDoNotOverlapAfterRestart = !afterRestart.some((/** @type {any} */ a, /** @type {number} */ i) => afterRestart.some((/** @type {any} */ b, /** @type {number} */ j) => i < j && a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1));
  await bringIntoView(ending(":step-forces"));
  await wake();
  await t.shot("sylvie-canvas-dark-steps-after-restart");

  // The same canvas in light and in a custom accent.
  for (const [name, query] of [["light", "theme=cozy&mode=light"], ["custom", "theme=voxel&mode=dark&accent=edca64&night=1f2e28"]]) {
    await t.open(`space=workspace&wsZoom=0.8&${query}`);
    await wake();
    await until(async () => (await t.count(CARD)) >= 7, 150);
    await t.sleep(400);
    await wake();
    await t.shot(`sylvie-canvas-${name}`);
    // Her steps in this look too: Done in the accent, Didn't work in the critical colour.
    if (await bringIntoView(ending(":step-example"))) { await wake(); await t.shot(`sylvie-canvas-${name}-steps`); }
  }

  // Back to a window: the window returns, the pill and ask bar go.
  await t.open(`space=workspace&${dark}`);
  await wake();
  await until(() => t.has(id("sylvie-to-window")));
  await t.clickOn(id("sylvie-to-window"));
  checks.sylvieCanvasBackToAWindow = (await until(() => t.has(id(`workspace-window-${before.id}`)))) && !(await t.has(id("sylvie-pill"))) && !(await t.has(id("sylvie-ask"))) && (await until(async () => (await sylvieWindow())?.state?.presence === "window", 30));
  // Her window reads the same thread: steps as a short list and her questions with their answers, inline.
  await until(() => t.has(id("sylvie-step-example")), 60);
  const inline = await js(`({ steps: ['forces', 'resolve', 'example'].map((name) => !!document.querySelector('[data-testid=sylvie-step-' + name + ']')), retry: !!document.querySelector('[data-testid=sylvie-step-retry-example]'), questions: document.querySelectorAll('[data-testid=sylvie-question-board]').length, answered: [...document.querySelectorAll('[data-testid=sylvie-question-board]')].map((e) => e.textContent.includes('You answered')), raw: document.body.innerText.includes('sylf-') })`);
  results.sylvieWindowInline = inline;
  checks.sylvieWindowShowsStepsAndQuestionsInline = inline.steps.every(Boolean) && inline.retry && inline.questions >= 2 && inline.answered.every(Boolean) && !inline.raw;
  const inlineStep = await t.rect(id("sylvie-step-example"));
  if (inlineStep) await js(`document.querySelector('[data-testid=sylvie-step-example]').scrollIntoView({ block: 'center' })`);
  await t.sleep(300);
  await t.shot("sylvie-window-dark-steps-inline");
}

/** @param {any} t */
async function canvasGroup(t) {
  const { checks, results } = t;
  await t.fresh("");
  await t.shot("canvas-empty");
  checks.opensWithEmptyCanvas = (await t.has("[data-testid=workspace-canvas]")) && !(await t.has("[data-testid^=workspace-window-]"));
  checks.noPageOverflow = !(await t.overflow());
  const mid = { x: 640, y: 300 };
  const view = await t.js(`({ width: innerWidth, height: innerHeight })`);
  const under = (/** @type {any} */ camera) => ({ x: camera.x + (mid.x - view.width / 2) / camera.zoom, y: camera.y + (mid.y - view.height / 2) / camera.zoom });
  // Dragging empty canvas pans, by exactly what the pointer moved.
  await t.drag(mid, { x: 440, y: 200 });
  let state = await t.settled(900);
  results.afterPan = state?.camera;
  checks.dragPansCanvas = state?.camera.x > 2800 + 150 && state?.camera.y > 1820 + 60;
  // Wheel with two fingers pans, and the page itself does not scroll.
  const before = state.camera;
  for (let i = 0; i < 8; i++) await t.wheel(mid, 40, 20);
  state = await t.settled(400);
  checks.wheelPans = Math.abs(state.camera.x - before.x - 320) < 8 && Math.abs(state.camera.y - before.y - 160) < 8;
  // A pinch arrives as a control wheel, and the point under the pointer stays still.
  const anchorWorld = under(state.camera);
  for (let i = 0; i < 10; i++) await t.wheel(mid, 0, -6, ["control"]);
  state = await t.settled(400);
  results.afterPinch = state.camera;
  const anchorAfter = under(state.camera);
  checks.pinchZooms = state.camera.zoom > 1.1;
  checks.pinchHoldsPoint = Math.hypot(anchorAfter.x - anchorWorld.x, anchorAfter.y - anchorWorld.y) < 2;
  // Bounds: as far as anyone can drag, the camera stops at the world's edge.
  await t.clickOn("[data-testid=canvas-reset]");
  await t.sleep(1400);
  for (let i = 0; i < 40; i++) await t.wheel(mid, -400, -300);
  state = await t.settled(400);
  results.atCorner = state.camera;
  checks.panStopsAtWorldEdge = state.camera.x === view.width / 2 - 120 && state.camera.y === view.height / 2 - 120;
  await t.shot("canvas-world-corner");
  for (let i = 0; i < 40; i++) await t.wheel(mid, 0, 200, ["control"]);
  state = await t.settled(400);
  checks.zoomStopsAtMinimum = state.camera.zoom === 0.2;
  await t.shot("canvas-zoomed-out");
  for (let i = 0; i < 60; i++) await t.wheel(mid, 0, -200, ["control"]);
  state = await t.settled(400);
  checks.zoomStopsAtMaximum = state.camera.zoom === 2;
  await t.shot("canvas-zoomed-in");
  // Controls.
  await t.clickOn("[data-testid=canvas-reset]");
  state = await t.settled(800);
  checks.resetViewReturnsHome = state.camera.x === 2800 && state.camera.y === 1820 && state.camera.zoom === 1;
  await t.clickOn("[data-testid=canvas-fit]");
  state = await t.settled(800);
  checks.fitShowsWholeWorldWhenEmpty = state.camera.zoom < 0.3;
  // The camera survives a reload and a Space change.
  await t.clickOn("[data-testid=canvas-reset]");
  await t.sleep(600);
  await t.drag(mid, { x: 500, y: 240 });
  const saved = (await t.settled(900)).camera;
  await t.open("");
  const restored = await t.workspace();
  checks.cameraSurvivesReload = Math.abs(restored.camera.x - saved.x) < 1 && Math.abs(restored.camera.y - saved.y) < 1;
  await t.shot("canvas-restored");
}

/**
 * Every dot in a square of the screen: how many there are, how much light the median one gives, and the median gap between
 * neighbours. Dots are found by how far a pixel is from the square's corner, which is bare canvas. Light is the fair measure of
 * size: a dot between two pixels covers more of them, more faintly, and gives the same light.
 * @param {Electron.NativeImage} image @param {number} scale
 */
function measureDots(image, scale) {
  const { width, height } = image.getSize();
  const pixels = image.toBitmap();
  const at = (/** @type {number} */ x, /** @type {number} */ y) => (y * width + x) * 4;
  const distance = (/** @type {number} */ index) => Math.abs(pixels[index] - pixels[0]) + Math.abs(pixels[index + 1] - pixels[1]) + Math.abs(pixels[index + 2] - pixels[2]);
  const seen = new Uint8Array(width * height);
  /** @type {{ light: number, x: number, y: number }[]} */
  const dots = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (seen[y * width + x] || distance(at(x, y)) < 6) continue;
    const stack = [[x, y]];
    seen[y * width + x] = 1;
    let area = 0, light = 0, sumX = 0, sumY = 0, clipped = false;
    while (stack.length) {
      const [px, py] = /** @type {number[]} */ (stack.pop());
      area++; light += distance(at(px, py)); sumX += px; sumY += py;
      if (px === 0 || py === 0 || px === width - 1 || py === height - 1) clipped = true;
      for (const [nx, ny] of [[px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]]) {
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen[ny * width + nx] || distance(at(nx, ny)) < 6) continue;
        seen[ny * width + nx] = 1;
        stack.push([nx, ny]);
      }
    }
    if (!clipped) dots.push({ light, x: sumX / area, y: sumY / area });
  }
  const median = (/** @type {number[]} */ list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
  const gaps = dots.flatMap((dot) => dots.filter((other) => other !== dot && Math.abs(other.y - dot.y) < 2 && other.x > dot.x).map((other) => other.x - dot.x).sort((a, b) => a - b).slice(0, 1));
  return { count: dots.length, light: median(dots.map((dot) => dot.light)), spacing: Math.round((median(gaps) / scale) * 10) / 10 };
}

/** @param {any} t */
async function dotsGroup(t) {
  const { checks, results } = t;
  /** @type {Record<string, any>} */
  const sizes = {};
  const scale = await t.js("devicePixelRatio");
  for (const zoom of [0.2, 0.35, 0.5, 0.71, 1, 1.4, 2]) {
    await t.fresh(`wsZoom=${zoom}`);
    await t.sleep(500);
    sizes[zoom] = measureDots(await t.capture(`dots-zoom-${Math.round(zoom * 100)}`, { x: 60, y: 90, width: 240, height: 240 }), scale);
  }
  results.dots = sizes;
  const all = Object.values(sizes);
  const light = all.map((item) => item.light);
  checks.dotsAtEveryZoom = all.every((item) => item.count >= 4);
  // One size at every zoom. Spacing that is not a whole number of pixels shifts the anti-aliasing a little, hence the tolerance.
  checks.dotsKeepOneSize = Math.max(...light) / Math.min(...light) <= 1.12;
  // Spacing follows the zoom (owner, Phase 14): a 28 pt cell times the zoom, doubled only when dots would be closer than 8 pt.
  const expected = (/** @type {number} */ zoom) => { let spacing = 28 * zoom; while (spacing < 8) spacing *= 2; return spacing; };
  results.dotSpacingExpected = Object.fromEntries(Object.keys(sizes).map((zoom) => [zoom, Math.round(expected(Number(zoom)) * 10) / 10]));
  checks.dotSpacingFollowsZoom = Object.entries(sizes).every(([zoom, item]) => Math.abs(item.spacing - expected(Number(zoom))) <= expected(Number(zoom)) * 0.05);
  checks.dotsSpreadWhenZoomingIn = sizes[0.5].spacing < sizes[0.71].spacing && sizes[0.71].spacing < sizes[1].spacing && sizes[1].spacing < sizes[1.4].spacing && sizes[1.4].spacing < sizes[2].spacing;
}

/** @param {any} t */
async function pinchGroup(t) {
  const { checks, results, contents } = t;
  contents.debugger.attach("1.3");
  await contents.debugger.sendCommand("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  const touches = (/** @type {string} */ type, /** @type {{ x: number, y: number }[]} */ points) => contents.debugger.sendCommand("Input.dispatchTouchEvent", { type, touchPoints: points.map((point, id) => ({ x: point.x, y: point.y, id })) });
  const mid = (/** @type {any} */ a, /** @type {any} */ b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  /** Two fingers, one landing just after the other, moving over a few frames. The debugger can only lift them together. */
  const pinch = async (/** @type {any} */ a, /** @type {any} */ b, /** @type {any} */ toA, /** @type {any} */ toB) => {
    await touches("touchStart", [a]);
    await t.sleep(30);
    await touches("touchStart", [a, b]);
    await t.sleep(30);
    const steps = 16;
    for (let step = 1; step <= steps; step++) {
      const part = step / steps;
      await touches("touchMove", [{ x: a.x + (toA.x - a.x) * part, y: a.y + (toA.y - a.y) * part }, { x: b.x + (toB.x - b.x) * part, y: b.y + (toB.y - b.y) * part }]);
      await t.sleep(16);
    }
    await t.sleep(60);
    await touches("touchEnd", []);
    return t.settled(420);
  };
  const view = await t.js(`({ width: innerWidth, height: innerHeight })`);
  const under = (/** @type {any} */ camera, /** @type {any} */ point) => ({ x: camera.x + (point.x - view.width / 2) / camera.zoom, y: camera.y + (point.y - view.height / 2) / camera.zoom });
  const held = (/** @type {any} */ before, /** @type {any} */ after, /** @type {any} */ from, /** @type {any} */ to) => { const a = under(before, from), b = under(after, to); return Math.hypot(a.x - b.x, a.y - b.y) * after.zoom; };
  const first = async () => t.rect("[data-testid^=workspace-window-]");

  /** @type {Record<string, any>} */
  const runs = {};
  const scenario = async (/** @type {string} */ name, /** @type {string} */ query, /** @type {(box: any) => any[]} */ fingers) => {
    await t.fresh(query);
    await t.sleep(400);
    const box = await first();
    const before = (await t.workspace())?.camera ?? { x: 2800, y: 1820, zoom: 1 };
    const opened = (await t.workspace())?.windows?.[0];
    const [a, b, toA, toB] = fingers(box);
    const after = (await pinch(a, b, toA, toB))?.camera ?? before;
    const moved = (await t.workspace())?.windows?.[0];
    runs[name] = { ratio: Math.round((after.zoom / before.zoom) * 1000) / 1000, error: Math.round(held(before, after, mid(a, b), mid(toA, toB)) * 10) / 10, windowMoved: !!opened && (moved?.x !== opened.x || moved?.y !== opened.y), before, after };
    return runs[name];
  };
  const apart = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ from, /** @type {number} */ to) => [{ x: x - from, y }, { x: x + from, y }, { x: x - to, y }, { x: x + to, y }];

  let run = await scenario("emptyIn", "", () => apart(640, 340, 90, 150));
  checks.touchPinchZoomsIn = run.ratio > 1.3 && run.ratio < 1.9;
  checks.touchPinchHoldsPoint = run.error <= 3;
  run = await scenario("emptyOut", "", () => apart(640, 340, 180, 90));
  checks.touchPinchZoomsOut = run.ratio < 0.7;
  checks.touchPinchOutHoldsPoint = run.error <= 3;
  await t.shot("pinch-on-canvas");
  run = await scenario("fingersLift", "", () => [{ x: 540, y: 340 }, { x: 740, y: 340 }, { x: 440, y: 300 }, { x: 840, y: 380 }]);
  checks.pinchEndsWithoutASnap = run.error <= 3;
  run = await scenario("calculatorInside", "wsOpen=calculator", (box) => apart(box.x + box.width / 2, box.y + box.height / 2, 90, 150));
  checks.pinchOverOrdinaryToolZoomsCanvas = run.ratio > 1.3 && run.error <= 3;
  run = await scenario("calculatorEdge", "wsOpen=calculator", (box) => apart(box.x + box.width, box.y + box.height / 2, 90, 150));
  checks.pinchAcrossWindowEdgeZoomsCanvas = run.ratio > 1.3 && run.error <= 3;
  for (const tool of ["notes", "pdfs", "whiteboard"]) {
    run = await scenario(`${tool}Inside`, `wsOpen=${tool}`, (box) => apart(box.x + box.width / 2, box.y + box.height / 2, 60, 120));
    checks[`pinchOn_${tool}_LeavesCanvasStill`] = run.ratio === 1 && run.before.x === run.after.x && run.before.y === run.after.y;
  }
  run = await scenario("notesEdge", "wsOpen=notes", (box) => apart(box.x + box.width, box.y + box.height / 2, 90, 150));
  checks.pinchAcrossNotesEdgeZoomsCanvas = run.ratio > 1.3 && run.error <= 3;
  // A second finger stops a window being dragged, and the window stays where the pinch found it.
  run = await scenario("fromTitleBar", "wsOpen=calculator", (box) => [{ x: box.x + 60, y: box.y + 18 }, { x: box.x + box.width + 160, y: box.y + 18 }, { x: box.x - 40, y: box.y + 18 }, { x: box.x + box.width + 260, y: box.y + 18 }]);
  checks.pinchFromTitleBarZoomsCanvas = run.ratio > 1.2;
  checks.pinchFromTitleBarLeavesWindow = !run.windowMoved;
  results.pinch = runs;
  await contents.debugger.sendCommand("Emulation.setTouchEmulationEnabled", { enabled: false });
  contents.debugger.detach();
}

/** @param {any} t */
async function dockGroup(t) {
  const { checks, results } = t;
  await t.fresh("");
  for (const tool of SHELF_TOOLS) checks[`dockHas_${tool}`] = await t.has(t.dock(tool));
  checks.dockLeavesAudioToTimer = !(await t.has(t.dock("audio")));
  const box = await t.rect("[data-testid=workspace-dock]");
  results.dock = box;
  checks.dockCentered = Math.abs(box.x + box.width / 2 - (await t.js("innerWidth")) / 2) <= 1;
  // Every button in the Command Center shares one centre line.
  results.dockButtonCentres = await t.js(`[...document.querySelectorAll('[data-testid=workspace-dock] [role=button], [data-testid=workspace-dock] button')].map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); })`);
  checks.dockButtonsAligned = Math.max(...results.dockButtonCentres) - Math.min(...results.dockButtonCentres) <= 1;
  await t.clickOn(t.dock("notes"));
  await t.sleep(500);
  let state = await t.workspace();
  checks.dockOpensTool = state.windows.length === 1 && state.windows[0].tool === "notes";
  checks.toolInView = await t.js(`(() => { const r = document.querySelector('[data-testid^=workspace-window-]').getBoundingClientRect(); return r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= document.querySelector('[data-testid=workspace-dock]').getBoundingClientRect().top; })()`);
  await t.clickOn(t.dock("timer"));
  await t.sleep(500);
  await t.clickOn(t.dock("timer"));
  await t.sleep(300);
  state = await t.workspace();
  checks.singleToolNotDoubled = state.windows.filter((/** @type {any} */ w) => w.tool === "timer").length === 1;
  await t.shot("dock-two-tools");
  // Right-click opens the same menu long press does, and a second instance is one choice away.
  await t.clickOn(t.dock("notes"), "right");
  await t.sleep(320);
  checks.dockMenuOpens = await t.js(`!!document.querySelector('[role=menu]')`);
  await t.shot("dock-menu");
  await t.clickOn(`[role=menu] [aria-label="New window"]`);
  await t.sleep(600);
  state = await t.workspace();
  checks.dockMenuOpensNewWindow = state.windows.filter((/** @type {any} */ w) => w.tool === "notes").length === 2;
  // Several instances: a press asks which.
  await t.clickOn(t.dock("notes"));
  await t.sleep(320);
  checks.dockListsInstances = (await t.count("[role=menu] [role=menuitem]")) === 4;
  await t.key("Escape");
  await t.sleep(240);
  await t.clickOn("[data-testid=canvas-zoom]");
  await t.sleep(320);
  checks.zoomMenuOpens = (await t.count("[role=menu] [role=menuitem]")) === 5;
  await t.shot("dock-zoom-menu");
  await t.key("Escape");
  await t.sleep(240);
  checks.closeButtonCloses = await (async () => {
    const before = (await t.workspace()).windows;
    await t.clickOn(`[data-testid=window-close-${before[0].id}]`);
    await t.sleep(400);
    return (await t.workspace()).windows.length === before.length - 1;
  })();
}

/**
 * Where the Command Center rests, and how it rests: small until a pointer is over it, as a dock is. Every place is chosen the way a
 * person chooses it, from the Layout menu, and must survive a restart; a compact window keeps the tools along the bottom.
 * @param {any} t
 */
async function dockPlacesGroup(t) {
  const { checks, results, js } = t;
  const DOCK = "[data-testid=workspace-dock]";
  const LABELS = { bottom: "Bottom, centred", "bottom-left": "Bottom left", "bottom-right": "Bottom right", left: "Left side", right: "Right side" };
  const grown = () => js(`document.querySelector('[data-testid=workspace-dock-frame]')?.dataset.grown ?? null`);
  const away = async () => { t.contents.sendInputEvent({ type: "mouseMove", x: 640, y: 330 }); await t.sleep(1100); };
  // macOS throttles a window it thinks is covered, and then the grow animation never runs: raise it first, as the Sylvie groups do.
  const raise = async () => { const owner = BrowserWindow.fromWebContents(t.contents); owner?.showInactive(); owner?.moveTop(); t.contents.invalidate(); await t.sleep(150); };
  const hover = async () => { await raise(); const at = await t.center(DOCK); t.contents.sendInputEvent({ type: "mouseMove", x: at.x, y: at.y }); await t.sleep(800); };
  const choose = async (/** @type {keyof typeof LABELS} */ place) => {
    await t.clickOn("[data-testid=dock-layout]");
    await t.sleep(360);
    await t.clickOn(`[role=menu] [aria-label="Move the toolbar"]`);
    await t.sleep(360);
    await t.clickOn(`[role=menu] [aria-label="${LABELS[place]}"]`);
    await t.sleep(500);
    await away();
  };
  const round = (/** @type {any} */ box) => box && Object.fromEntries(Object.entries(box).map(([key, value]) => [key, Math.round(/** @type {number} */ (value))]));
  await t.resize(1280, 820);
  await t.fresh("wsOpen=notes&theme=signature&mode=light");
  const view = await js("({ width: innerWidth, height: innerHeight })");
  await away();

  // At rest it is small; under the pointer it grows from the edge it rests on; away again, it settles back.
  const rest = await t.rect(DOCK);
  results.dockRest = round(rest);
  checks.dockRestsSmall = (await grown()) === "no" && rest.height < 52;
  await t.shot("dock-place-bottom-rest");
  await hover();
  const big = await t.rect(DOCK);
  results.dockGrown = round(big);
  checks.dockGrowsUnderPointer = (await grown()) === "yes" && big.height > rest.height * 1.4 && big.width > rest.width * 1.4;
  checks.dockGrowsFromItsEdge = Math.abs(big.y + big.height - (rest.y + rest.height)) <= 1.5;
  await t.shot("dock-place-bottom-hover");
  await away();
  checks.dockSettlesBack = (await grown()) === "no";
  // A menu from the dock keeps it full size, so the menu's anchor does not move away from it.
  await t.clickOn("[data-testid=dock-layout]");
  await t.sleep(360);
  await t.contents.sendInputEvent({ type: "mouseMove", x: 640, y: 330 });
  await t.sleep(1000);
  checks.dockStaysGrownWithItsMenu = (await grown()) === "yes" && (await t.has("[role=menu]"));
  await t.shot("dock-place-menu");
  await t.key("Escape");
  await t.sleep(300);
  await away();

  await choose("bottom-left");
  let box = await t.rect(DOCK);
  results.dockBottomLeft = round(box);
  checks.dockBottomLeft = (await t.workspace()).dock === "bottom-left" && box.x < 40 && view.height - (box.y + box.height) < 40;
  await t.shot("dock-place-bottom-left");

  await choose("bottom-right");
  box = await t.rect(DOCK);
  results.dockBottomRight = round(box);
  checks.dockBottomRight = (await t.workspace()).dock === "bottom-right" && view.width - (box.x + box.width) < 40 && view.height - (box.y + box.height) < 40;
  await t.shot("dock-place-bottom-right");

  await choose("left");
  box = await t.rect(DOCK);
  results.dockLeft = round(box);
  checks.dockLeftStandsUpright = (await t.workspace()).dock === "left" && box.x < 40 && box.height > box.width * 3;
  // Fitting the Workspace keeps every window clear of the tools on the side.
  await t.clickOn("[data-testid=canvas-fit]");
  await t.sleep(700);
  await away();
  const shown = await t.rect("[data-testid^=workspace-window-]");
  const full = await t.rect(DOCK);
  results.dockLeftWindow = round(shown);
  checks.dockLeftKeepsWindowsClear = !!shown && shown.x >= box.x + box.width / 0.66 - 1;
  await hover();
  const leftGrown = await t.rect(DOCK);
  checks.dockLeftGrowsFromTheSide = Math.abs(leftGrown.x - full.x) <= 1.5 && leftGrown.width > full.width * 1.4;
  await t.shot("dock-place-left-hover");
  await away();
  await t.shot("dock-place-left");

  await choose("right");
  box = await t.rect(DOCK);
  results.dockRight = round(box);
  checks.dockRightStandsUpright = (await t.workspace()).dock === "right" && view.width - (box.x + box.width) < 40 && box.height > box.width * 3;
  await t.shot("dock-place-right");

  // On a short window an upright toolbar stays on screen, and its tools scroll.
  await t.resize(1280, 520);
  await t.sleep(600);
  box = await t.rect(DOCK);
  const short = await js("innerHeight");
  results.dockRightShort = round(box);
  checks.dockUprightFitsAShortWindow = !!box && box.y >= 40 && box.y + box.height <= short - 4 && (await js(`(() => { const strip = document.querySelector('[data-testid=dock-tool-strip]'); return strip.scrollHeight > strip.clientHeight + 1; })()`));
  await t.shot("dock-place-right-short");
  await t.resize(1280, 820);
  await t.sleep(600);

  // Remembered through a restart.
  await t.sleep(400);
  await t.open("space=workspace&theme=signature&mode=dark");
  await away();
  box = await t.rect(DOCK);
  checks.dockPlaceSurvivesRestart = (await t.workspace()).dock === "right" && view.width - (box.x + box.width) < 40 && box.height > box.width * 3;
  await t.shot("dock-place-right-dark");

  // A compact window keeps the tools along the bottom, whatever was chosen on a wider one.
  await t.resize(420, 820);
  await t.sleep(600);
  box = await t.rect(DOCK);
  results.dockCompact = round(box);
  checks.dockCompactStaysAtBottom = !!box && box.width > box.height && box.y + box.height > 820 - 140;
  await t.resize(1280, 820);
  await t.sleep(600);

  await choose("bottom");
  box = await t.rect(DOCK);
  checks.dockBackToBottomCentre = (await t.workspace()).dock === "bottom" && Math.abs(box.x + box.width / 2 - view.width / 2) <= 1;
}

/** @param {any} t */
async function toolsGroup(t) {
  const { checks, results } = t;
  for (const tool of TOOL_IDS) {
    await t.fresh(`wsOpen=${tool}`);
    await t.sleep(500);
    const state = await t.workspace();
    const id = state.windows[0]?.id;
    checks[`opens_${tool}`] = !!id && (await t.has(`[data-testid=tool-${id}]`));
    await t.shot(`tool-${tool}`);
  }
  // The Calculator is real: it uses Sylf's own engine.
  await t.fresh("wsOpen=calculator");
  await t.sleep(400);
  for (const label of ["Square root", "2", "5", "Close bracket", "Plus", "3"]) await t.clickOn(`[aria-label="${label}"]`);
  const id = (await t.workspace()).windows[0].id;
  results.calculatorPreview = await t.js(`document.querySelector('[data-testid=calculator-result-${id}]').textContent`);
  checks.calculatorUsesRealEngine = results.calculatorPreview === "8";
  await t.clickOn(`[aria-label="Equals"]`);
  await t.sleep(120);
  checks.calculatorKeepsState = (await t.js(`document.querySelector('[data-testid=calculator-expression-${id}]').textContent`)) === "8";
  // The shelf (Phase 14: over the Notes library) is checked in the notes group, with documents it made itself.
}

/** @param {any} t */
async function framesGroup(t) {
  const { checks, results, js } = t;
  await t.fresh("wsOpen=notes,pdfs,calculator,audio");
  await t.sleep(900);
  const frames = (/** @type {number} */ n) => `window.__frames = new Promise((resolve) => { const stamps = []; let last = performance.now(); const tick = (t) => { stamps.push(t - last); last = t; if (stamps.length < ${n}) requestAnimationFrame(tick); else { const s = stamps.slice(5).sort((a, b) => a - b); resolve({ frames: s.length, p50: +s[s.length >> 1].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), p99: +s[Math.floor(s.length * 0.99)].toFixed(1), max: +s[s.length - 1].toFixed(1) }); } }; requestAnimationFrame(tick); }); true`;
  const mid = { x: 640, y: 90 };
  await js(frames(150));
  for (let i = 0; i < 60; i++) await t.wheel(mid, i % 20 < 10 ? 30 : -30, i % 14 < 7 ? 14 : -14);
  results.panFrames = await js("window.__frames");
  await js(frames(150));
  for (let i = 0; i < 60; i++) await t.wheel(mid, 0, i % 30 < 15 ? 12 : -12, ["control"]);
  results.zoomFrames = await js("window.__frames");
  checks.panHolds60 = results.panFrames.p95 < 25;
  checks.zoomHolds60 = results.zoomFrames.p95 < 25;
  // A window dragged and resized with real input.
  const ids = await t.openIds();
  const bar = await t.center(`[data-testid=window-bar-${ids[0]}]`);
  await js(frames(100));
  await t.drag(bar, { x: bar.x + 260, y: bar.y + 120 }, 80, 16);
  results.dragFrames = await js("window.__frames");
  checks.dragHolds60 = results.dragFrames.p95 < 25;
  await t.sleep(500);
  const se = await t.center("[data-testid=resize-se]");
  await js(frames(100));
  await t.drag(se, { x: se.x + 180, y: se.y + 120 }, 80, 16);
  results.resizeFrames = await js("window.__frames");
  checks.resizeHolds60 = results.resizeFrames.p95 < 25;
  // The most a Workspace can hold, in view and with everything open.
  await t.fresh(`wsOpen=${Array(16).fill("calculator").join(",")}&wsZoom=0.5`);
  await t.sleep(1600);
  results.fullWorkspace = { nodes: await js("document.querySelectorAll('*').length"), mounted: await t.count("[data-testid^=tool-]") };
  await js(frames(150));
  for (let i = 0; i < 60; i++) await t.wheel(mid, i % 20 < 10 ? 30 : -30, 0);
  results.fullPanFrames = await js("window.__frames");
  checks.fullWorkspacePanHolds60 = results.fullPanFrames.p95 < 25;
  checks.mountedContentStaysInBudget = results.fullWorkspace.mounted <= 11;
  // Entering a busy Workspace, from a click to the first window on screen.
  await t.fresh("space=workspace&wsOpen=notes,pdfs,calculator,sylvie,audio,timer");
  await t.sleep(900);
  /** @type {number[]} */
  const entry = [];
  for (let i = 0; i < 5; i++) {
    await js(`document.querySelector('[data-testid=spaces-icon]').click(); true`);
    await t.sleep(200);
    await js(`document.querySelector('[data-testid=spaces-tabs] [role=tab][aria-label=Home]').click(); true`);
    await t.sleep(600);
    await js(`document.querySelector('[data-testid=spaces-icon]').click(); true`);
    await t.sleep(200);
    await js(`window.__entered = new Promise((resolve) => { const started = performance.now(); document.querySelector('[data-testid=spaces-tabs] [role=tab][aria-label=Workspace]').click(); const look = () => { if (document.querySelector('[data-testid^=workspace-window-]')) resolve(performance.now() - started); else requestAnimationFrame(look); }; look(); }); true`);
    entry.push(+Number(await js("window.__entered")).toFixed(1));
    await t.sleep(700);
  }
  results.enterMs = entry;
  checks.entersUnder300ms = [...entry].sort((a, b) => a - b)[2] < 300;
  const metrics = app.getAppMetrics();
  results.memory = { processes: metrics.length, workingSetMb: Math.round(metrics.reduce((sum, metric) => sum + metric.memory.workingSetSize, 0) / 1024), rendererMb: Math.round((metrics.find((metric) => metric.type === "Tab")?.memory.workingSetSize ?? 0) / 1024) };
}

/** @param {any} t */
async function sizesGroup(t) {
  const { checks } = t;
  for (const size of WINDOWS) {
    await t.resize(size.width, size.height);
    await t.fresh("wsOpen=notes,calculator");
    await t.sleep(700);
    await t.shot(`size-${size.name}`);
    checks[`noOverflow_${size.name}`] = !(await t.overflow());
    const dock = await t.rect("[data-testid=workspace-dock]");
    checks[`dockFits_${size.name}`] = dock.x >= 0 && dock.x + dock.width <= size.width + 1 && dock.y + dock.height <= size.height;
  }
  await t.resize(1280, 820);
}

/** @param {any} t */
async function themesGroup(t) {
  const { checks } = t;
  for (const theme of THEMES) for (const mode of ["light", "dark"]) {
    await t.fresh(`wsOpen=notes,calculator,timer&theme=${theme}&mode=${mode}`);
    await t.sleep(600);
    await t.shot(`theme-${theme}-${mode}`);
    checks[`renders_${theme}_${mode}`] = (await t.count("[data-testid^=workspace-window-]")) === 3;
  }
  await t.fresh("wsOpen=notes,timer&theme=signature&mode=dark&accent=e5ff00&day=7f8088&night=101010");
  await t.sleep(600);
  await t.shot("theme-custom-colors-dark");
  await t.fresh("wsOpen=notes,timer&theme=cozy&mode=light&accent=ff2d55&day=7f8088&night=101010");
  await t.sleep(600);
  await t.shot("theme-custom-colors-light");
}

/** @param {any} t */
async function retentionGroup(t) {
  const { checks, contents, results, sleep } = t;
  contents.debugger.attach("1.3");
  const measure = async () => {
    await contents.debugger.sendCommand("HeapProfiler.collectGarbage");
    await sleep(300);
    await contents.debugger.sendCommand("HeapProfiler.collectGarbage");
    const counters = await contents.debugger.sendCommand("Memory.getDOMCounters");
    const heap = await contents.debugger.sendCommand("Runtime.getHeapUsage");
    return { nodes: counters.nodes, listeners: counters.jsEventListeners, heapMb: +(heap.usedSize / 1048576).toFixed(2) };
  };
  // Opening and closing windows must give everything back.
  await t.fresh("");
  const windowRound = async () => {
    for (const tool of ["notes", "pdfs", "calculator", "resources"]) { await t.js(`document.querySelector('[data-testid=dock-${tool}]').click(); true`); await sleep(220); }
    for (let left = await t.count("[data-testid^=window-close-]"); left > 0; left--) { await t.js(`document.querySelector('[data-testid^=window-close-]').click(); true`); await sleep(160); }
    await sleep(200);
    return measure();
  };
  const windowSamples = [await measure()];
  for (let i = 0; i < 7; i++) windowSamples.push(await windowRound());
  results.windowRetention = windowSamples;
  // The last thing unmounted can stay referenced until the next change, so samples move between two levels. A higher level
  // later on, or a heap that keeps climbing, is what this looks for.
  const peak = (/** @type {any[]} */ samples) => Math.max(...samples.map((sample) => sample.nodes));
  // The higher level can first show in any of the early rounds (round 1 in November's runs, round 4 on 15 November), so the early
  // peak is taken over four rounds.
  checks.windowsRetainNoNodes = peak(windowSamples.slice(-3)) <= peak(windowSamples.slice(1, 5)) + 40;
  checks.windowsRetainNoHeap = windowSamples.at(-1).heapMb <= windowSamples[3].heapMb + 1.2;
  // Leaving Workspace and coming back must not add up, with four tools open.
  await t.fresh("wsOpen=notes,pdfs,calculator,audio");
  await sleep(900);
  const spaceRound = async () => {
    for (const label of ["Home", "Workspace"]) {
      await t.js(`document.querySelector('[data-testid=spaces-icon]').click(); true`);
      await sleep(180);
      await t.js(`document.querySelector('[data-testid=spaces-tabs] [role=tab][aria-label=' + ${JSON.stringify(label)} + ']').click(); true`);
      await sleep(620);
    }
    return measure();
  };
  const spaceSamples = [await measure()];
  for (let i = 0; i < 6; i++) spaceSamples.push(await spaceRound());
  results.spaceRetention = spaceSamples;
  checks.spaceRetainsNoNodes = spaceSamples.at(-1).nodes <= spaceSamples[2].nodes + 40;
  checks.spaceRetainsNoHeap = spaceSamples.at(-1).heapMb <= spaceSamples[2].heapMb + 1.2;
  contents.debugger.detach();
}

/** @param {any} t */
async function windowsGroup(t) {
  const { checks, results } = t;
  // Two Notes, one PDF and a Calculator, as the brief describes.
  await t.fresh("wsOpen=notes,notes,pdfs,calculator&wsZoom=0.6");
  await t.sleep(900);
  await t.shot("windows-four-tools");
  let state = await t.workspace();
  const [first, second] = state.windows;
  checks.twoInstancesOfOneTool = state.windows.filter((/** @type {any} */ w) => w.tool === "notes").length === 2 && first.id !== second.id;
  const zoom = state.camera.zoom;
  // Moving follows the pointer at any zoom, lands on the grid, and leaves everything else alone.
  await t.clickOn(`[data-testid=window-bar-${first.id}]`);
  await t.sleep(200);
  const bar = await t.center(`[data-testid=window-bar-${first.id}]`);
  await t.drag(bar, { x: bar.x + 140, y: bar.y + 84 });
  await t.sleep(500);
  state = await t.workspace();
  const moved = state.windows.find((/** @type {any} */ w) => w.id === first.id);
  results.moved = { from: [first.x, first.y], to: [moved.x, moved.y], zoom };
  checks.dragMovesWindow = Math.abs(moved.x - first.x - 140 / zoom) <= 28 && Math.abs(moved.y - first.y - 84 / zoom) <= 28;
  checks.dragLandsOnGrid = moved.x % 28 === 0 && moved.y % 28 === 0;
  checks.dragLeavesOthersAlone = state.windows.find((/** @type {any} */ w) => w.id === second.id).x === second.x;
  // Focus raises.
  await t.clickOn(`[data-testid=window-bar-${second.id}]`);
  await t.sleep(240);
  state = await t.workspace();
  checks.pressFocuses = state.focused === second.id;
  checks.focusRaises = state.windows.find((/** @type {any} */ w) => w.id === second.id).z === Math.max(...state.windows.map((/** @type {any} */ w) => w.z));
  // Pressing inside a tool focuses too, and the press still reaches the tool.
  const calculator = state.windows.find((/** @type {any} */ w) => w.tool === "calculator");
  await t.clickOn(`[data-testid=workspace-window-${calculator.id}] [aria-label="7"]`);
  await t.sleep(240);
  state = await t.workspace();
  checks.pressInsideFocusesAndActs = state.focused === calculator.id && state.windows.find((/** @type {any} */ w) => w.id === calculator.id).state.expression === "7";
  // Resizing from a corner, and limits hold.
  const before = state.windows.find((/** @type {any} */ w) => w.id === calculator.id);
  const se = await t.center("[data-testid=resize-se]");
  await t.drag(se, { x: se.x + 84, y: se.y + 56 });
  await t.sleep(700);
  state = await t.workspace();
  const grown = state.windows.find((/** @type {any} */ w) => w.id === calculator.id);
  results.resized = { from: [before.width, before.height], to: [grown.width, grown.height] };
  checks.cornerResizes = grown.width > before.width && grown.height > before.height && grown.x === before.x;
  const nw = await t.center("[data-testid=resize-nw]");
  await t.drag(nw, { x: nw.x + 400, y: nw.y + 400 });
  await t.sleep(700);
  state = await t.workspace();
  const shrunk = state.windows.find((/** @type {any} */ w) => w.id === calculator.id);
  checks.resizeStopsAtToolMinimum = shrunk.width === 280 && shrunk.height === 420;
  checks.leadingEdgeResizeHoldsFarEdge = Math.abs(shrunk.x + shrunk.width - (grown.x + grown.width)) <= 28;
  await t.shot("windows-after-resize");
  // A camera move does not touch a window.
  const positions = JSON.stringify(state.windows.map((/** @type {any} */ w) => [w.x, w.y, w.width, w.height]));
  for (let i = 0; i < 10; i++) await t.wheel({ x: 640, y: 80 }, 30, 10);
  await t.wheel({ x: 640, y: 80 }, 0, -40, ["control"]);
  state = await t.settled(300);
  checks.cameraLeavesWindowsAlone = JSON.stringify(state.windows.map((/** @type {any} */ w) => [w.x, w.y, w.width, w.height])) === positions;
  // Minimize, and restore in the same place.
  const target = state.windows.find((/** @type {any} */ w) => w.tool === "pdfs");
  await t.clickOn(`[data-testid=window-minimize-${target.id}]`);
  await t.sleep(500);
  state = await t.workspace();
  checks.minimizeKeepsWindow = state.windows.find((/** @type {any} */ w) => w.id === target.id).minimized === true;
  checks.minimizedShowsChip = await t.has(`[data-testid=minimized-${target.id}]`);
  checks.minimizedLeavesTabOrder = await t.js(`getComputedStyle(document.querySelector('[data-testid=workspace-window-${target.id}]')).visibility === 'hidden'`);
  await t.shot("windows-minimized-chip");
  await t.clickOn(`[data-testid=minimized-${target.id}]`);
  await t.sleep(700);
  state = await t.workspace();
  const back = state.windows.find((/** @type {any} */ w) => w.id === target.id);
  checks.restoreKeepsPlace = !back.minimized && back.x === target.x && back.y === target.y && state.focused === target.id;
  // Instances keep their own state.
  await t.fresh("wsOpen=calculator,calculator");
  await t.sleep(600);
  const [a, b] = (await t.workspace()).windows;
  await t.clickOn(`[data-testid=workspace-window-${a.id}] [aria-label="4"]`);
  await t.clickOn(`[data-testid=workspace-window-${b.id}] [aria-label="9"]`);
  await t.sleep(240);
  state = await t.workspace();
  checks.instancesAreIndependent = state.windows[0].state.expression === "4" && state.windows[1].state.expression === "9";
  // A wheel over a scrolling tool belongs to the tool.
  await t.fresh("wsOpen=notes");
  await t.sleep(500);
  const notes = (await t.workspace()).windows[0];
  const inside = await t.center(`[data-testid=tool-${notes.id}]`);
  const scrollerY = () => t.js(`(() => { const nodes = [...document.querySelectorAll('[data-testid=tool-${notes.id}] *')].filter((n) => getComputedStyle(n).overflowY === 'auto' || getComputedStyle(n).overflowY === 'scroll'); return nodes.map((n) => n.scrollHeight > n.clientHeight + 1); })()`);
  results.scrollers = await scrollerY();
  await t.wheel(inside, 0, 30);
  await t.sleep(300);
  checks.stageNeverScrolls = await t.js(`(() => { const s = document.querySelector('[data-testid=workspace-canvas]'); return s.scrollLeft === 0 && s.scrollTop === 0; })()`);
  // Moving to the world's edge stops there.
  const edgeBar = await t.center(`[data-testid=window-bar-${notes.id}]`);
  await t.drag(edgeBar, { x: 8, y: 8 });
  await t.sleep(400);
  checks.dragStaysInWorld = (await t.workspace()).windows[0].x >= 0;
}

/** @param {any} t */
async function layoutsGroup(t) {
  const { checks, results } = t;
  await t.fresh("wsOpen=notes,pdfs,calculator");
  await t.sleep(700);
  const start = await t.workspace();
  const choose = async (/** @type {string} */ label) => {
    if (await t.has("[data-testid=dock-reveal]")) { await t.clickOn("[data-testid=dock-reveal]"); await t.sleep(420); }
    await t.clickOn("[data-testid=dock-layout]");
    await t.sleep(320);
    await t.clickOn(`[role=menu] [aria-label="${label}"]`);
    await t.sleep(900);
  };
  await t.clickOn("[data-testid=dock-layout]");
  await t.sleep(320);
  await t.shot("layouts-menu");
  await t.key("Escape");
  await t.sleep(240);
  await choose("Single window");
  let state = await t.workspace();
  checks.focusFillsWithOneTool = state.layout === "focus" && state.windows.filter((/** @type {any} */ w) => !w.minimized).length === 1;
  checks.focusClosesNothing = state.windows.length === 3;
  checks.focusIsAt100Percent = state.camera.zoom === 1;
  checks.focusTucksCommandCenter = await t.has("[data-testid=dock-reveal]");
  await t.shot("layouts-focus");
  await t.clickOn("[data-testid=dock-reveal]");
  await t.sleep(500);
  checks.handleBringsCommandCenterBack = !(await t.has("[data-testid=dock-reveal]"));
  await t.shot("layouts-focus-revealed");
  await t.sleep(200);
  await choose("Split screen");
  state = await t.workspace();
  const split = state.windows.filter((/** @type {any} */ w) => !w.minimized).sort((/** @type {any} */ a, /** @type {any} */ b) => a.x - b.x);
  checks.splitPlacesTwoSideBySide = state.layout === "split" && split.length === 2 && split[0].x + split[0].width + 28 === split[1].x && split[0].y === split[1].y;
  const shown = () => t.js(`[...document.querySelectorAll('[data-testid^=workspace-window-]:not([aria-hidden=true])')].map((e) => e.getBoundingClientRect().toJSON())`);
  const [left, right] = (await shown()).sort((/** @type {DOMRect} */ a, /** @type {DOMRect} */ b) => a.left - b.left);
  checks.splitUsesLandscapeWidth = Math.abs(left.left) <= 1 && Math.abs(left.right - right.left) <= 1 && Math.abs(right.right - await t.js("innerWidth")) <= 1;
  await t.shot("layouts-split");
  await t.resize(744, 870);
  await t.sleep(450);
  const [top, bottom] = (await shown()).sort((/** @type {DOMRect} */ a, /** @type {DOMRect} */ b) => a.top - b.top);
  checks.splitUsesPortraitWidth = Math.abs(top.bottom - bottom.top) <= 1 && Math.abs(top.width - 744) <= 1 && Math.abs(bottom.width - 744) <= 1;
  await t.shot("layouts-split-portrait");
  await t.resize(1280, 820);
  await choose("Assistant");
  state = await t.workspace();
  const pair = state.windows.filter((/** @type {any} */ w) => !w.minimized).sort((/** @type {any} */ a, /** @type {any} */ b) => a.x - b.x);
  results.assistant = pair.map((/** @type {any} */ w) => [w.tool, w.width]);
  checks.assistantPutsSylvieBeside = state.layout === "assistant" && pair[1].tool === "sylvie" && pair[0].width > pair[1].width;
  await t.shot("layouts-assistant");
  await choose("Canvas");
  state = await t.workspace();
  const before = start.windows.map((/** @type {any} */ w) => [w.id, w.x, w.y, w.width, w.height, w.minimized]);
  checks.backRestoresArrangement = before.every((/** @type {any} */ item) => state.windows.some((/** @type {any} */ w) => JSON.stringify([w.id, w.x, w.y, w.width, w.height, w.minimized]) === JSON.stringify(item)));
  checks.backReturnsCamera = Math.abs(state.camera.x - start.camera.x) < 1;
  // A hand adjustment makes the arrangement the person's own.
  await choose("Split screen");
  const id = (await t.openIds())[0];
  const bar = await t.center(`[data-testid=window-bar-${id}]`);
  await t.drag(bar, { x: bar.x + 56, y: bar.y + 28 });
  await t.sleep(500);
  state = await t.workspace();
  checks.adjustmentBecomesFree = state.layout === "free" && state.saved === null;
}

/** @param {any} t */
async function restoreGroup(t) {
  const { checks } = t;
  await t.fresh("wsOpen=notes,pdfs,calculator,timer");
  await t.sleep(800);
  let state = await t.workspace();
  const pdf = state.windows.find((/** @type {any} */ w) => w.tool === "pdfs");
  const calculator = state.windows.find((/** @type {any} */ w) => w.tool === "calculator");
  await t.clickOn(`[data-testid=workspace-window-${calculator.id}] [aria-label="6"]`);
  await t.clickOn(`[data-testid=window-minimize-${pdf.id}]`);
  await t.sleep(300);
  await t.wheel({ x: 640, y: 80 }, 40, 12);
  await t.wheel({ x: 640, y: 80 }, 0, 20, ["control"]);
  const saved = await t.settled(500);
  const fingerprint = (/** @type {any} */ value) => JSON.stringify({ camera: value.camera, focused: value.focused, windows: value.windows.map((/** @type {any} */ w) => [w.id, w.tool, w.x, w.y, w.width, w.height, w.minimized, w.state]) });
  await t.open("");
  await t.sleep(500);
  state = await t.workspace();
  checks.layoutSurvivesRestart = fingerprint(state) === fingerprint(saved);
  checks.restoredWindowsAreOnScreen = (await t.count("[data-testid^=workspace-window-]")) === 4;
  checks.restoredToolStateShows = (await t.js(`document.querySelector('[data-testid=calculator-expression-${calculator.id}]')?.textContent`)) === "6";
  await t.shot("restore-after-restart");
  // Leaving for Home and coming back.
  for (const label of ["Home", "Workspace"]) {
    await t.clickOn("[data-testid=spaces-icon]");
    await t.sleep(420);
    await t.clickOn(`[data-testid=spaces-tabs] [role=tab][aria-label=${label}]`);
    await t.sleep(700);
  }
  state = await t.workspace();
  checks.layoutSurvivesSpaceChange = fingerprint(state) === fingerprint(saved);
  // A corrupt or partly unreadable record never stops the app.
  await t.plant(JSON.stringify({ version: 1, activeSpace: "workspace", returnSpace: "home", snapshots: { workspace: { version: 1, camera: { x: "a" }, windows: [{ id: "ok", tool: "notes", x: 280, y: 280, width: 560, height: 560 }, { id: "bad", tool: "nothing" }, 7] } } }));
  await t.open("");
  await t.sleep(500);
  checks.badWindowDroppedOthersKept = (await t.count("[data-testid^=workspace-window-]")) === 1;
  await t.plant(JSON.stringify({ version: 1, activeSpace: "workspace", returnSpace: "home", snapshots: { workspace: "not a workspace" } }));
  await t.open("");
  await t.sleep(400);
  checks.corruptWorkspaceOpensEmpty = await t.has("[data-testid=workspace-surface]");
}

/** @param {any} t */
async function lifecycleGroup(t) {
  const { checks, results } = t;
  const stateOf = (/** @type {string} */ id) => t.js(`document.querySelector('[data-testid=tool-${id}]')?.getAttribute('data-lifecycle') ?? null`);
  await t.fresh("wsZoom=0.5&wsOpen=notes,calculator,timer,sylvie,audio&session=clear&sessionLength=25");
  await t.sleep(1000);
  const state = await t.workspace();
  const ids = state.windows.map((/** @type {any} */ w) => w.id);
  // Minimizing stills a tool and keeps it warm.
  const timer = state.windows.find((/** @type {any} */ w) => w.tool === "timer");
  await t.clickOn(`[data-testid=workspace-window-${timer.id}] [data-testid=timer-begin]`);
  await t.sleep(1200);
  const left = () => t.js(`document.querySelector('[data-testid=tool-${timer.id}] [data-testid=timer-clock]')?.textContent`);
  results.timerRunning = await left();
  await t.clickOn(`[data-testid=window-minimize-${timer.id}]`);
  await t.sleep(600);
  checks.minimizedToolIsBackground = (await stateOf(timer.id)) === "background";
  // Going far away suspends what is past the budget, and the frames stay.
  const fullState = await t.workspace();
  await t.open("space=workspace&wsZoom=0.3");
  await t.sleep(900);
  const mounted = await t.count("[data-testid^=tool-]");
  results.overviewMounted = mounted;
  checks.overviewReleasesContent = mounted <= 3;
  checks.framesRemainInOverview = (await t.count("[data-testid^=workspace-window-]")) === ids.length;
  await t.shot("lifecycle-overview");
  // A press on a far window goes there, and its tool comes back.
  const open = fullState.windows.find((/** @type {any} */ w) => !w.minimized && w.tool === "calculator");
  await t.clickOn(`[data-testid=workspace-window-${open.id}] [aria-label^="Go to"]`);
  await t.sleep(1000);
  const after = await t.workspace();
  checks.overviewPressFrames = after.focused === open.id && after.camera.zoom === 1;
  checks.toolReturnsAfterOverview = (await stateOf(open.id)) === "active";
  await t.shot("lifecycle-back-from-overview");
  // Suspension loses nothing: the Timer is a view of the one session, whose time comes from its snapshot.
  await t.clickOn(`[data-testid=minimized-${timer.id}]`);
  await t.sleep(1000);
  results.timerAfter = await left();
  const seconds = (/** @type {string | null} */ text) => { const m = /(\d+):(\d+)/.exec(text ?? ""); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };
  checks.timerKeptTimeWhileAway = seconds(results.timerAfter) < seconds(results.timerRunning) - 2;
  // A hidden tool does nothing on a clock.
  await t.clickOn(`[data-testid=window-minimize-${timer.id}]`);
  await t.sleep(500);
  await t.js(`window.__writes = 0; const set = Storage.prototype.setItem; Storage.prototype.setItem = function (...args) { window.__writes++; return set.apply(this, args); }; true`);
  const nodesBefore = await t.js(`document.querySelector('[data-testid=tool-${timer.id}]')?.textContent ?? ''`);
  await t.sleep(2200);
  checks.hiddenTimerRendersNothing = (await t.js(`document.querySelector('[data-testid=tool-${timer.id}]')?.textContent ?? ''`)) === nodesBefore;
  checks.idleWorkspaceWritesNothing = (await t.js("window.__writes")) === 0;
  await t.open("space=workspace&session=clear");
}

/** @param {any} t */
async function keysGroup(t) {
  const { checks } = t;
  await t.fresh("");
  await t.key("1", ["alt"]);
  await t.sleep(400);
  let state = await t.workspace();
  checks.altDigitOpensTool = state?.windows?.[0]?.tool === "notes";
  await t.key("8", ["alt"]);
  await t.sleep(400);
  await t.key("]", ["alt"]);
  await t.sleep(240);
  state = await t.workspace();
  checks.altBracketCycles = state.focused === state.windows[0].id;
  await t.key("m", ["alt"]);
  await t.sleep(300);
  state = await t.workspace();
  checks.altMMinimizes = state.windows[0].minimized === true;
  await t.key("w", ["alt"]);
  await t.sleep(300);
  state = await t.workspace();
  checks.altWCloses = state.windows.length === 1;
  await t.key("f", ["alt"]);
  await t.sleep(700);
  state = await t.workspace();
  checks.altFFocus = state.layout === "focus";
  await t.key("Escape");
  await t.sleep(700);
  state = await t.workspace();
  checks.escapeLeavesFocus = state.layout === "free";
  await t.key("k", ["cmd"]);
  await t.sleep(420);
  checks.commandKOpensPalette = await t.has("[data-testid=command-palette]");
  await t.shot("keys-command-palette");
  for (const letter of ["t", "i", "m"]) await t.key(letter);
  await t.sleep(160);
  // Since the Timer and Focus Space merge, Home's Focus page is also called Timer, so "tim" matches it first: step to the Workspace tool.
  for (let step = 0; step < 6 && !(await t.js(`document.querySelector('[data-testid="palette-tool:timer"]')?.getAttribute('aria-selected') === 'true' || !!document.querySelector('[data-testid="palette-tool:timer"][aria-checked="true"]') || !!document.querySelector('[data-testid="palette-tool:timer"]')?.matches('[aria-current="true"]')`)); step++) await t.key("Down");
  await t.key("Return");
  await t.sleep(600);
  state = await t.workspace();
  checks.switcherOpensByTyping = state.windows.some((/** @type {any} */ w) => w.tool === "timer");
  // Moving a window from the keyboard.
  const id = state.focused;
  const window = state.windows.find((/** @type {any} */ w) => w.id === id);
  await t.js(`document.querySelector('[data-testid=window-bar-${id}]').focus(); true`);
  await t.key("Right");
  await t.key("Down");
  await t.sleep(200);
  state = await t.workspace();
  const nudged = state.windows.find((/** @type {any} */ w) => w.id === id);
  checks.arrowsMoveWindow = nudged.x === window.x + 28 && nudged.y === window.y + 28;
  await t.key("Right", ["shift"]);
  await t.sleep(200);
  state = await t.workspace();
  checks.shiftArrowsResizeWindow = state.windows.find((/** @type {any} */ w) => w.id === id).width === window.width + 28;
  // Holding the Space bar moves the canvas from anywhere, even over a window.
  await t.js(`document.activeElement?.blur(); true`);
  const point = await t.center(`[data-testid=workspace-window-${id}]`);
  const before = (await t.workspace()).camera;
  t.contents.sendInputEvent({ type: "keyDown", keyCode: "Space" });
  await t.sleep(300);
  checks.spaceShowsHand = await t.has("[data-testid=workspace-hand]");
  await t.drag(point, { x: point.x - 120, y: point.y - 40 });
  t.contents.sendInputEvent({ type: "keyUp", keyCode: "Space" });
  const after = await t.settled(2600);
  checks.spaceDragPansOverWindow = after.camera.x > before.x + 80;
  checks.spaceReleaseEndsHand = !(await t.has("[data-testid=workspace-hand]"));
  // Tabbing to a window out of view brings it into view, without scrolling the stage.
  await t.fresh("wsOpen=notes,calculator");
  await t.sleep(600);
  const list = (await t.workspace()).windows;
  await t.clickOn("[data-testid=canvas-fit]");
  await t.sleep(600);
  await t.key("m", ["alt"]);
  await t.sleep(240);
  await t.key("d", ["alt"]);
  await t.sleep(200);
  await t.js(`document.querySelector('[data-testid=window-bar-${list[0].id}]').scrollIntoView?.(); true`);
  checks.stageIgnoresScrollIntoView = await t.js(`document.querySelector('[data-testid=workspace-canvas]').scrollLeft === 0`);
}

/** @param {any} t */
async function compactGroup(t) {
  const { checks, results } = t;
  await t.resize(1000, 760);
  await t.fresh("wsOpen=notes,calculator");
  await t.sleep(700);
  await t.js(`window.__node = document.querySelector('[data-testid^=workspace-window-]'); true`);
  await t.resize(480, 760);
  await t.sleep(600);
  await t.shot("compact-one-tool");
  const state = await t.workspace();
  const shown = await t.js(`[...document.querySelectorAll('[data-testid^=workspace-window-]')].filter((e) => getComputedStyle(e).visibility !== 'hidden' && e.getAttribute('aria-hidden') !== 'true').map((e) => e.getAttribute('data-testid'))`);
  results.compactShown = shown;
  checks.compactShowsOneTool = shown.length === 1 && shown[0].endsWith(state.focused);
  checks.compactFillsWidth = await t.js(`(() => { const r = document.querySelector('[data-testid=workspace-window-${state.focused}]').getBoundingClientRect(); return r.x >= -1 && Math.round(r.width) === innerWidth; })()`);
  checks.crossingWidthDoesNotRemount = await t.js(`window.__node.isConnected`);
  checks.compactNoOverflow = !(await t.overflow());
  const other = state.windows.find((/** @type {any} */ w) => w.id !== state.focused);
  await t.clickOn(t.dock(other.tool));
  await t.sleep(500);
  checks.dockSwitchesToolInCompact = (await t.workspace()).focused === other.id;
  // Restored with nothing focused, it still shows a tool.
  await t.plant(JSON.stringify({ version: 1, activeSpace: "workspace", returnSpace: "home", snapshots: { workspace: { version: 1, windows: [{ id: "a", tool: "notes", x: 280, y: 280, width: 560, height: 560 }] } } }));
  await t.open("");
  await t.sleep(600);
  checks.compactNeverBlank = (await t.workspace()).focused === "a";
  await t.fresh("wsOpen=notes,calculator");
  await t.sleep(500);
  const compactState = await t.workspace();
  await t.resize(1280, 820);
  await t.sleep(500);
  const back = await t.workspace();
  checks.compactChangesNoWorldPosition = back.windows.every((/** @type {any} */ w) => compactState.windows.some((/** @type {any} */ s) => s.id === w.id && s.x === w.x && s.width === w.width));
  await t.shot("compact-back-to-canvas");
}

/** Runs in the page: the lowest contrast of any visible text on an opaque surface in a window or the Command Center. */
const LOWEST_CONTRAST = `(visible) => {
    const lum = (rgb) => { const c = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const parse = (s) => { const m = /rgba?\\(([^)]+)\\)/.exec(s); if (!m) return null; const p = m[1].split(/[ ,\\/]+/).map(Number); return { rgb: p.slice(0, 3), a: p[3] ?? 1 }; };
    let lowest = 99; let sample = null;
    for (const node of document.querySelectorAll('[data-testid^=workspace-window-] div[dir=auto], [data-testid=workspace-dock] div[dir=auto]')) {
      if (!visible(node) || !node.textContent.trim()) continue;
      const fg = parse(getComputedStyle(node).color);
      let bg = null;
      for (let e = node; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a === 1) { bg = c; break; } }
      if (!fg || !bg) continue;
      const a = lum(fg.rgb); const b = lum(bg.rgb);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < lowest) { lowest = ratio; sample = { text: node.textContent.slice(0, 30), ratio: +ratio.toFixed(2) }; }
    }
    return { lowest: +lowest.toFixed(2), sample };
  }`;

/** @param {any} t */
async function contrastGroup(t) {
  const { checks, results, js } = t;
  const visible = "(e) => { const s = getComputedStyle(e); return s.visibility !== 'hidden' && !e.closest('[aria-hidden=true]'); }";
  /** @type {Record<string, any>} */
  const lowest = {};
  const CUSTOM = { "custom-dark": "theme=signature&mode=dark&accent=e5ff00&day=7f8088&night=101010", "custom-light": "theme=cozy&mode=light&accent=ff2d55&day=7f8088&night=101010" };
  const pairs = [...THEMES.flatMap((theme) => ["light", "dark"].map((mode) => [`${theme}-${mode}`, `theme=${theme}&mode=${mode}`])), ...Object.entries(CUSTOM)];
  for (const [name, query] of pairs) {
    await t.fresh(`wsOpen=notes,calculator,timer,sylvie,audio,resources&wsZoom=0.5&${query}`);
    await t.sleep(1400);
    lowest[name] = await js(`(${LOWEST_CONTRAST})(${visible})`);
    checks[`contrast_${name}`] = lowest[name].lowest >= 4.5;
  }
  results.contrast = lowest;
}

/** @param {any} t */
async function accessibilityGroup(t) {
  const { checks, results, js } = t;
  await t.fresh("wsOpen=notes,calculator,timer,sylvie,audio,resources&wsZoom=0.5&theme=signature&mode=dark");
  await t.sleep(1400);
  const min = (await t.workspace()).windows[0];
  await t.clickOn(`[data-testid=window-minimize-${min.id}]`);
  await t.sleep(500);
  const audit = await js(`(() => {
    const lowestContrast = ${LOWEST_CONTRAST};
    const visible = (e) => { const s = getComputedStyle(e); return s.visibility !== 'hidden' && !e.closest('[aria-hidden=true]'); };
    const controls = [...document.querySelectorAll('button,[role=button],[role=tab],[role=switch],[role=checkbox],[role=slider],[role=menuitem],input')].filter(visible);
    const unnamed = controls.filter((e) => !(e.getAttribute('aria-label') || e.textContent?.trim() || e.getAttribute('placeholder')));
    const { lowest, sample } = lowestContrast(visible);
    return { controls: controls.length, unnamed: unnamed.length, names: unnamed.slice(0, 5).map((e) => e.outerHTML.slice(0, 120)), lowest, sample, hiddenTabbable: [...document.querySelectorAll('[data-testid^=workspace-window-][aria-hidden=true] [tabindex="0"]')].filter((e) => getComputedStyle(e).visibility !== 'hidden').length };
  })()`);
  results.audit = audit;
  checks.everyControlNamed = audit.unnamed === 0;
  checks.textContrastAtLeast45 = audit.lowest >= 4.5;
  checks.minimizedNotTabbable = audit.hiddenTabbable === 0;
  checks.toolbarNamed = await js(`document.querySelector('[role=toolbar]')?.getAttribute('aria-label') === 'Command Center'`);
  checks.windowsNamed = await js(`[...document.querySelectorAll('[data-testid^=workspace-window-]')].every((e) => !!e.getAttribute('aria-label'))`);
  // Reduced motion: everything still works, a drag does not coast, and a window arrives by fading.
  t.contents.debugger.attach("1.3");
  await t.contents.debugger.sendCommand("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await t.fresh("");
  await t.clickOn(t.dock("calculator"));
  await t.sleep(400);
  checks.reducedMotionOpensTool = (await t.count("[data-testid^=workspace-window-]")) === 1;
  const start = await t.center("[data-testid=workspace-surface]");
  await t.drag({ x: 60, y: 160 }, { x: 260, y: 200 }, 4, 8);
  await t.sleep(160);
  const first = (await t.workspace()).camera;
  await t.sleep(700);
  const second = (await t.workspace()).camera;
  results.reducedPan = { first, second, start };
  checks.reducedMotionDoesNotCoast = first.x === second.x && first.x < 2800;
  await t.shot("reduced-motion");
  await t.contents.debugger.sendCommand("Emulation.setEmulatedMedia", { features: [] });
  t.contents.debugger.detach();
}


// Risk R15 on the Mac. The bare probe mounts and unmounts plain elements, and only the JavaScript and DOM side can be seen here.
// Android's native heap is a different allocator and a different renderer, so this can clear the app's own code and nothing more.
/** @param {any} t */
async function probeGroup(t) {
  const { checks, contents, results, sleep } = t;
  contents.debugger.attach("1.3");
  const measure = async () => {
    await contents.debugger.sendCommand("HeapProfiler.collectGarbage");
    await sleep(300);
    await contents.debugger.sendCommand("HeapProfiler.collectGarbage");
    const counters = await contents.debugger.sendCommand("Memory.getDOMCounters");
    const heap = await contents.debugger.sendCommand("Runtime.getHeapUsage");
    return { nodes: counters.nodes, listeners: counters.jsEventListeners, heapMb: +(heap.usedSize / 1048576).toFixed(2), status: await t.js(`document.querySelector('[data-testid=r15-status]')?.textContent ?? null`) };
  };
  for (const scenario of ["views", "text", "pressable"]) {
    await t.open(`r15=${scenario}`);
    await sleep(1500);
    const samples = [await measure()];
    for (let i = 0; i < 6; i++) { await sleep(10000); samples.push(await measure()); }
    results[`probe_${scenario}`] = samples;
    // A sample lands either with the elements mounted or between mounts. Between mounts is the floor, and the floor must hold.
    const floor = (/** @type {any[]} */ list, /** @type {"nodes" | "heapMb"} */ key) => Math.min(...list.map((sample) => sample[key]));
    checks[`probeRetainsNoHeap_${scenario}`] = floor(samples.slice(3), "heapMb") <= floor(samples.slice(0, 3), "heapMb") + 1;
    checks[`probeRetainsNoNodes_${scenario}`] = floor(samples.slice(3), "nodes") <= floor(samples.slice(0, 3), "nodes") + 50;
  }
  contents.debugger.detach();
}

// Phase 6's scrolling question, as far as a Mac can take it: the same scroll on each Home page and the Showcase, with the CPU
// throttled to about a tablet's speed, and with a count of what each scroll makes React render.
/** @param {any} t */
async function homeScrollGroup(t) {
  const { contents, js, results, sleep } = t;
  contents.debugger.attach("1.3");
  await contents.debugger.sendCommand("Emulation.setCPUThrottlingRate", { rate: 6 });
  const frames = (/** @type {number} */ n) => `window.__frames = new Promise((resolve) => { const stamps = []; let last = performance.now(); const tick = (t) => { stamps.push(t - last); last = t; if (stamps.length < ${n}) requestAnimationFrame(tick); else { const s = stamps.slice(5).sort((a, b) => a - b); resolve({ frames: s.length, p50: +s[s.length >> 1].toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), max: +s[s.length - 1].toFixed(1), over20: s.filter((v) => v > 20).length }); } }; requestAnimationFrame(tick); }); true`;
  const scroller = (/** @type {string} */ selector) => `(() => { const candidates = [...document.querySelectorAll(${JSON.stringify(selector)})]; return candidates.find((e) => e.scrollHeight > e.clientHeight + 40) ?? null; })()`;
  /** @type {Record<string, any>} */
  const measured = {};
  for (const [name, query, selector] of [["today", "space=home&home=today", "[data-testid=home-scroll-today]"], ["focus", "space=home&home=focus", "[data-testid=home-scroll-focus]"], ["circle", "space=home&home=circle", "[data-testid=home-scroll-circle]"], ["progress", "space=home&home=progress", "[data-testid=home-scroll-progress]"], ["showcase", "chapter=controls", "div"]]) {
    await t.resize(900, 420);
    await t.open(`${query}&theme=signature&mode=dark`);
    await sleep(1200);
    const found = await js(`!!${scroller(selector)}`);
    if (!found) { measured[name] = { valid: false }; continue; }
    await js(`window.__scrollEvents = 0; ${scroller(selector)}.addEventListener('scroll', () => window.__scrollEvents++); true`);
    await js(frames(120));
    await js(`(() => { const e = ${scroller(selector)}; const span = Math.min(800, e.scrollHeight - e.clientHeight); let t = 0; const step = () => { t++; e.scrollTop = span * (0.5 - 0.5 * Math.cos(t / 24)); if (t < 110) requestAnimationFrame(step); }; step(); })(); true`);
    measured[name] = { valid: true, ...(await js("window.__frames")), events: await js("window.__scrollEvents") };
  }
  results.homeScrollThrottled = measured;
  await contents.debugger.sendCommand("Emulation.setCPUThrottlingRate", { rate: 1 });
  contents.debugger.detach();
  await t.resize(1280, 820);
}

// Phase 14: Notes, PDFs, Whiteboard, Resources and saved layouts, driven with real keys and pointers in the export build.
/** @param {any} t */
async function resetNotesLibrary(t) {
  // Spaces and Notes live in separate stores in this disposable test profile.
  await t.plant(null);
  await t.js(`new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('sylf-native-notes');
    request.onsuccess = () => resolve(true);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Previous Notes test page kept the library open.'));
  })`);
}

/**
 * Sylvie's web research on the canvas (Stage 5). The fixture streams two research steps for "research" (as the server does: steps, then
 * searching, the pages found, reading, and a page read or a failure), so this checks: the steps say Searching and Reading while she works;
 * each step's pages sit on a source card to its right, level with it ("cambridgeinternational.org · +2 more", the page she read first,
 * marked Read), and the step's chip counts them; nothing on a source card is an image or fetched (initials only), and a title opens its
 * link only through the app's external path, only when pressed; the step whose page failed says why and offers Try again, which asks her
 * again in the same conversation; a restart draws every source card again from the stored reply; light and a custom accent; and her
 * window lists the same pages under their steps. The fixture's replies are text, not a model, and nothing here reaches the web.
 * @param {any} t
 */
async function sylvieResearchGroup(t) {
  const { checks, results, js } = t;
  const id = (/** @type {string} */ name) => `[data-testid=${JSON.stringify(name)}]`;
  const until = async (/** @type {() => Promise<boolean> | boolean} */ test, tries = 100) => { for (let attempt = 0; attempt < tries; attempt++) { if (await test()) return true; await t.sleep(100); } return false; };
  const wake = async () => {
    const owner = BrowserWindow.fromWebContents(t.contents);
    owner?.showInactive();
    owner?.moveTop();
    t.contents.sendInputEvent({ type: "mouseMove", x: 4, y: 300 });
    t.contents.invalidate();
    await t.sleep(150);
  };
  const CARD = '[data-testid^="sylvie-canvas-card-"]';
  const ending = (/** @type {string} */ suffix) => `${CARD}[data-testid$=${JSON.stringify(suffix)}]`;
  const cardKey = (/** @type {string} */ suffix) => js(`[...document.querySelectorAll(${JSON.stringify(ending(suffix))})].map((e) => e.dataset.testid.slice(19))`);
  const textOf = (/** @type {string} */ selector) => js(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`);
  const cards = () => js(`[...document.querySelectorAll(${JSON.stringify(CARD)})].map((e) => { const r = e.getBoundingClientRect(); return { key: e.dataset.testid.slice(19), x: r.x, y: r.y, width: r.width, height: r.height }; })`);
  const overlapping = (/** @type {any[]} */ list) => list.some((a, i) => list.some((b, j) => i < j && a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1));
  const working = () => t.has(id("sylvie-pill-stop"));
  const bringIntoView = async (/** @type {string} */ selector) => {
    let sign = 1;
    let farthest = Infinity;
    for (let attempt = 0; attempt < 16; attempt++) {
      const box = await t.rect(selector);
      if (!box) return false;
      const dx = box.x + box.width / 2 - 640;
      const dy = box.y + Math.min(box.height, 300) / 2 - 360;
      if (box.x >= 40 && box.x + Math.min(box.width, 420) <= 1240 && box.y >= 90 && box.y + Math.min(box.height, 260) <= 640) return true;
      const distance = Math.hypot(dx, dy);
      if (distance > farthest) sign = -sign;
      farthest = distance;
      await t.wheel({ x: 640, y: 380 }, sign * Math.max(-240, Math.min(240, dx)), sign * Math.max(-240, Math.min(240, dy)));
      await t.sleep(220);
    }
    return false;
  };
  const ask = async (/** @type {string} */ words) => {
    for (let attempt = 0; attempt < 4; attempt++) {
      await t.sleep(attempt ? 400 : 150);
      await t.clickOn(id("sylvie-ask"));
      await t.sleep(100);
      t.contents.insertText(words);
      await t.sleep(150);
      if ((await js(`document.querySelector('[data-testid=sylvie-ask]')?.value ?? ''`)).includes(words)) break;
    }
    await t.clickOn(id("sylvie-ask-send"));
  };
  /** Whether no source card holds an image or a background picture: initials only, nothing fetched. */
  const noPictures = () => js(`[...document.querySelectorAll('[data-testid^=sylvie-source-]')].every((list) => !list.querySelector('img, image, picture, svg image') && [...list.querySelectorAll('*')].every((e) => !/url\\(/.test(getComputedStyle(e).backgroundImage))) && document.querySelectorAll('[data-testid^=sylvie-source-]').length > 0`);
  const dark = "theme=signature&mode=dark";

  // Her research is checked on a conversation of its own, on a clear canvas, whichever groups ran before.
  t.fixture?.clearSylvie?.();
  await t.resize(1280, 820);
  await t.fresh(`wsOpen=sylvie&wsZoom=0.8&${dark}`);
  await wake();
  await until(() => t.has(id("sylvie-to-canvas")));
  await t.clickOn(id("sylvie-to-canvas"));
  await until(() => t.has(id("sylvie-ask")));
  await ask("Please research my further mechanics exam");

  // While she works: the steps say Searching and Reading, and the pages she found appear beside their step before she is done.
  const seen = { searching: false, reading: false, sourceWhileWorking: false, pill: /** @type {string | null} */ (null) };
  for (let attempt = 0; attempt < 160; attempt++) {
    const words = await js(`[...document.querySelectorAll('[data-testid^=sylvie-step-status-]')].map((e) => e.textContent)`);
    if (words.includes("Searching")) { seen.searching = true; seen.pill ??= await js(`document.querySelector('[data-testid=sylvie-pill-label]')?.textContent ?? null`); }
    if (words.includes("Reading")) seen.reading = true;
    if (!seen.sourceWhileWorking && (await working()) && (await t.count(ending(":src-syllabus")))) {
      seen.sourceWhileWorking = true;
      await wake();
      await t.shot("sylvie-research-dark-working");
    }
    if (attempt > 5 && !(await working())) break;
    await t.sleep(100);
  }
  results.sylvieResearchWhileWorking = seen;
  checks.sylvieResearchStepsSaySearchingThenReading = seen.searching && seen.reading && /Working on/.test(seen.pill ?? "");
  checks.sylvieResearchSourcesAppearWhileSheWorks = seen.sourceWhileWorking;
  await until(async () => (await t.count(ending(":src-papers"))) === 1 && !(await working()), 100);
  await t.sleep(900);
  await wake();

  const keys = { syllabus: await cardKey(":src-syllabus"), papers: await cardKey(":src-papers") };
  results.sylvieResearchKeys = keys;
  checks.sylvieResearchSourcesKeptWithTheReply = /^\d+:src-syllabus$/.test(keys.syllabus[0] ?? "") && /^\d+:src-papers$/.test(keys.papers[0] ?? "");
  const boxes = {};
  for (const name of ["syllabus", "papers"]) boxes[name] = { step: await t.rect(ending(`:step-${name}`)), sources: await t.rect(ending(`:src-${name}`)) };
  results.sylvieResearchBoxes = boxes;
  checks.sylvieResearchSourceCardsBesideTheirSteps = Object.values(boxes).every((/** @type {any} */ pair) => !!pair.step && !!pair.sources && pair.sources.x >= pair.step.x + pair.step.width && Math.abs(pair.sources.y - pair.step.y) <= 2);
  const syllabusCard = ending(":src-syllabus");
  const papersCard = ending(":src-papers");
  const shown = { syllabus: await textOf(syllabusCard), papers: await textOf(papersCard), syllabusChip: await textOf(id("sylvie-step-sources-syllabus")), papersChip: await textOf(id("sylvie-step-sources-papers")) };
  results.sylvieResearchText = shown;
  checks.sylvieResearchSourceCardsSayWhereAndWhatWasRead = shown.syllabus.includes("cambridgeinternational.org · +2 more") && shown.syllabus.includes("Cambridge 9231 Further Mathematics syllabus 2026") && shown.syllabus.includes("cambridgeinternational.org · Read")
    && shown.papers.includes("pastpapers.example · +1 more") && !shown.papers.includes("· Read");
  checks.sylvieResearchStepChipsCountPages = shown.syllabusChip === "3 found · 1 read" && shown.papersChip === "2 found";
  checks.sylvieResearchNoPicturesOnSourceCards = await noPictures();
  checks.sylvieResearchNothingOverlaps = !overlapping(await cards());
  checks.sylvieResearchNoTrailerShows = !(await js(`document.body.innerText.includes('sylf-')`));
  // "Show all": every page the step found, the one she read first.
  const listId = `sylvie-source-${keys.syllabus[0]}`;
  await bringIntoView(syllabusCard);
  await t.clickOn(id(`${listId}-more`));
  checks.sylvieResearchShowAllListsEveryPage = await until(async () => (await t.count(`[data-testid^=${JSON.stringify(`${listId}-`)}][role=listitem]`)) === 3, 30);
  await wake();
  await t.shot("sylvie-research-dark-sources");
  // A title opens its link only when pressed, through the app's external path: here the page's window.open is caught, so nothing opens.
  await js(`window.__opened = []; window.__open = window.open; window.open = (...args) => { window.__opened.push(String(args[0])); return null; }; true`);
  const opensBefore = await js(`window.__opened.length`);
  await t.clickOn(`${id(`${listId}-0`)} [role=link]`);
  await t.sleep(300);
  const opened = await js(`window.__opened`);
  await js(`window.open = window.__open; true`);
  results.sylvieResearchOpened = opened;
  checks.sylvieResearchLinkOpensOnlyWhenPressed = opensBefore === 0 && opened.length === 1 && opened[0] === "https://www.cambridgeinternational.org/Images/9231-further-mathematics-syllabus.pdf";

  // The step whose page did not load says why, and Try again asks her for it again.
  const failedWords = { status: await textOf(id("sylvie-step-status-papers")), note: await textOf(ending(":step-papers")) };
  results.sylvieResearchFailed = failedWords;
  checks.sylvieResearchFailedPageIsAFailedStep = failedWords.status === "Didn't work" && failedWords.note.includes("Couldn't read pastpapers.example: took too long") && (await t.has(id("sylvie-step-retry-papers")));
  await bringIntoView(id("sylvie-step-retry-papers"));
  await wake();
  await t.shot("sylvie-research-dark-failed");
  await t.clickOn(id("sylvie-step-retry-papers"));
  checks.sylvieResearchTryAgainAsksAgain = (await until(() => js(`[...document.querySelectorAll(${JSON.stringify(CARD)})].some((e) => e.textContent.includes('Retry the step Past papers'))`), 60))
    && (await until(async () => !(await working()) && (await js(`[...document.querySelectorAll(${JSON.stringify(CARD)})].some((e) => e.textContent.includes('found the papers this time'))`)), 120));
  await t.sleep(900);
  checks.sylvieResearchTryAgainReadsThePage = await until(async () => (await t.count(ending(":src-papers"))) === 2 && (await js(`[...document.querySelectorAll(${JSON.stringify(ending(":src-papers"))})].some((e) => e.innerText.includes('pastpapers.example · Read'))`)), 30);
  checks.sylvieResearchNothingOverlapsAfterTryAgain = !overlapping(await cards());

  // A restart draws every source card again from the stored replies, beside its step.
  await t.open(`space=workspace&wsZoom=0.8&${dark}`);
  await wake();
  await until(async () => (await t.count(ending(":src-papers"))) === 2, 150);
  await t.sleep(700);
  const redrawn = { syllabus: (await cardKey(":src-syllabus")).length, papers: (await cardKey(":src-papers")).length, chips: await js(`[...document.querySelectorAll('[data-testid^=sylvie-step-sources-]')].map((e) => e.textContent)`) };
  results.sylvieResearchRedrawn = redrawn;
  const besideAgain = { step: await t.rect(ending(":step-syllabus")), sources: await t.rect(ending(":src-syllabus")) };
  checks.sylvieResearchRestartRedrawsSources = redrawn.syllabus === 1 && redrawn.papers === 2 && redrawn.chips.includes("3 found · 1 read") && redrawn.chips.includes("2 found · 1 read")
    && !!besideAgain.step && !!besideAgain.sources && besideAgain.sources.x >= besideAgain.step.x + besideAgain.step.width && Math.abs(besideAgain.sources.y - besideAgain.step.y) <= 2;
  checks.sylvieResearchNothingOverlapsAfterRestart = !overlapping(await cards());
  await bringIntoView(syllabusCard);
  await wake();
  await t.shot("sylvie-research-dark-after-restart");

  // Light and a custom accent.
  for (const [name, query] of [["light", "theme=cozy&mode=light"], ["custom", "theme=voxel&mode=dark&accent=edca64&night=1f2e28"]]) {
    await t.open(`space=workspace&wsZoom=0.8&${query}`);
    await wake();
    await until(async () => (await t.count(ending(":src-syllabus"))) === 1, 150);
    await t.sleep(500);
    if (await bringIntoView(syllabusCard)) { await wake(); await t.shot(`sylvie-research-${name}-sources`); }
    checks[`sylvieResearchSourcesIn_${name}`] = (await t.count(ending(":src-syllabus"))) === 1 && (await noPictures());
  }

  // Her window lists the same pages under the steps they were for, with no trailer showing.
  await t.open(`space=workspace&${dark}`);
  await wake();
  await until(() => t.has(id("sylvie-to-window")));
  await t.clickOn(id("sylvie-to-window"));
  await until(() => t.has(id("sylvie-step-pages-syllabus")), 80);
  const inline = await js(`({ pages: document.querySelectorAll('[data-testid=sylvie-step-pages-syllabus]').length, papers: document.querySelectorAll('[data-testid=sylvie-step-pages-papers]').length, read: (document.querySelector('[data-testid=sylvie-step-pages-syllabus]')?.innerText ?? '').includes('cambridgeinternational.org · Read'), raw: document.body.innerText.includes('sylf-') })`);
  results.sylvieResearchWindow = inline;
  checks.sylvieResearchWindowListsPagesUnderSteps = inline.pages >= 1 && inline.papers >= 2 && inline.read && !inline.raw;
  await wake();
  await t.shot("sylvie-research-dark-window");
}

/**
 * Sylvie sees the workspace (Stage 4): with Sylvie on the canvas and a PDF and a calculator open, the strip asks once whether she may see
 * the windows; nothing about them is sent before the student answers; after Yes the strip lists them, a window hidden from her is left out
 * of what is sent, and the PDF's page goes with its words (pdf.js); asking about "question 1" puts her card beside the PDF; her
 * `openWindow` brings the calculator forward and ignores documents that were never shared; "Show Sylvie this page" sends a picture;
 * "Keep as note" makes a note with the card's words; a card for an open note is added to it only on Apply; the answer is remembered after
 * a restart; and No stops anything being sent. The fixture records what each request carried; its replies are text, not a model.
 * @param {any} t
 */
async function sylvieWorkspaceGroup(t) {
  const { checks, results, js, fixture } = t;
  const id = (/** @type {string} */ name) => `[data-testid=${JSON.stringify(name)}]`;
  const until = async (/** @type {() => Promise<boolean> | boolean} */ test, tries = 100) => { for (let attempt = 0; attempt < tries; attempt++) { if (await test()) return true; await t.sleep(100); } return false; };
  const wake = async () => {
    const owner = BrowserWindow.fromWebContents(t.contents);
    owner?.showInactive();
    owner?.moveTop();
    t.contents.sendInputEvent({ type: "mouseMove", x: 4, y: 300 });
    t.contents.invalidate();
    await t.sleep(150);
  };
  const CARD = '[data-testid^="sylvie-canvas-card-"]';
  /** @returns {any[]} */
  const requests = () => fixture?.sylvieRequests ?? [];
  const last = () => requests()[requests().length - 1] ?? null;
  const menuItem = (/** @type {string} */ label) => t.clickOn(`[role^=menuitem][aria-label^=${JSON.stringify(label)}]`);
  const ask = async (/** @type {string} */ words) => {
    const count = requests().length;
    // A menu that just closed hands focus back to what opened it, so the words are typed again until the field has them.
    for (let attempt = 0; attempt < 4; attempt++) {
      await t.sleep(attempt ? 400 : 150);
      await t.clickOn(id("sylvie-ask"));
      await t.sleep(100);
      t.contents.insertText(words);
      await t.sleep(150);
      if ((await js(`document.querySelector('[data-testid=sylvie-ask]')?.value ?? ''`)).includes(words)) break;
    }
    await t.clickOn(id("sylvie-ask-send"));
    await until(() => requests().length > count, 100);
    await until(async () => !(await t.has(id("sylvie-pill-stop"))), 150);
    await t.sleep(500);
    return last();
  };
  const windowOf = async (/** @type {string} */ tool) => (await t.workspace())?.windows?.filter((/** @type {any} */ w) => w.tool === tool).at(-1) ?? null;
  const bringIntoView = async (/** @type {string} */ selector) => {
    let sign = 1;
    let farthest = Infinity;
    for (let attempt = 0; attempt < 16; attempt++) {
      const box = await t.rect(selector);
      if (!box) return false;
      const dx = box.x + box.width / 2 - 640;
      const dy = box.y + Math.min(box.height, 300) / 2 - 360;
      if (box.x >= 40 && box.x + Math.min(box.width, 420) <= 1240 && box.y >= 90 && box.y + Math.min(box.height, 260) <= 640) return true;
      const distance = Math.hypot(dx, dy);
      if (distance > farthest) sign = -sign;
      farthest = distance;
      await t.wheel({ x: 640, y: 380 }, sign * Math.max(-240, Math.min(240, dx)), sign * Math.max(-240, Math.min(240, dy)));
      await t.sleep(220);
    }
    return false;
  };
  const windowText = (/** @type {string} */ windowId) => js(`document.querySelector('[data-testid=workspace-window-${windowId}]')?.innerText ?? ''`);
  const dark = "theme=signature&mode=dark";
  if (!fixture) { checks.sylvieWorkspaceFixture = false; return; }

  await t.resize(1280, 820);
  await t.fresh(`wsOpen=sylvie,calculator&wsZoom=0.6&${dark}`);
  await wake();
  await until(() => t.has(id("sylvie-to-canvas")));
  await t.clickOn(id("sylvie-to-canvas"));
  await until(() => t.has(id("sylvie-ask")));
  await dropStudyPdf(js);
  await until(() => t.has("[data-testid=ink-page]"), 100);
  await t.sleep(900);
  const pdf = await windowOf("pdfs");
  const calc = await windowOf("calculator");
  results.sylvieWorkspaceWindows = { pdf: pdf?.id ?? null, calculator: calc?.id ?? null };
  // Asked once, the first time there is something she could see.
  checks.sylvieWorkspaceAsksBeforeSharing = !!pdf && !!calc && (await until(() => t.has(id("sylvie-consent")), 50));
  await wake();
  await t.shot("sylvie-workspace-dark-consent");

  // Before an answer, nothing about the windows goes with a message.
  const unanswered = await ask("What is this page about?");
  checks.sylvieWorkspaceNothingSentBeforeConsent = unanswered?.surface === "canvas" && unanswered.workspace === null;

  // Yes: the strip lists what she can see now.
  await t.clickOn(id("sylvie-consent-yes"));
  checks.sylvieWorkspaceStripListsWindows = (await until(async () => (await t.has(id(`sylvie-sees-${pdf.id}`))) && (await t.has(id(`sylvie-sees-${calc.id}`))), 30)) && !(await t.has(id("sylvie-consent")));
  results.sylvieWorkspaceStrip = await js(`document.querySelector('[data-testid=sylvie-see-strip]')?.innerText ?? null`);
  await wake();
  await t.shot("sylvie-workspace-dark-strip");

  // The calculator is hidden from her: it is left out of what is sent, and the PDF goes with its page's words.
  await t.clickOn(id(`sylvie-sees-${calc.id}`));
  await t.sleep(300);
  await menuItem("Hide from Sylvie");
  checks.sylvieWorkspaceHideRemovesFromStrip = await until(async () => !(await t.has(id(`sylvie-sees-${calc.id}`))) && (await t.has(id(`sylvie-sees-${pdf.id}`))), 30);
  const cardsBefore = await t.count(CARD);
  const shared = await ask("What does question 1 on this page ask?");
  results.sylvieWorkspaceSent = shared?.workspace ?? null;
  const pdfSent = shared?.workspace?.windows?.find((/** @type {any} */ w) => w.id === pdf.id);
  checks.sylvieWorkspaceSendsThePdfPage = !!pdfSent && pdfSent.tool === "pdfs" && pdfSent.page === 1 && /complex number z/i.test(pdfSent.excerpt ?? "") && typeof pdfSent.documentId === "string";
  checks.sylvieWorkspaceHiddenWindowNotSent = !!shared?.workspace && !shared.workspace.windows.some((/** @type {any} */ w) => w.id === calc.id || w.tool === "calculator") && !shared.workspace.windows.some((/** @type {any} */ w) => w.tool === "sylvie");
  checks.sylvieWorkspaceStaysBounded = !!shared?.workspace && JSON.stringify(shared.workspace).length <= 16_000 && shared.workspace.windows.every((/** @type {any} */ w) => (w.excerpt ?? "").length <= 3_000);

  // Her card about question 1 sits beside the PDF, level with its top, clear of it.
  await until(async () => (await t.count(CARD)) > cardsBefore && (await t.has('[data-testid$=":q1"]')), 60);
  await t.sleep(900);
  const near = await js(`(() => { const c = document.querySelector('[data-testid^="sylvie-canvas-card-"][data-testid$=":q1"]'); const w = document.querySelector('[data-testid=workspace-window-${pdf.id}]'); if (!c || !w) return null; const a = c.getBoundingClientRect(), b = w.getBoundingClientRect(); return { card: { x: a.x, y: a.y, width: a.width, height: a.height }, window: { x: b.x, y: b.y, width: b.width, height: b.height } }; })()`);
  results.sylvieWorkspaceBeside = near;
  // Right beside it (on its right, or on its left when the calculator stands on its right), level with its top.
  const rightGap = near ? near.card.x - (near.window.x + near.window.width) : -1;
  const leftGap = near ? near.window.x - (near.card.x + near.card.width) : -1;
  checks.sylvieWorkspaceCardBesideThePdf = !!near && ((rightGap >= -1 && rightGap <= 120) || (leftGap >= -1 && leftGap <= 120)) && Math.abs(near.card.y - near.window.y) <= 4;
  { const record = (await t.stored())?.snapshots?.sylvieCanvas; const threads = Object.values(record?.threads ?? {}); const thread = /** @type {any} */ (threads.sort((/** @type {any} */ x, /** @type {any} */ y) => y.used - x.used)[0]); results.sylvieWorkspacePlaces = { anchor: thread?.anchor ?? null, cards: thread?.cards ?? null, windows: ((await t.workspace())?.windows ?? []).map((/** @type {any} */ w) => ({ id: w.id, tool: w.tool, x: w.x, y: w.y, width: w.width, height: w.height, minimized: w.minimized })) }; }
  await bringIntoView('[data-testid^="sylvie-canvas-card-"][data-testid$=":q1"]');
  await wake();
  await t.shot("sylvie-workspace-dark-card-beside-pdf");

  // openWindow: the calculator comes forward; the documents that were never shared do not open.
  const beforeOpen = await t.workspace();
  const windowsBefore = beforeOpen?.windows?.length ?? 0;
  await ask("Please open the calculator");
  const after = await t.workspace();
  results.sylvieWorkspaceOpened = { focusedBefore: beforeOpen?.focused ?? null, focused: after?.focused ?? null, windows: after?.windows?.length ?? 0 };
  checks.sylvieWorkspaceOpensAnAllowedWindow = beforeOpen?.focused !== calc.id && after?.focused === calc.id;
  checks.sylvieWorkspaceIgnoresUnsharedDocuments = (after?.windows?.length ?? 0) === windowsBefore;

  // Show Sylvie this page: a picture goes with the next message.
  await t.clickOn(id(`sylvie-sees-${pdf.id}`));
  await t.sleep(300);
  await menuItem("Show Sylvie this page");
  checks.sylvieWorkspaceShowSylvieAttachesThePage = await until(() => t.has(id("sylvie-attachment")), 60);
  await wake();
  await t.shot("sylvie-workspace-dark-picture");
  const picture = await ask("Here is the page");
  results.sylvieWorkspacePicture = picture?.images ?? null;
  checks.sylvieWorkspacePictureIsSent = picture?.images?.length === 1 && /^image\//.test(picture.images[0].type) && picture.images[0].size > 1000 && !(await t.has(id("sylvie-attachment")));

  // Keep as note: her card about question 1 becomes a typed note, opened beside the card, with its words in it.
  const notesBefore = ((await t.workspace())?.windows ?? []).filter((/** @type {any} */ w) => w.tool === "notes").length;
  await bringIntoView('[data-testid^="sylvie-canvas-card-"][data-testid$=":q1"]');
  await t.clickOn('[data-testid^="sylvie-canvas-menu-"][data-testid$=":q1"]');
  await t.sleep(300);
  await menuItem("Keep as note");
  await until(async () => ((await t.workspace())?.windows ?? []).filter((/** @type {any} */ w) => w.tool === "notes").length > notesBefore, 60);
  const kept = await windowOf("notes");
  checks.sylvieWorkspaceKeepAsNoteMakesANote = !!kept && typeof kept.state?.document === "string" && (await until(async () => /perpendicular bisector/i.test(await windowText(kept.id)), 100));
  await wake();
  await t.shot("sylvie-workspace-dark-kept-note");

  // A card for that open note: added to it only when the student presses Apply.
  const forNote = await ask("Add the key idea to my note");
  checks.sylvieWorkspaceSharesTheNote = !!forNote?.workspace?.windows?.some((/** @type {any} */ w) => w.id === kept.id && w.tool === "notes");
  const offered = await until(() => t.has(id("sylvie-note-apply")), 60);
  await bringIntoView(id("sylvie-note-apply"));
  const beforeApply = await windowText(kept.id);
  checks.sylvieWorkspaceNoteOfferWritesNothingYet = offered && !beforeApply.includes("Equidistant points");
  await wake();
  await t.shot("sylvie-workspace-dark-note-offer");
  await t.clickOn(id("sylvie-note-apply"));
  checks.sylvieWorkspaceApplyAddsToTheNote = await until(async () => (await windowText(kept.id)).includes("Equidistant points"), 100);
  checks.sylvieWorkspaceApplyIsDone = await until(async () => !(await t.has(id("sylvie-note-apply"))), 30);
  await wake();
  await t.shot("sylvie-workspace-dark-note-added");

  // The answer is the device's: after a restart the strip lists what she can see, and the calculator is still hidden.
  await t.open(`space=workspace&wsZoom=0.6&${dark}`);
  await wake();
  await until(() => t.has(id("sylvie-ask")), 60);
  checks.sylvieWorkspaceConsentRemembered = (await until(() => t.has(id("sylvie-sees")), 60)) && !(await t.has(id("sylvie-consent"))) && !(await t.has(id(`sylvie-sees-${calc.id}`)));
  // The card added to the note is not offered again: the note already holds its words.
  checks.sylvieWorkspaceAddedStaysAddedAfterRestart = (await until(async () => (await js(`[...document.querySelectorAll('[data-testid^=sylvie-note-added-]')].length`)) > 0, 60)) && !(await t.has(id("sylvie-note-apply")));

  // The same strip in light and in a custom accent.
  for (const [name, query] of [["light", "theme=cozy&mode=light"], ["custom", "theme=voxel&mode=dark&accent=edca64&night=1f2e28"]]) {
    await t.open(`space=workspace&wsZoom=0.6&${query}`);
    await wake();
    await until(() => t.has(id("sylvie-sees")), 60);
    await t.sleep(500);
    await wake();
    await t.shot(`sylvie-workspace-${name}-strip`);
  }

  // No: nothing is sent at all.
  await t.open(`space=workspace&wsZoom=0.6&${dark}`);
  await wake();
  await until(() => t.has(id("sylvie-sees-change")), 60);
  await t.clickOn(id("sylvie-sees-change"));
  await t.sleep(300);
  await menuItem("Stop letting Sylvie see windows");
  checks.sylvieWorkspaceNoSaysSo = await until(() => t.has(id("sylvie-sees-none")), 30);
  const refused = await ask("What is on my screen now?");
  checks.sylvieWorkspaceNothingSentAfterNo = refused?.surface === "canvas" && refused.workspace === null;
  await wake();
  await t.shot("sylvie-workspace-dark-no");
}

/** @param {(code: string) => Promise<any>} js */
function dropStudyPdf(js) {
  return js(`(() => {
    const page = (lines) => { const body = 'BT /F1 22 Tf 60 770 Td (' + lines[0] + ') Tj ET ' + lines.slice(1).map((l, i) => 'BT /F1 13 Tf 60 ' + (720 - i * 26) + ' Td (' + l + ') Tj ET').join(' '); return body; };
    const objs = []; const add = (o) => (objs.push(o), objs.length); const font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'); const kids = [];
    const pages = [['Past paper - Question 1', 'The complex number z satisfies |z - 2i| = |z + 4|.', '(a) Sketch the locus of z.'], ['Question 2', 'Prove by induction that 2^n > n^2 for n >= 5.']];
    const pagesId = objs.length + 1 + pages.length * 2;
    for (const p of pages) { const c = page(p); const ci = add('<< /Length ' + c.length + ' >>\\nstream\\n' + c + '\\nendstream'); kids.push(add('<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ' + font + ' 0 R >> >> /Contents ' + ci + ' 0 R >>')); }
    add('<< /Type /Pages /Kids [' + kids.map((k) => k + ' 0 R').join(' ') + '] /Count ' + kids.length + ' >>'); const cat = add('<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>');
    let out = '%PDF-1.4\\n'; const offs = []; objs.forEach((o, i) => { offs.push(out.length); out += (i + 1) + ' 0 obj\\n' + o + '\\nendobj\\n'; });
    const xref = out.length; out += 'xref\\n0 ' + (objs.length + 1) + '\\n0000000000 65535 f \\n' + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \\n').join('') + 'trailer\\n<< /Size ' + (objs.length + 1) + ' /Root ' + cat + ' 0 R >>\\nstartxref\\n' + xref + '\\n%%EOF';
    const dt = new DataTransfer(); dt.items.add(new File([new TextEncoder().encode(out)], 'Past paper.pdf', { type: 'application/pdf' }));
    const root = document.querySelector('[data-testid=workspace-root]'); const r = root.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 300, clientY: r.top + 200 };
    root.dispatchEvent(new DragEvent('dragover', o)); root.dispatchEvent(new DragEvent('drop', o)); return true; })()`);
}

/** @param {any} t */
async function visualGroup(t, shortPanesOnly = false) {
  // Keep animations and the compositor running while the fixture window is behind Codex.
  t.contents.setBackgroundThrottling(false);
  const id = (/** @type {string} */ value) => `[data-testid="${value}"]`;
  const root = id("workspace-root");
  const dock = id("workspace-dock");
  const toolbarClearance = id("dock-reveal");
  const bounds = {};
  t.results.visualBounds = bounds;
  const waitFor = async (/** @type {string | string[]} */ selector, /** @type {string | undefined} */ retryQuery = undefined) => {
    const selectors = Array.isArray(selector) ? selector : [selector];
    for (let attempt = 0; attempt < (retryQuery ? 2 : 1); attempt++) {
      if (attempt > 0) await t.open(retryQuery);
      for (let retry = 0; retry < 50; retry++) {
        if (await t.js(`(() => {
          return ${JSON.stringify(selectors)}.every((selector) => [...document.querySelectorAll(selector)].some((node) => {
            const r = node.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && getComputedStyle(node).visibility === 'visible' && !node.closest('[aria-hidden=true]');
          }));
        })()`)) return;
        await t.sleep(140);
      }
    }
    await t.shot("visual-wait-failure");
    console.log("VISUAL_WAIT_STATE " + JSON.stringify(await t.workspace()));
    console.log("VISUAL_WAIT_PANES " + JSON.stringify(await t.js(`[...document.querySelectorAll('[data-testid^="workspace-window-"]')].map((pane) => ({
      id: pane.dataset.testid,
      bounds: pane.getBoundingClientRect().toJSON(),
      opacity: getComputedStyle(pane).opacity,
      hidden: pane.getAttribute("aria-hidden"),
      text: pane.innerText.slice(0, 120),
      lifecycle: pane.querySelector('[data-lifecycle]')?.dataset.lifecycle ?? null,
      loading: !!pane.querySelector('[aria-label="Loading"]'),
    }))`)));
    console.log("VISUAL_WAIT_ERRORS " + JSON.stringify(t.consoleErrors.slice(-10)));
    throw new Error(`Workspace visual audit could not find ${selector}`);
  };
  const capture = async (/** @type {string} */ name) => {
    await t.sleep(250);
    /** @type {Record<string, unknown>} */ (bounds)[name] = await t.js(`({ width: innerWidth, height: innerHeight, overflow: document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1 })`);
    await t.shot(name);
  };
  const show = async (/** @type {string} */ name, /** @type {string} */ tools = "", layout = "free", theme = "theme=signature&mode=dark", /** @type {string | string[]} */ selector = root) => {
    const query = `space=workspace&wsClear=1&wsOpen=${tools}&wsLayout=${layout}&${theme}`;
    await t.open(query);
    await waitFor(selector, query);
    await capture(name);
  };
  const paint = /** @type {Record<string, string>} */ ({
    notes: id("library-new"), pdfs: id("library-new"), whiteboard: id("library-new"),
    sylvie: id("sylvie-input"), timer: id("timer-clock"), calculator: '[data-testid^="calculator-expression-"]',
    audio: '[aria-label="Forest Wind & Leaves"]', resources: '[aria-label="Boards"]',
  });
  const signature = "theme=signature&mode=dark";
  const day = "theme=cozy&mode=light";
  const custom = "theme=voxel&mode=dark&accent=edca64&night=1f2e28&textScale=1.25";

  const fitsInside = (/** @type {string} */ selector, /** @type {string} */ container) => t.js(`(() => {
    const child = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect();
    const parent = document.querySelector(${JSON.stringify(container)})?.getBoundingClientRect();
    return !!child && !!parent && child.left >= parent.left - 1 && child.right <= parent.right + 1 && child.top >= parent.top - 1 && child.bottom <= parent.bottom + 1;
  })()`);
  const clearOfTools = (/** @type {string} */ selector) => t.js(`(() => {
    const item = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect();
    const tools = document.querySelector(${JSON.stringify(toolbarClearance)})?.getBoundingClientRect();
    return !!item && !!tools && item.bottom <= tools.top + 1;
  })()`);

  const calculatorPane = '[data-testid^="calculator-"]:has([data-testid^="calculator-expression-"])';
  const calculatorKey = (/** @type {string} */ value) => id(`calc-key-${value}`);
  const canClickCalculator = (/** @type {string} */ selector) => t.js(`(() => {
    const control = document.querySelector(${JSON.stringify(selector)});
    const rect = control?.getBoundingClientRect();
    if (!rect) return false;
    return control.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
  })()`);
  const scrollCalculatorTo = async (/** @type {string} */ selector, /** @type {number} */ direction) => {
    const point = await t.center(calculatorPane);
    for (let step = 0; step < 6 && !(await canClickCalculator(selector)); step++) {
      await t.wheel(point, 0, direction * 160);
      await t.sleep(200);
    }
    return canClickCalculator(selector);
  };
  const reachCalculatorEquals = async (/** @type {string} */ name) => {
    const equals = calculatorKey("=");
    const before = await t.rect(equals);
    const reachable = await scrollCalculatorTo(equals, 1);
    const after = await t.rect(equals);
    t.results[name] = { equalsBefore: before, equalsAfter: after, reachable };
    if (!reachable || !before || !after || after.y >= before.y) return false;
    for (const value of ["5", "+", "3", "="]) {
      if (!(await canClickCalculator(calculatorKey(value)))) return false;
      await t.clickOn(calculatorKey(value));
    }
    const expression = await t.js(`document.querySelector(${JSON.stringify(paint.calculator)})?.textContent`);
    t.results[name].expression = expression;
    await scrollCalculatorTo(equals, 1);
    return expression === "8";
  };

  const portraitCalculator = async () => {
    await t.resize(744, 870);
    await show("12-portrait-split", "notes,calculator", "split", day, [paint.notes, paint.calculator]);
    t.checks.portraitCalculatorScrollsToEquals = await reachCalculatorEquals("portraitCalculator");
    await capture("12b-portrait-calculator-scrolled");
  };
  const shortCalculator = async () => {
    await t.resize(900, 480);
    if (shortPanesOnly) {
      await t.clickOn(id("dock-layout"));
      const assistant = '[role="menu"] [aria-label="Assistant"]';
      await waitFor(assistant);
      await t.sleep(320);
      await t.clickOn(assistant);
      await waitFor([paint.sylvie, paint.calculator]);
      // Keep the Calculator that was opened in the split and clear it for a second calculation.
      await t.sleep(320);
      const clear = `${calculatorPane} [aria-label="Clear"]`;
      if (!(await scrollCalculatorTo(clear, -1))) throw new Error("Calculator Clear did not scroll into view");
      await t.clickOn(clear);
      await capture("14-short-assistant");
    } else {
      await show("14-short-assistant", "calculator", "assistant", day, [paint.sylvie, paint.calculator]);
    }
    t.checks.shortCalculatorScrollsToEquals = await reachCalculatorEquals("shortCalculator");
    await capture("14b-short-calculator-scrolled");
  };
  const noOverflow = () => Object.values(bounds).every((/** @type {any} */ viewport) => !viewport.overflow);
  if (shortPanesOnly) {
    await portraitCalculator();
    await shortCalculator();
    t.checks.visualViewportDoesNotOverflow = noOverflow();
    return;
  }

  await t.resize(1280, 820);
  await show("01-canvas", "", "free", signature, dock);
  await show("02-free-windows", "notes,calculator", "free", signature, [paint.notes, paint.calculator]);
  await t.clickOn(id("dock-layout"));
  await waitFor('[role="menu"] [aria-label="Tile windows"]');
  await capture("03-layout-menu");
  await t.key("Escape");
  await t.sleep(360);
  await t.clickOn(id("dock-windows"));
  await waitFor('[role="dialog"][aria-label="Windows"]');
  t.checks.windowSheetDoesNotOverflowDuringEntrance = !(await t.overflow());
  await t.sleep(500);
  await capture("04-windows-sheet");
  await show("05-single", "notes", "focus", signature, paint.notes);
  await show("06-landscape-split", "notes,calculator", "split", signature, [paint.notes, paint.calculator]);
  await show("07-assistant", "notes", "assistant", signature, [paint.notes, paint.sylvie]);
  await t.open(`space=workspace&wsClear=1&wsOpen=notes,calculator,timer&wsLayout=fill&${signature}`);
  for (const tool of ["notes", "calculator", "timer"]) await waitFor(paint[tool]);
  await capture("08-tiles");
  for (const tool of TOOL_IDS) {
    await show(`wide-${tool}`, tool, "focus", signature, tool === "resources" ? '[data-testid^="tool-"]' : paint[tool]);
    if (tool === "sylvie") t.checks.toolsClearSylvieComposer = await clearOfTools(paint.sylvie);
    if (tool === "timer") t.checks.toolsClearTimerNote = await clearOfTools(id("session-note"));
    if (tool === "calculator") t.checks.toolsClearCalculatorKeys = await clearOfTools(id("calc-key-="));
  }
  await t.clickOn(id("dock-sounds-open"));
  await waitFor(id("dock-audio-panel"));
  await capture("09-sounds-dock");
  await t.clickOn(id("dock-outside"));

  await show("10-before-pdf", "", "free", signature, root);
  await dropStudyPdf(t.js);
  await waitFor(id("ink-page"));
  await t.sleep(500);
  await capture("11-pdf-open");

  await portraitCalculator();
  await t.open(`space=workspace&wsClear=1&wsOpen=notes,calculator,timer&wsLayout=fill&${day}`);
  for (const tool of ["notes", "calculator", "timer"]) await waitFor(paint[tool]);
  await capture("13-portrait-tiles");
  await shortCalculator();
  await show("15-short-timer", "timer", "focus", custom, paint.timer);

  await t.resize(320, 650);
  await show("16-compact-canvas", "", "free", day, dock);
  for (const tool of TOOL_IDS) {
    await show(`compact-${tool}`, tool, "free", day, paint[tool]);
    if (tool === "resources") {
      t.checks.compactDockShowsFocusedTool = await fitsInside(id("dock-resources"), id("dock-tool-strip"));
      t.checks.compactResourceFiltersFit = await fitsInside('[aria-label="Boards"]', '[data-testid^="tool-"]');
    }
  }
  await t.clickOn(id("dock-sounds-open"));
  await waitFor(id("dock-audio-panel"));
  await capture("17-compact-sounds-dock");
  await show("18-compact-custom", "notes", "free", custom, paint.notes);
  await t.open(`space=workspace&wsClear=1&wsOpen=${Array(12).fill("calculator").join(",")}&wsLayout=free&${day}`);
  await waitFor(id("dock-windows"));
  await t.clickOn(id("dock-windows"));
  const windowsList = id("workspace-windows-list");
  await waitFor(windowsList);
  await t.sleep(400);
  await t.js(`document.querySelector(${JSON.stringify(windowsList)}).scrollTop = 10000`);
  await capture("19-compact-windows-scrolled");
  t.checks.compactWindowsCanScrollToClear = await fitsInside('[aria-label="Clear workspace"]', windowsList);
  t.checks.visualViewportDoesNotOverflow = noOverflow();
}

// A populated library through the same controls the user operates. No test data enters an ordinary app profile.
/** @param {any} t */
async function galleryGroup(t) {
  const { checks, results, js } = t;
  const label = (/** @type {string} */ name) => `[aria-label=${JSON.stringify(name)}]`;
  const id = (/** @type {string} */ name) => `[data-testid=${JSON.stringify(name)}]`;
  const visible = (/** @type {string} */ selector) => js(`[...document.querySelectorAll(${JSON.stringify(selector)})].some((e) => e.getClientRects().length && !e.closest('[aria-hidden=true]'))`);
  const until = async (/** @type {() => Promise<any>} */ read, /** @type {string} */ name) => {
    for (let i = 0; i < 60; i++) { const result = await read(); if (result) return result; await t.sleep(100); }
    await t.shot("gallery-interaction-failure");
    throw new Error(`Timed out waiting for ${name}`);
  };
  const click = async (/** @type {string} */ selector) => {
    const point = await until(() => js(`(() => {
      for (const node of document.querySelectorAll(${JSON.stringify(selector)})) {
        if (node.closest('[aria-hidden=true]')) continue;
        node.scrollIntoView({block:'nearest',inline:'nearest'});
        const r = node.getBoundingClientRect();
        const x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2);
        if (r.width && r.height && node.contains(document.elementFromPoint(x, y))) return {x,y};
      }
      return null;
    })()`), selector);
    await t.click(point);
  };
  const menu = (/** @type {string} */ name) => click(`[role=menuitem][aria-label^=${JSON.stringify(name)}]`);
  const style = () => click(id("note-style-open"));
  const closeStyle = async () => {
    await click(`[role=dialog]${label("Default note style")} ${label("Close")}`);
    await t.sleep(360);
  };
  const type = (/** @type {string} */ text) => t.contents.insertText(text);
  const name = async (/** @type {string} */ text) => {
    await click(id("library-name"));
    await type(text);
    await t.key("Return");
    await t.sleep(350);
  };
  const newFolder = async (/** @type {string} */ title, nested = false) => {
    if (nested) await click(label("New subfolder"));
    else { await click(`[role=button]${label("Library options")}`); await menu("New folder"); }
    await name(title);
  };
  const folder = (/** @type {string} */ title) => click(`${id("library-folder")}[aria-label^=${JSON.stringify(`${title} folder,`)}]`);
  const add = async (/** @type {string} */ title, /** @type {string} */ text, /** @type {string} */ back) => {
    await click(id("library-new"));
    await name(title);
    await click(".bn-editor .bn-inline-content");
    await type(text);
    await t.sleep(320);
    await click(label(`Back to ${back}`));
  };
  const pdfReady = () => js(`(() => {
    const preview = document.querySelector('[data-testid=library-preview-pdf]');
    const image = preview?.matches('img') ? preview : preview?.querySelector('img');
    return !!image?.complete && image.naturalWidth > 0;
  })()`);
  const headingTop = () => js(`document.querySelector('[data-testid=library-heading]')?.getBoundingClientRect().top`);
  const titles = () => js(`[...document.querySelectorAll('[data-testid=library-entry-note]')].map((e) => e.getAttribute('aria-label'))`);
  const inBounds = () => js(`(() => {
    const shell = document.querySelector('[data-testid=notes-library]'), r = shell.getBoundingClientRect();
    return [...shell.querySelectorAll('[data-testid=library-folder], [data-testid^=library-entry-]')].every((e) => {
      const box = e.getBoundingClientRect(); return box.left >= r.left - 1 && box.right <= r.right + 1;
    });
  })()`);

  await resetNotesLibrary(t);
  await t.resize(1280, 820);
  const viewport = () => js(`({ width: innerWidth, height: innerHeight, pane: Math.round(document.querySelector('[data-testid=notes-library]').getBoundingClientRect().width) })`);
  await t.open("space=workspace&wsClear=1&wsOpen=notes&wsLayout=focus&theme=signature&mode=dark");
  results.gallery = { wide: await viewport() };
  checks.galleryShowsWideRail = await visible(id("library-rail"));
  await style();
  await click(label("Type"));
  await click(label("Graphite paper"));
  await t.shot("gallery-default-page-desktop");
  await click(`[role=tab]${label("Template")}`);
  await until(() => visible(id("paper-template-ruled-narrow")), "paper gallery");
  checks.galleryShowsTenBasicPapers = (await t.count('[data-testid^=paper-template-]')) === 10;
  checks.galleryShowsRealSpacing = await js(`(() => {
    const path = (name) => document.querySelector('[data-testid=paper-template-ruled-' + name + '] svg path')?.getAttribute('d');
    return path('narrow')?.length > path('wide')?.length;
  })()`);
  await t.shot("gallery-basic-papers-desktop");
  await click(label("Academic"));
  checks.galleryAcademicPapers = (await visible(label("Cornell"))) && (await visible(label("Music")));
  await click(label("Planners"));
  checks.galleryPlannerPapers = (await visible(label("Daily planner"))) && (await visible(label("Weekly planner")));
  await click(label("Journals"));
  checks.galleryJournalPaper = await visible(label("Journal"));
  await click(label("Basic"));
  await click(id("paper-template-grid-narrow"));
  await closeStyle();

  await newFolder("Mathematics");
  await newFolder("Physics");
  await newFolder("Revision");
  await newFolder("Lab journals");
  await folder("Mathematics");
  await newFolder("Mechanics", true);
  await newFolder("Past papers", true);
  await click(label("Collapse Mathematics"));
  checks.galleryCanCollapseTree = !(await visible(label("Browse Mechanics")));
  await click(label("Expand Mathematics"));
  checks.galleryCanExpandTree = await visible(label("Browse Mechanics"));
  await click(label("Browse Mechanics"));
  checks.galleryTreeOpensChild = await js(`document.querySelector('[data-testid=library-heading]').textContent === 'Mechanics'`);
  await click(label("Back to Mathematics"));

  await click(id("library-new"));
  await name("Vector spaces");
  await click(".bn-editor .bn-inline-content");
  await type("A basis spans the space and its vectors are linearly independent.");
  await t.sleep(440);
  checks.galleryDarkPaperReadable = await js(`(() => {
    const p = document.querySelector('[data-testid=ink-page]'), text = p.querySelector('.bn-inline-content');
    return getComputedStyle(p).backgroundColor === 'rgb(35, 37, 42)' && getComputedStyle(text).color === 'rgb(246, 244, 239)';
  })()`);
  await click(label("Page settings"));
  await click(`[role=tab]${label("Template")}`);
  await click(id("paper-template-grid-wide"));
  await click(`[role=dialog]${label("Page settings")} ${label("Close")}`);
  await t.sleep(380);
  await click(label("Back to Mathematics"));
  await style();
  await click(label("Cream paper"));
  await click(`[role=tab]${label("Template")}`);
  await click(id("paper-template-ruled-medium"));
  await closeStyle();
  await add("Linear maps", "A linear map preserves addition and scalar multiplication. Check the kernel before using rank-nullity.", "Mathematics");
  await click(`[role=button]${label("Library options")}`);
  await menu("Arrange items");
  await click(label("Move Vector spaces up"));
  checks.galleryManualOrderApplies = (await titles())[0] === "Vector spaces, Note";
  await click(label("Done arranging"));
  await click(`[role=button]${label("Sort library")}`);
  await menu("Name");
  checks.galleryNameSortWorks = (await titles())[0] === "Linear maps, Note";
  await click(`[role=button]${label("Sort library")}`);
  await menu("Folder order");
  await click(label("List view"));
  checks.galleryListViewWorks = await visible(id("library-list"));
  await click(label("Grid view"));
  checks.galleryGridViewReturns = await visible(id("library-gallery"));

  await click(label("Browse Physics"));
  await add("Optics", "Ray diagrams show how lenses form images. Measure the focal length from the optical centre.", "Physics");
  await add("Wave motion", "Period and frequency are reciprocals. Use the distance between two crests for the wavelength.", "Physics");
  await click(label("Wave motion, Note"));
  await click(id("note-mode-write"));
  const writing = 'canvas[aria-label="Writing surface"]';
  await until(() => visible(writing), "writing canvas");
  const canvas = await t.rect(writing);
  const x = Math.round(canvas.x + 120), y = Math.round(canvas.y + 250);
  await t.drag({ x, y }, { x: x + 80, y: y - 48 });
  await t.drag({ x: x + 80, y: y - 48 }, { x: x + 160, y: y + 48 });
  await t.drag({ x: x + 160, y: y + 48 }, { x: x + 240, y });
  await click(label("Back to Physics"));
  checks.galleryRendersRealInk = await until(() => t.has(id("library-preview-ink")), "saved ink thumbnail");

  await click(label("Browse Revision"));
  await add("Revision plan", "Warm up with two questions. Spend 25 minutes on practice, then record the mistakes to revisit.", "Revision");
  await click(label("Browse Lab journals"));
  await add("Refraction lab", "Record the incident and refracted angles. Repeat each reading and compare the means.", "Lab journals");
  await t.open("space=workspace&wsClear=1");
  await dropStudyPdf(js);
  await until(async () => (await t.workspace())?.windows?.some((/** @type {any} */ win) => win.tool === "pdfs" && win.state.document), "imported PDF");
  await t.open("space=workspace&wsClear=1&wsOpen=notes&wsLayout=focus");
  checks.galleryRendersImportedPdf = await until(pdfReady, "rendered PDF thumbnail");
  checks.galleryAggregatesDocuments = (await t.count('[data-testid^=library-entry-]')) === 7;
  checks.galleryKeepsExcerptOnQuickReturn = await js(`document.querySelector('[aria-label="Refraction lab, Note"]').textContent.includes('refracted angles')`);
  await t.shot("gallery-all-notes-desktop");
  await click(label("Imported PDFs"));
  checks.galleryFiltersImportedPdfs = (await t.count(id("library-entry-pdf"))) === 1 && (await t.count(id("library-entry-note"))) === 0;
  await click(label("Browse Mathematics"));
  checks.galleryManualOrderSurvivesIndexedDb = (await titles())[0] === "Vector spaces, Note";
  await click(label("Folders"));
  checks.galleryExpandedFolderKeepsItsTitle = await js(`(() => {
    const row = document.querySelector('[aria-label="Browse Mathematics"]');
    if (!row?.textContent.includes('Mathematics')) return false;
    const r = row.getBoundingClientRect();
    return r.width > 100 && row.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  })()`);
  await until(pdfReady, "unfiled PDF thumbnail");
  await t.shot("gallery-folders-desktop");
  checks.galleryDesktopCardsFit = await inBounds();

  await t.resize(820, 860);
  await t.open("space=workspace&wsClear=1&wsOpen=notes&wsLayout=focus&theme=cozy&mode=light");
  checks.galleryTabletUsesDrawer = (await visible(id("library-browse"))) && !(await visible(id("library-rail")));
  await t.shot("gallery-tablet-light");
  results.gallery.tablet = await viewport();
  await t.resize(390, 720);
  results.gallery.phone = await viewport();
  const headingBeforeBrowse = await headingTop();
  await click(id("library-browse"));
  await t.sleep(300);
  checks.galleryDrawerPreservesPosition = Math.abs((await headingTop()) - headingBeforeBrowse) < 1;
  await t.shot("gallery-phone-navigation");
  await click(label("Folders"));
  await t.shot("gallery-phone-folders");
  checks.galleryPhoneCardsFit = await inBounds();
  const headingBeforeStyle = await headingTop();
  await style();
  await t.sleep(300);
  checks.galleryStylePreservesPosition = Math.abs((await headingTop()) - headingBeforeStyle) < 1;
  await t.shot("gallery-phone-page");
  await click(`[role=tab]${label("Template")}`);
  await t.shot("gallery-phone-templates");
  await closeStyle();

  await t.resize(320, 640);
  results.gallery.small = await viewport();
  checks.gallery320CardsFit = await inBounds();
  await t.resize(1280, 760);
  await t.open("space=workspace&wsClear=1&wsOpen=notes,calculator&wsLayout=split&theme=voxel&mode=dark&accent=edca64&night=1f2e28&textScale=1.25");
  await until(() => visible(id("library-browse")), "loaded Notes split pane");
  checks.gallerySplitUsesPaneWidth = !(await visible(id("library-rail"))) && (await visible(id("library-browse"))) && await inBounds();
  await until(pdfReady, "split-pane PDF thumbnail");
  await t.shot("gallery-split-custom");
  results.gallery.split = await viewport();
}

/** @param {any} t */
async function notesGroup(t) {
  const { checks, results, js } = t;
  const says = (/** @type {string} */ text) => js(`document.body.innerText.includes(${JSON.stringify(text)})`);
  const label = (/** @type {string} */ text) => `[aria-label=${JSON.stringify(text)}]`;
  const typeText = async (/** @type {string} */ text) => { for (const ch of text) await t.key(ch === " " ? "Space" : ch); };
  const clickReady = async (/** @type {string} */ selector) => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const point = await js(`(() => {
        for (const element of document.querySelectorAll(${JSON.stringify(selector)})) {
          const rect = element.getBoundingClientRect();
          const x = Math.round(rect.x + rect.width / 2), y = Math.round(rect.y + rect.height / 2);
          if (rect.width && rect.height && element.contains(document.elementFromPoint(x, y))) return { x, y };
        }
        return null;
      })()`);
      if (point) { await t.click(point); return; }
      await t.sleep(100);
    }
    throw new Error(`no pointer target at ${selector}`);
  };
  const menuItem = (/** @type {string} */ text) => clickReady(`[role=menuitem][aria-label^=${JSON.stringify(text)}]`);
  // Ink pixels on a page's finished-stroke canvas: anything darker than the paper.
  const inked = (/** @type {number} */ index = 0) => js(`(() => { const c = document.querySelectorAll('[data-testid=ink-view] canvas')[${index} * 2]; if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 0 && d[i] + d[i + 1] + d[i + 2] < 420) n++; return n; })()`);
  const pen = (/** @type {string} */ selector, /** @type {[number, number][]} */ points, type = "pen") => js(`(async () => {
    const c = document.querySelector(${JSON.stringify(selector)}); const r = c.getBoundingClientRect(); const pts = ${JSON.stringify(points)};
    const fire = (kind, [x, y], p) => c.dispatchEvent(new PointerEvent(kind, { pointerId: 1, pointerType: ${JSON.stringify(type)}, clientX: r.left + x, clientY: r.top + y, pressure: p, bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons: kind === 'pointerup' ? 0 : 1 }));
    const frames = []; let last = performance.now(); let running = true; const tick = (now) => { frames.push(now - last); last = now; if (running) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    const handler = []; fire('pointerdown', pts[0], 0.3);
    for (let i = 1; i < pts.length; i++) { const t0 = performance.now(); fire('pointermove', pts[i], 0.3 + 0.5 * Math.sin(i / pts.length * Math.PI)); handler.push(performance.now() - t0); await new Promise((res) => setTimeout(res, 8)); }
    fire('pointerup', pts.at(-1), 0); running = false;
    handler.sort((a, b) => a - b); frames.sort((a, b) => a - b);
    return { handlerP50: handler[handler.length >> 1], handlerP95: handler[Math.floor(handler.length * 0.95)], frameP50: frames[frames.length >> 1], frameP95: frames[Math.floor(frames.length * 0.95)], frames: frames.length };
  })()`);
  const wave = (/** @type {number} */ ox, /** @type {number} */ oy, n = 120) => Array.from({ length: n }, (_, i) => /** @type {[number, number]} */ ([ox + i * 2.5, oy + 18 * Math.sin(i / 7)]));

  await resetNotesLibrary(t);
  await t.open("space=workspace&wsOpen=notes&wsLayout=focus");
  await t.sleep(900);
  checks.notesStartsWithNewAndStyle = (await says("New note")) && (await t.has("[data-testid=note-style-open]"));
  await t.shot("notes-01-empty-library");

  // One note kind: typing on the page with real keys, markdown shortcuts, autosave, an automatic title, and it survives a reload.
  // New asks for a name first; none keeps the automatic title from the first line.
  await clickReady(label("New note"));
  await t.sleep(400);
  checks.newAsksForAName = await t.has("[data-testid=library-name]");
  await t.key("Return");
  for (let wait = 0; wait < 40 && !(await t.has(".sylf-note .bn-editor")); wait++) await t.sleep(250);
  await clickReady(".sylf-note .bn-editor .bn-inline-content");
  await typeText("# Complex numbers");
  await t.key("Return");
  await typeText("The modulus of z is its distance from the origin.");
  await t.key("Return");
  await typeText("- Argand diagram");
  await t.sleep(900);
  checks.typedHeadingFromMarkdown = await js(`!!document.querySelector('.sylf-note [data-content-type=heading]')`);
  checks.typedListFromMarkdown = await js(`!!document.querySelector('.sylf-note [data-content-type=bulletListItem]')`);
  await t.key("Return"); await t.key("Return");
  await t.key("/");
  await t.sleep(400);
  checks.slashMenuOpens = await t.has('[role=listbox][aria-label=Blocks]');
  await t.key("Escape");
  await t.sleep(700);
  await clickReady(label("Formatting"));
  await menuItem("Heading 2");
  // The menu closes, hands focus to its trigger and the trigger hands it to the editor: read the result once that has settled.
  for (let attempt = 0; attempt < 10; attempt++) {
    await t.sleep(150);
    checks.formattingMenuAppliesAndResumesTyping = await js(`document.activeElement?.matches('.bn-editor') && !!document.querySelector('.bn-editor [data-level="2"]')`);
    if (checks.formattingMenuAppliesAndResumesTyping) break;
  }
  if (!checks.formattingMenuAppliesAndResumesTyping) console.log("SYLF_NOTE formatting " + await js(`JSON.stringify({ active: document.activeElement?.tagName + "." + String(document.activeElement?.className).slice(0, 40) + "[" + document.activeElement?.getAttribute("aria-label") + "]", blocks: [...document.querySelectorAll(".bn-editor [data-content-type]")].map((n) => n.getAttribute("data-content-type") + ":" + n.getAttribute("data-level") + ":" + n.textContent.slice(0, 20)), menu: !!document.querySelector("[role=menu]"), windowHasFocus: document.hasFocus() })`));
  if (await says("Saved")) {
    checks.typedNoteSaves = true;
  } else {
    await clickReady(label("Document options"));
    await t.sleep(250);
    checks.typedNoteSaves = await t.has('[role=menuitem][aria-label="Saved"]');
    await t.key("Escape");
    await t.sleep(250);
  }
  checks.typedNoteTitledFromFirstLine = (await t.workspace())?.windows?.some((/** @type {any} */ w) => w.state.title === "Complex numbers");
  await t.shot("notes-02-typed-note");
  // A control-wheel on the gutter zooms the document even in Type mode and is capped at both ends.
  const paperWidth = () => t.js(`document.querySelector('[data-testid=ink-page]').getBoundingClientRect().width`);
  const fitted = await paperWidth();
  const beforeNoteZoom = (await t.workspace())?.camera?.zoom;
  const gutter = await t.js(`(() => { const r = document.querySelector('[data-owns-wheel=all]').getBoundingClientRect(); return { x: Math.round(r.left + 10), y: Math.round(r.top + 70) }; })()`);
  await t.wheel(gutter, 0, -600, ["control"]);
  await t.sleep(350);
  checks.noteZoomStopsAt300 = Math.abs((await paperWidth()) / fitted - 3) < 0.03;
  await t.wheel(gutter, 0, 600, ["control"]);
  await t.sleep(350);
  checks.noteZoomStopsAt50 = Math.abs((await paperWidth()) / fitted - 0.5) < 0.03;
  checks.noteZoomLeavesCanvasAlone = (await t.workspace())?.camera?.zoom === beforeNoteZoom;
  await t.open("space=workspace");
  await t.sleep(1500);
  checks.typedNoteSurvivesReload = await js(`[...document.querySelectorAll('.sylf-note .bn-inline-content')].some((n) => n.textContent.includes('distance from the origin'))`);

  // A search across folders returns to the same query and folder after opening a result.
  await clickReady(label("Back to Notes")).catch(async (error) => {
    await t.shot("notes-reload-failure");
    const restored = await t.workspace();
    const labels = await js(`[...document.querySelectorAll('[data-testid=document-back]')].map((element) => element.getAttribute('aria-label'))`);
    throw new Error(`${error.message}; restored ${JSON.stringify(restored?.windows?.map((/** @type {any} */ w) => [w.id, w.state.title, Boolean(w.state.document), w.minimized]))}; back buttons ${JSON.stringify(labels)}`);
  });
  await clickReady(label("Library options"));
  await menuItem("New folder");
  await clickReady("[data-testid=library-name]");
  await typeText("Practice");
  await t.key("Return");
  await t.sleep(270);
  await clickReady(label("Practice folder, 0 items"));
  checks.libraryOpensFolder = await says("This folder is empty");
  await clickReady('input[aria-label="Search"]');
  await typeText("origin");
  const queryBeforeOpen = await js(`document.querySelector('input[aria-label="Search"]')?.value`);
  await clickReady(label("Complex numbers, Note"));
  await clickReady(label("Back to search results")).catch(async (error) => {
    await t.shot("notes-library-query-failure");
    const labels = await js(`[...document.querySelectorAll('[aria-label^="Back to "]')].map((control) => control.getAttribute('aria-label'))`);
    throw new Error(`${error.message}; query was ${JSON.stringify(queryBeforeOpen)}; visible return labels ${JSON.stringify(labels)}`);
  });
  checks.libraryRestoresQuery = await js(`document.querySelector('input[aria-label="Search"]')?.value === 'origin'`);
  await clickReady('input[aria-label="Search"]');
  for (let index = 0; index < "origin".length; index++) await t.key("Backspace");
  const queryAfterClear = await js(`document.querySelector('input[aria-label="Search"]')?.value`);
  checks.libraryRestoresFolder = queryAfterClear === "" && await says("This folder is empty");
  await clickReady(label("Back to Folders"));

  // Handwriting: a mouse stroke through the real input path, then pen strokes with pressure, eraser and history.
  await clickReady("[data-testid=library-new]");
  await t.sleep(400);
  await typeText("Handwriting");
  await t.key("Return");
  await t.sleep(1000);
  checks.newOpensTheNamedNote = (await t.workspace())?.windows?.some((/** @type {any} */ w) => w.state.title === "Handwriting");
  await clickReady("[data-testid=note-mode-write]");
  await t.sleep(400);
  checks.noteSwitchesToWriting = await t.has(label("Eraser"));
  const page = await t.rect('[data-testid=ink-view]');
  await t.drag({ x: page.x + 80, y: page.y + 120 }, { x: page.x + 320, y: page.y + 150 }, 20, 12);
  checks.mouseStrokeInks = (await inked()) > 30;
  // A trackpad stroke let go while still moving has no saved part yet, and some browsers end it with lost capture before the lift.
  // It must stay on the page rather than vanish as a cancel.
  const beforeMovingRelease = await inked();
  await js(`(() => { const c = document.querySelector('[data-testid=ink-view] canvas[aria-label="Writing surface"]'); const r = c.getBoundingClientRect(); const fire = (kind, x, y, buttons) => c.dispatchEvent(new PointerEvent(kind, { pointerId: 1, pointerType: 'mouse', clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons })); fire('pointerdown', 60, 200, 1); for (let x = 70; x <= 330; x += 10) fire('pointermove', x, 200 + (x % 40) / 2, 1); fire('lostpointercapture', 345, 210, 0); fire('pointerup', 345, 210, 0); return true; })()`);
  await t.sleep(400);
  checks.movingReleaseKeepsStroke = (await inked()) > beforeMovingRelease + 30;
  results.penStroke = await pen('[data-testid=ink-view] canvas[aria-label="Writing surface"]', wave(80, 240));
  results.penStroke2 = await pen('[data-testid=ink-view] canvas[aria-label="Writing surface"]', wave(80, 330, 200));
  await t.sleep(300);
  results.inkPixels = await inked();
  checks.penStrokesInk = results.inkPixels > 200;
  checks.penHandlerFast = results.penStroke2.handlerP95 < 4;
  checks.penFramesSmooth = results.penStroke2.frameP95 < 25;
  checks.penTurnsFingersToScrolling = await t.has(label("Fingers scroll; the pen writes"));
  await t.shot("notes-03-handwriting");
  await clickReady(label("Eraser"));
  await t.drag({ x: page.x + 150, y: page.y + 100 }, { x: page.x + 160, y: page.y + 170 }, 10, 12);
  const afterErase = await inked();
  checks.eraserRemovesStroke = afterErase < results.inkPixels;
  await clickReady(label("Undo"));
  await t.sleep(200);
  checks.undoRestoresStroke = (await inked()) > afterErase;
  // One sweep over everything leaves nothing, the last stroke included, and one undo brings it all back.
  await clickReady(label("Eraser"));
  // Inside the page, whatever the window's size: a drag that leaves the window would move the canvas instead.
  const right = Math.min(page.width - 30, 560), bottom = Math.min(page.height - 30, 380);
  await t.drag({ x: page.x + 60, y: page.y + 90 }, { x: page.x + 60, y: page.y + bottom }, 6, 16);
  await t.drag({ x: page.x + 60, y: page.y + bottom }, { x: page.x + right, y: page.y + 90 }, 6, 16);
  await t.drag({ x: page.x + right, y: page.y + 90 }, { x: page.x + right, y: page.y + bottom }, 6, 16);
  for (let x = 90; x <= right; x += 40) await t.drag({ x: page.x + x, y: page.y + 90 }, { x: page.x + x, y: page.y + bottom }, 4, 12);
  results.inkAfterSweep = await inked();
  checks.eraserRemovesEveryStroke = results.inkAfterSweep < 20;
  await clickReady(label("Undo"));
  await t.sleep(200);
  checks.oneUndoPerSweep = (await inked()) > 0;
  await t.shot("notes-03b-erased-and-undone");

  // The toolbar: the eraser has its own settings, a tool keeps its place whatever is in hand, a gesture whose lift was lost cannot
  // go on erasing under a hovering pointer, and the pen writes straight after an erasing sweep.
  await t.key("Escape");
  await t.sleep(250);
  const toolSpots = () => js(`['pen','highlighter','eraser','lasso','shape'].map((name) => Math.round(document.querySelector('[data-testid=ink-tool-' + name + ']')?.getBoundingClientRect().x ?? -1))`);
  if ((await toolSpots()).every((/** @type {number} */ x) => x >= 0)) {
    await clickReady("[data-testid=ink-tool-eraser]");
    await t.sleep(250);
    if (!(await t.has("[data-testid=eraser-mode-precise]"))) { await clickReady("[data-testid=ink-tool-eraser]"); await t.sleep(300); }
    checks.eraserSettingsOpen = (await t.has("[data-testid=eraser-mode-precise]")) && (await t.has("[data-testid=eraser-clear-page]"));
    if (await t.has("[data-testid=eraser-mode-precise]")) await clickReady(`[role=dialog] ${label("Close")}`);
    await t.sleep(400);
    checks.eraserSettingsClose = !(await t.has("[data-testid=eraser-mode-precise]"));
    const withEraser = await toolSpots();
    const inkBeforeStale = await inked();
    // A press that never hears its lift, then a hovering move across the ink with no button held.
    await js(`(() => { const c = document.querySelector('[data-testid=ink-view] canvas[aria-label="Writing surface"]'); const r = c.getBoundingClientRect(); const fire = (kind, x, y, buttons) => c.dispatchEvent(new PointerEvent(kind, { pointerId: 1, pointerType: 'mouse', clientX: r.left + x, clientY: r.top + y, bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons })); fire('pointerdown', 20, 20, 1); for (let y = 30; y < 380; y += 12) fire('pointermove', 150, y, 0); return true; })()`);
    await t.sleep(200);
    checks.lostLiftStopsErasing = (await inked()) === inkBeforeStale;
    await clickReady("[data-testid=ink-tool-pen]");
    await t.sleep(250);
    const withPen = await toolSpots();
    checks.toolsKeepTheirPlace = withEraser.every((/** @type {number} */ x, /** @type {number} */ i) => x === withPen[i]);
    await t.drag({ x: page.x + 80, y: page.y + 60 }, { x: page.x + 260, y: page.y + 70 }, 8, 12);
    await t.sleep(250);
    checks.penWritesAfterErasing = (await inked()) > inkBeforeStale;
    await t.shot("notes-03f-toolbar");
  }
  // The zoom shows at the top right while it changes, step by step, not only when it settles.
  const zoomSeen = await js(`(async () => { const c = document.querySelector('[data-testid=ink-view] canvas[aria-label="Writing surface"]'); const r = c.getBoundingClientRect(); const area = c.closest('[data-owns-wheel]')?.parentElement; const seen = []; let side = null;
    for (let i = 0; i < 8; i++) { c.dispatchEvent(new WheelEvent('wheel', { deltaY: -6, ctrlKey: true, bubbles: true, cancelable: true, clientX: r.left + 120, clientY: r.top + 120 })); await new Promise((done) => setTimeout(done, 45)); const badge = document.querySelector('[data-testid=zoom-badge]'); if (badge) { seen.push(badge.textContent); const b = badge.getBoundingClientRect(), host = badge.parentElement.getBoundingClientRect(); side = { right: Math.round(host.right - b.right), top: Math.round(b.top - host.top) }; } }
    for (let i = 0; i < 8; i++) { c.dispatchEvent(new WheelEvent('wheel', { deltaY: 6, ctrlKey: true, bubbles: true, cancelable: true, clientX: r.left + 120, clientY: r.top + 120 })); await new Promise((done) => setTimeout(done, 45)); }
    return { seen, side }; })()`);
  results.zoomBadge = zoomSeen;
  checks.zoomShowsWhileChanging = new Set(zoomSeen.seen).size >= 4;
  checks.zoomShowsAtTopRight = !!zoomSeen.side && zoomSeen.side.right >= 0 && zoomSeen.side.right <= 32 && zoomSeen.side.top >= 0 && zoomSeen.side.top <= 32;
  await t.sleep(1300);
  checks.zoomBadgeLeaves = await js(`(() => { const badge = document.querySelector('[data-testid=zoom-badge]'); return !badge || Number(getComputedStyle(badge).opacity) < 0.05; })()`);

  // Pull to add a page: at the end of a paged note, a pause and more scrolling adds one.
  const pagesNow = async () => js(`Number(document.querySelector('[data-testid=note-pages]')?.getAttribute('aria-label')?.split(' of ').at(-1) ?? 0)`);
  const before = await pagesNow();
  checks.noPermanentPullZone = !(await t.has("[data-testid=note-pull-zone]"));
  const centre = { x: page.x + 200, y: page.y + 200 };
  for (let i = 0; i < 40; i++) await t.wheel(centre, 0, 120);
  await t.sleep(600);
  checks.scrollingStopsAtPaper = await js(`(() => {
    const page = [...document.querySelectorAll('[data-testid=ink-page]')].at(-1);
    for (let scroll = page?.parentElement; scroll; scroll = scroll.parentElement) {
      if (getComputedStyle(scroll).overflowY !== 'auto' || scroll.scrollHeight <= scroll.clientHeight) continue;
      return scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop <= 2
        && scroll.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom <= 22;
    }
    return false;
  })()`);
  await t.wheel(centre, 0, 120);
  checks.pullShowsProgress = await t.has("[data-testid=note-pull-zone]");
  for (let i = 0; i < 7; i++) await t.wheel(centre, 0, 120);
  await t.sleep(900);
  results.pagesAfterPull = { before, after: await pagesNow() };
  checks.pullAddsPage = results.pagesAfterPull.after === before + 1;
  await t.shot("notes-03c-pull-added-page");

  await clickReady("[data-testid=note-pages]");
  await t.sleep(250);
  await clickReady(label("Page 1"));
  checks.pagePickerJumpsToFirstPage = await t.has(label(`Pages, page 1 of ${results.pagesAfterPull.after}`));
  await clickReady("[data-testid=note-pages]");
  await t.sleep(250);
  await clickReady(label("Add page"));
  checks.pagePickerAddsAndOpensPage = await t.has(label(`Pages, page 2 of ${results.pagesAfterPull.after + 1}`));
  await t.sleep(450);

  // Page only fills the screen with the document and then restores both windows on the Canvas.
  await t.open("space=workspace&wsOpen=calculator&wsLayout=split");
  await t.sleep(450);
  const noteId = (await t.workspace()).windows.find((/** @type {any} */ w) => w.state.title === "Handwriting")?.id;
  const noteWindow = t.windowSel(noteId);
  checks.pagePickerRestoresPage = await t.has(`${noteWindow} ${label(`Pages, page 2 of ${results.pagesAfterPull.after + 1}`)}`);
  await clickReady(`${noteWindow} [data-testid=document-page-only]`);
  await t.sleep(600);
  const state0 = await t.workspace();
  checks.pageOnlyFillsAndHidesBars = state0.layout === "fill" && state0.windows.filter((/** @type {any} */ w) => !w.minimized).length === 1
    && !(await t.has(`${noteWindow} [data-testid^=window-bar-]`)) && !(await t.has(label("Back to Notes"))) && (await t.has(label("Eraser")));
  await t.shot("notes-03d-page-only");
  await clickReady(`${noteWindow} [data-testid=document-page-only]`);
  await t.sleep(500);
  const afterPageOnly = await t.workspace();
  checks.pageOnlyRestoresWindows = (await t.has(`${noteWindow} [data-testid^=window-bar-]`)) && (await t.has(label("Back to Notes")))
    && afterPageOnly.layout === "free" && afterPageOnly.windows.some((/** @type {any} */ w) => w.tool === "calculator" && !w.minimized);
  await t.open("space=workspace&wsLayout=focus");

  // An endless note grows as it is written near its end.
  // Renamed where the title is read: the window's title bar.
  await clickReady("[data-testid=window-title]");
  await t.sleep(300);
  results.renameField = await js(`({ open: !!document.querySelector('[data-testid=window-title-input]'), focused: document.activeElement?.getAttribute('data-testid') })`);
  await t.key("a", [process.platform === "darwin" ? "meta" : "control"]);
  await typeText("Renamed");
  await t.key("Return");
  await t.sleep(600);
  results.titlesAfterRename = (await t.workspace())?.windows?.map((/** @type {any} */ w) => w.state.title);
  checks.renameFromTitleBar = results.titlesAfterRename?.includes("Renamed");
  // The note style behind the gear: endless pages for the next note, then back to separate pages.
  await clickReady(label("Back to Notes"));
  await t.sleep(400);
  await clickReady("[data-testid=note-style-open]");
  await t.sleep(500);
  await clickReady(label("Endless"));
  await t.key("Escape");
  await t.sleep(400);
  await clickReady("[data-testid=library-new]");
  await t.sleep(400);
  await t.key("Return");
  await t.sleep(1000);
  await clickReady("[data-testid=note-mode-write]");
  await t.sleep(300);
  const endlessBefore = (await t.rect('[data-testid=ink-page]')).height;
  // Scroll to the end of the page and write just above it.
  await js(`(() => { let el = document.querySelector('[data-testid=ink-page]').parentElement; while (el && !(el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))) el = el.parentElement; if (el) el.scrollTop = el.scrollHeight; return !!el; })()`);
  await t.sleep(600);
  const nearEnd = await js(`(() => { const c = document.querySelector('[data-testid=ink-view] canvas[aria-label="Writing surface"]').getBoundingClientRect(); const p = document.querySelector('[data-testid=ink-page]').getBoundingClientRect(); return Math.min(p.bottom, c.bottom) - c.top - 70; })()`);
  await clickReady(label("Pen"));
  await t.sleep(250);
  const penPanel = '[role=dialog][aria-label="Pen settings"]';
  if (!(await t.has(penPanel))) await clickReady(label("Pen"));
  await t.sleep(250);
  checks.penSettingsReachable = (await t.has(`${penPanel} [role=switch][aria-label="Pen pressure"]`))
    && (await t.has(`${penPanel} [aria-label="Mix a colour"]`));
  await clickReady(`${penPanel} ${label("Close")}`);
  await t.sleep(220);
  await pen('[data-testid=ink-view] canvas[aria-label="Writing surface"]', wave(60, nearEnd, 80));
  await t.shot("notes-03e-endless");
  await t.sleep(600);
  results.endlessPage = { before: endlessBefore, after: (await t.rect('[data-testid=ink-page]')).height };
  checks.endlessNoteGrows = results.endlessPage.after > results.endlessPage.before;
  await clickReady(label("Back to Notes"));
  await t.sleep(400);
  await clickReady("[data-testid=note-style-open]");
  await t.sleep(500);
  await clickReady(label("Separate pages"));
  await t.key("Escape");
  await t.sleep(300);

  // PDFs: a file dropped on Workspace is imported, rendered by pdf.js, and annotated.
  await t.open("space=workspace&wsClear=1");
  await t.sleep(600);
  await dropStudyPdf(js);
  await t.sleep(2500);
  let state = await t.workspace();
  checks.pdfDropOpensWindow = state?.windows?.some((/** @type {any} */ w) => w.tool === "pdfs" && typeof w.state.document === "string");
  results.pdfPagePixels = await js(`(() => { const c = [...document.querySelectorAll('[data-testid=ink-page] canvas')].find((x) => !x.getAttribute('aria-label') && !x.closest('[data-testid=ink-view]')); if (!c || !c.width) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 16) if (d[i] < 128) n++; return n; })()`);
  checks.pdfPageRenders = results.pdfPagePixels > 50;
  checks.pdfShowsPageCount = await says("1 / 2");
  results.pdfHighlight = await pen('[data-testid=ink-view] canvas[aria-label="Writing surface"]', Array.from({ length: 40 }, (_, i) => [60 + i * 6, 120]), "mouse");
  await t.sleep(300);
  await t.shot("notes-04-pdf-annotated");
  // Notes beside the paper, linked both ways. The link can leave page-only without losing the Canvas.
  await clickReady("[data-testid=document-page-only]");
  await t.sleep(500);
  await clickReady(label("Document options"));
  await menuItem("Take notes beside this");
  await t.sleep(1500);
  state = await t.workspace();
  checks.notesBesideOpensSecondWindow = state.windows.filter((/** @type {any} */ w) => w.tool === "notes" || w.tool === "pdfs").length === 2;
  checks.notesBesideRestoresCanvas = state.layout === "free" && state.windows.every((/** @type {any} */ w) => w.state.bare !== true);
  checks.notesBesideUsesTemplate = await js(`[...document.querySelectorAll('.sylf-note [data-content-type=heading]')].some((n) => n.textContent.includes('Key ideas'))`);
  const linkedNote = state.windows.find((/** @type {any} */ w) => w.tool === "notes");
  await clickReady(`${t.windowSel(linkedNote?.id)} ${label("Document options")}`);
  await t.sleep(250);
  checks.linkedDocumentInOptions = await t.has('[role=menuitem][aria-label^="Open Past paper"]');
  await t.key("Escape");
  await t.sleep(250);
  await t.shot("notes-05-notes-beside-pdf");

  // Saved layout: keep this pair, clear the canvas, bring it back on the same documents.
  await clickReady(t.dock("layout"));
  await menuItem("Save this layout");
  await clickReady('[role=alertdialog][aria-label="Save this layout"] input[aria-label="Name"]');
  await typeText("Paper and notes");
  await t.key("Return");
  await t.sleep(400);
  const kept = (await t.workspace()).windows.map((/** @type {any} */ w) => w.state.document).sort();
  await js(`(() => { const raw = JSON.parse(localStorage.getItem('sylf.native.spaces.v1')); raw.snapshots.workspace.windows = []; raw.snapshots.workspace.recent = []; raw.snapshots.workspace.focused = null; localStorage.setItem('sylf.native.spaces.v1', JSON.stringify(raw)); return true; })()`);
  await t.open("space=workspace");
  await clickReady(t.dock("layout"));
  await menuItem("Paper and notes");
  await t.sleep(1200);
  state = await t.workspace();
  checks.savedLayoutReopensSameDocuments = JSON.stringify(state.windows.map((/** @type {any} */ w) => w.state.document).sort()) === JSON.stringify(kept);

  // Whiteboard: draw, zoom with Control and the wheel, and the camera is kept in the window.
  await t.open("space=workspace&wsClear=1&wsOpen=whiteboard&wsLayout=focus");
  await t.sleep(800);
  await clickReady("[data-testid=library-new]");
  await t.sleep(400);
  await t.key("Return");
  for (let wait = 0; wait < 30 && !(await t.has('[data-testid=board-canvas] canvas')); wait++) await t.sleep(200);
  const board = await t.rect('[data-testid=board-canvas]');
  results.boardStroke = await pen('[data-testid=board-canvas] canvas[aria-label="Writing surface"]', wave(board.width / 2 - 150, board.height / 2, 120));
  const mid = { x: Math.round(board.x + board.width / 2), y: Math.round(board.y + board.height / 2) };
  for (let i = 0; i < 6; i++) await t.wheel(mid, 0, 8, ["control"]);
  await t.sleep(700);
  state = await t.workspace();
  checks.boardZoomKeptInWindow = typeof state.windows[0]?.state?.bz === "number" && state.windows[0].state.bz !== 1;
  checks.boardInks = (await inked()) > 30;
  await t.shot("notes-06-whiteboard");

  // The Resource Shelf lists everything made above and opens each in its own tool.
  await t.open("space=workspace&wsClear=1&wsOpen=resources");
  await t.sleep(900);
  results.shelfRows = await t.count("[data-testid^=shelf-]");
  checks.shelfListsLibrary = results.shelfRows >= 4;
  await clickReady("[data-testid=shelf-pdf]");
  await t.sleep(900);
  checks.shelfOpensDocument = (await t.workspace()).windows.some((/** @type {any} */ w) => w.tool === "pdfs" && typeof w.state.document === "string");
  await t.shot("notes-07-shelf");

  // The command palette finds a note by its text and opens it.
  await t.open("space=home");
  await t.sleep(900);
  await clickReady("[data-testid=palette-open]");
  for (let wait = 0; wait < 30 && !(await t.has("[data-testid=command-palette]")); wait++) await t.sleep(200);
  // The field takes focus a moment after the palette appears; keys sent before that are lost.
  for (let wait = 0; wait < 30 && !(await js(`document.activeElement?.getAttribute('aria-label') === 'Search Sylf'`)); wait++) await t.sleep(100);
  await typeText("origin");
  await t.sleep(300);
  checks.paletteTypedQuery = await js(`document.activeElement?.value === 'origin'`);
  await t.sleep(300);
  await t.shot("notes-08-command-palette");
  await t.key("Return");
  await t.sleep(1500);
  state = await t.workspace();
  checks.paletteOpensNoteByText = state.windows.some((/** @type {any} */ w) => w.state.title === "Complex numbers");
  await t.resize(420, 800);
  await t.open("space=workspace&theme=cozy&mode=dark&accent=ffae80&night=192923");
  const compactNote = t.windowSel((await t.workspace()).focused);
  await clickReady(`${compactNote} [data-testid=note-mode-write]`);
  await clickReady(`${compactNote} ${label("Writing tools")}`);
  await t.sleep(350);
  checks.compactWritingToolsStayReachable = await t.has('[role=dialog][aria-label="Writing tools"] [aria-label="Eraser"]')
    && await t.has('[role=dialog][aria-label="Writing tools"] [aria-label^="Colour #"]');
  await t.shot("notes-09-compact-writing");
  await t.key("Escape");
  await t.sleep(250);
  await clickReady(`${compactNote} ${label("Document options")}`);
  await menuItem("Full screen");
  await t.sleep(450);
  checks.compactPageOnlyCanExit = (await t.has(`${compactNote} ${label("Exit full screen")}`))
    && !(await t.has(`${compactNote} [data-testid^=window-bar-]`));
  await clickReady(`${compactNote} [data-testid=document-page-only]`);
}
