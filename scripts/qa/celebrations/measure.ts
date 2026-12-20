/** ?measure=1 with ?play=…: replays the sequence from a press and reports how evenly its frames came. Needs a visible tab. */
export async function measure(seconds: number) {
  const until = async (ready: () => unknown) => { while (!ready()) await new Promise((next) => setTimeout(next, 50)); };
  const dialog = () => document.querySelector("[role=dialog]");
  await until(dialog);
  // The first run warms the page up; close it and measure the second, which is started the way a person would.
  await new Promise((next) => setTimeout(next, 600));
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await until(() => !dialog());
  await new Promise((next) => setTimeout(next, 600));
  const size = () => { const canvas = dialog()?.querySelector("canvas"); return canvas ? `${canvas.width}x${canvas.height}` : "none"; };
  const gaps: [number, number][] = [];
  const pressed = performance.now();
  [...document.querySelectorAll("button")].find((button) => button.textContent === "Play again")?.click();
  let first = "";
  let last = "";
  let before = pressed;
  while (performance.now() - pressed < seconds * 1000) {
    const now = await new Promise<number>(requestAnimationFrame);
    gaps.push([now - before, now - pressed]);
    before = now;
    if (size() !== "none") { first ||= size(); last = size(); }
  }
  const sorted = gaps.map(([gap]) => gap).sort((a, b) => a - b);
  const share = (part: number) => Math.round(sorted[Math.floor(sorted.length * part)] * 10) / 10;
  const output = document.createElement("output");
  output.id = "measured";
  output.style.cssText = "position:fixed;left:4px;bottom:4px;z-index:2147483647;background:#000;color:#fff;font:12px monospace;padding:4px";
  output.textContent = `measured ${JSON.stringify({
    visible: document.visibilityState, frames: gaps.length, perSecond: Math.round(gaps.length / seconds), median: share(0.5), p95: share(0.95), p99: share(0.99), drawn: `${first} then ${last}`,
    slow: gaps.filter(([gap]) => gap > 34).map(([gap, at]) => `${Math.round(gap)}ms@${(at / 1000).toFixed(2)}s`).slice(0, 14),
  })}`;
  document.body.append(output);
}
