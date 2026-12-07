import { describe, expect, it } from "vitest";
import { SVG_LIMITS, SVG_TAGS, readColor, sanitizeSvg, svgFrame, themePaint, type SvgChild, type SvgNode } from "@/lib/ai/sylvie/rich/svg-sanitize";

/** Every element and attribute left in a tree, so a test can assert nothing unsafe survived anywhere in it. */
function walk(node: SvgNode, out: { tags: string[]; attrs: [string, string][]; text: string[] } = { tags: [], attrs: [], text: [] }) {
  out.tags.push(node.tag);
  out.attrs.push(...Object.entries(node.attrs));
  for (const child of node.children as SvgChild[]) { if ("text" in child) out.text.push(child.text); else walk(child, out); }
  return out;
}
const SAFE_ATTRIBUTE = /^(?!on)(?!.*href)(?!style$)[a-zA-Z][a-zA-Z0-9-]*$/;
function assertSafe(node: SvgNode | null) {
  expect(node).not.toBeNull();
  const { tags, attrs } = walk(node!);
  for (const tag of tags) expect(SVG_TAGS as readonly string[]).toContain(tag);
  for (const [name, value] of attrs) {
    expect(name).toMatch(SAFE_ATTRIBUTE);
    expect(value.toLowerCase()).not.toMatch(/javascript:|data:|https?:|expression\(|<|>/);
    const urls = value.match(/url\([^)]*\)/g) ?? [];
    for (const url of urls) expect(url).toMatch(/^url\(\s*#[A-Za-z][\w-]*\s*\)$/);
  }
}

describe("sanitizeSvg", () => {
  it("keeps a plain diagram: shapes, text, a marker and a gradient", () => {
    const svg = sanitizeSvg(`<?xml version="1.0"?>
      <!-- a block on a slope -->
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120" width="200" height="120">
        <defs>
          <marker id="arrow" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="currentColor"/></marker>
          <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#4060ff"/><stop offset="100%" stop-color="#4060ff" stop-opacity="0"/></linearGradient>
        </defs>
        <polygon points="10,110 190,110 190,30" fill="url(#fade)" stroke="black" stroke-width="2"/>
        <rect x="100" y="50" width="30" height="20" transform="rotate(-24 115 60)" fill="none" stroke="currentColor"/>
        <line x1="115" y1="60" x2="115" y2="100" stroke="red" marker-end="url(#arrow)"/>
        <text x="120" y="105" font-size="10" text-anchor="start">mg &amp; R</text>
      </svg>`);
    assertSafe(svg);
    const { tags, text } = walk(svg!);
    expect(tags).toEqual(["svg", "defs", "marker", "path", "linearGradient", "stop", "stop", "polygon", "rect", "line", "text"]);
    expect(text).toEqual(["mg & R"]);
    expect(svg!.attrs).toEqual({ viewBox: "0 0 200 120", width: "200", height: "120" });
    const line = svg!.children[3] as SvgNode;
    expect(line.attrs).toMatchObject({ stroke: "red", "marker-end": "url(#arrow)" });
  });

  it("drops scripts, foreign content, images, uses, styles and animation, with their children", () => {
    const svg = sanitizeSvg(`<svg viewBox="0 0 10 10">
      <script>alert(1)</script><SCRIPT>alert(2)</SCRIPT><svg:script>alert(3)</svg:script>
      <foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><img src=x onerror=alert(4) /></div></foreignObject>
      <image href="https://tracker.example/p.png" width="10" height="10"/>
      <use href="https://evil.example/s.svg#a"/><use href="#a"/>
      <style>rect { fill: url(https://evil.example/x) }</style>
      <set attributeName="href" to="javascript:alert(5)"/><animate attributeName="x" values="0;1"/>
      <iframe src="https://evil.example"></iframe>
      <rect width="4" height="4"/>
    </svg>`);
    assertSafe(svg);
    expect(walk(svg!).tags).toEqual(["svg", "rect"]);
  });

  it("drops event handlers, links and remote or script URLs from attributes", () => {
    const svg = sanitizeSvg(`<svg onload="alert(1)" viewBox="0 0 10 10">
      <rect onclick="alert(2)" onmouseover="alert(3)" width="4" height="4" fill="url(https://evil.example/x)" stroke="url(#ok)"/>
      <path d="M0 0 L1 1" xlink:href="javascript:alert(4)" href="javascript:alert(5)" marker-end="url(javascript:alert(6))"/>
      <circle r="2" fill="javascript:alert(7)" stroke="expression(alert(8))" transform="url(#x)"/>
    </svg>`);
    assertSafe(svg);
    const [rect, path, circle] = svg!.children as SvgNode[];
    expect(rect!.attrs).toEqual({ width: "4", height: "4", stroke: "url(#ok)" });
    expect(path!.attrs).toEqual({ d: "M0 0 L1 1" });
    expect(circle!.attrs).toEqual({ r: "2" });
  });

  it("keeps a link's content but not the link", () => {
    const svg = sanitizeSvg(`<svg><a href="javascript:alert(1)"><text x="1" y="5">hi</text></a></svg>`);
    assertSafe(svg);
    expect(walk(svg!).tags).toEqual(["svg", "text"]);
    expect(walk(svg!).text).toEqual(["hi"]);
  });

  it("reads a style attribute as separate attributes, each checked", () => {
    const svg = sanitizeSvg(`<svg><rect style="fill: red; stroke:url(https://evil.example); behavior: url(x.htc); stroke-width: 2; -moz-binding: url(x)" width="1" height="1"/></svg>`);
    assertSafe(svg);
    expect((svg!.children[0] as SvgNode).attrs).toEqual({ width: "1", height: "1", fill: "red", "stroke-width": "2" });
  });

  it("refuses doctypes and entity declarations outright", () => {
    expect(sanitizeSvg(`<!DOCTYPE svg [<!ENTITY lol "lol">]><svg><text>&lol;</text></svg>`)).toBeNull();
    expect(sanitizeSvg(`<svg><!ENTITY x "y"><rect/></svg>`)).toBeNull();
  });

  it("refuses anything that is not one well-formed svg element", () => {
    for (const bad of [
      "", "not svg", "<html><svg/></html>", "text before <svg/>", "<svg/><svg/>", "<svg/> after", "<svg><rect></svg>", "<svg><rect/></g></svg>",
      "<svg><rect width=\"1\"", "<svg><!-- never closed <rect/></svg>", "<svg><rect x=\"1\"y=\"2\"/></svg>", "<svg", "<svg><g>", "<svg><?php echo 1 ?></svg>",
    ]) expect(sanitizeSvg(bad), bad).toBeNull();
    expect(sanitizeSvg(undefined as unknown as string)).toBeNull();
  });

  it("refuses drawings past the size, node and depth limits", () => {
    expect(sanitizeSvg(`<svg>${" ".repeat(SVG_LIMITS.chars)}</svg>`)).toBeNull();
    expect(sanitizeSvg(`<svg>${"<rect/>".repeat(SVG_LIMITS.nodes)}</svg>`)).toBeNull();
    expect(sanitizeSvg(`<svg>${"<rect/>".repeat(SVG_LIMITS.nodes - 1)}</svg>`)).not.toBeNull();
    expect(sanitizeSvg(`<svg>${"<g>".repeat(SVG_LIMITS.depth)}${"</g>".repeat(SVG_LIMITS.depth)}</svg>`)).toBeNull();
    expect(sanitizeSvg(`<svg>${"<g>".repeat(SVG_LIMITS.depth - 2)}${"</g>".repeat(SVG_LIMITS.depth - 2)}</svg>`)).not.toBeNull();
    expect(sanitizeSvg(`<svg><rect ${Array.from({ length: 65 }, (_, index) => `data-${index}="1"`).join(" ")}/></svg>`)).toBeNull();
  });

  it("reads a large drawing quickly", () => {
    const body = Array.from({ length: 400 }, (_, index) => `<rect x="${index}" y="${index}" width="10" height="10" fill="#abcdef" stroke="black"/>`).join("");
    const started = performance.now();
    const svg = sanitizeSvg(`<svg viewBox="0 0 500 500">${body}</svg>`);
    expect(svg?.children).toHaveLength(400);
    expect(performance.now() - started).toBeLessThan(250);
  });

  it("decodes only safe entities and drops text outside text elements", () => {
    const svg = sanitizeSvg(`<svg><g>stray words<text>a &lt;b&gt; &#x41;&#66; &#0;&unknown;<![CDATA[ & raw ]]></text></g></svg>`);
    expect(walk(svg!).text).toEqual(["a <b> AB &unknown;", " & raw "]);
  });

  it("keeps bare comparison '<' inside text labels while still dropping tags, and allows local radialGradient/clipPath", () => {
    const svg = sanitizeSvg(`<svg viewBox="0 0 100 50"><defs><radialGradient id="glow" cx="50%" cy="50%" r="50%" fx="30%" fy="30%"><stop offset="0%" stop-color="CurrentColor"/></radialGradient><clipPath id="box"><rect width="50" height="50"/></clipPath></defs><g clip-path="url(#box)" fill="url(#glow)" stroke="NONE"><text x="5" y="20">T < 300 K<script>alert(1)</script></text></g><rect clip-path="url(https://evil.example/c)" width="5" height="5"/></svg>`);
    assertSafe(svg);
    expect(walk(svg!).text).toEqual(["T < 300 K"]);
    expect((svg!.children[2] as SvgNode).attrs).toEqual({ width: "5", height: "5" });
  });

  it("rejects malformed values for kept attributes", () => {
    const svg = sanitizeSvg(`<svg viewBox="0 0 -1 10"><rect x="1e3" y="ten" width="5%" height="5px" opacity="2" transform="translate(1,2) scale(2)" id="ok-id" stroke-dasharray="4 2"/><path d="M0 0 C 1 1 2 2 3 3 Q 9 9 0 0 expression"/><g id="1bad" fill="notacolour"/></svg>`);
    expect(svg!.attrs).toEqual({});
    const [rect, path, group] = svg!.children as SvgNode[];
    expect(rect!.attrs).toEqual({ x: "1e3", width: "5%", height: "5px", transform: "translate(1,2) scale(2)", id: "ok-id", "stroke-dasharray": "4 2" });
    expect(path!.attrs).toEqual({});
    expect(group!.attrs).toEqual({});
  });
});

describe("svgFrame and themePaint", () => {
  it("lays a drawing out by its viewBox, else its size, else 300 by 150", () => {
    expect(svgFrame(sanitizeSvg(`<svg viewBox="10 20 400 200"/>`)!)).toEqual({ x: 10, y: 20, width: 400, height: 200 });
    expect(svgFrame(sanitizeSvg(`<svg width="80" height="40"/>`)!)).toEqual({ x: 0, y: 0, width: 80, height: 40 });
    expect(svgFrame(sanitizeSvg(`<svg width="100%" height="40"/>`)!)).toEqual({ x: 0, y: 0, width: 300, height: 150 });
  });
  it("maps ink and paper to the theme and keeps every real colour", () => {
    const theme = { ink: "#eeeeee", surface: "#202020" };
    expect(themePaint("currentColor", theme)).toBe("#eeeeee");
    expect(themePaint("BLACK", theme)).toBe("#eeeeee");
    expect(themePaint("#000000", theme)).toBe("#eeeeee");
    expect(themePaint("#FFF", theme)).toBe("#202020");
    expect(themePaint("white", theme)).toBe("#202020");
    for (const kept of ["red", "#dc2626", "#2563eb", "#16a34a", "rgb(124, 58, 237)", "none", "url(#fade)", "transparent"]) expect(themePaint(kept, theme)).toBe(kept);
  });
  it("reads every grey as an amount of ink, so a drawing made for white paper reads on a dark theme", () => {
    // A real DeepSeek drawing (14 November 2026) used Tailwind slate greys meant for white paper.
    const dark = { ink: "#ffffff", surface: "#000000" };
    expect(themePaint("#808080", dark)).toBe("#7f7f7f");
    const slateText = readColor(themePaint("#334155", dark))!;
    const nearWhiteFill = readColor(themePaint("#eef2f6", dark))!;
    expect(slateText[0]).toBeGreaterThan(170);
    expect(nearWhiteFill[0]).toBeLessThan(20);
    // On white paper with black ink, a grey stays (almost exactly) where it was.
    const light = { ink: "#000000", surface: "#ffffff" };
    const kept = readColor(themePaint("#475569", light))!;
    expect(Math.abs(kept[0] - 0x55)).toBeLessThan(12);
    // Alpha is kept, and an unreadable theme falls back to plain ink or surface.
    expect(themePaint("rgba(0, 0, 0, 0.5)", dark)).toBe("rgba(255, 255, 255, 0.5)");
    expect(themePaint("#11111180", dark)).toMatch(/^rgba\(\d+, \d+, \d+, 0\.502\)$/);
    expect(themePaint("#222", { ink: "oklch(0.9 0 0)", surface: "oklch(0.2 0 0)" })).toBe("oklch(0.9 0 0)");
  });
  it("reads colours in the forms a drawing uses, and refuses the rest", () => {
    expect(readColor("#abc")).toEqual([0xaa, 0xbb, 0xcc, 1]);
    expect(readColor("#aabbcc80")?.[3]).toBeCloseTo(0.502, 3);
    expect(readColor("rgb(10%, 20%, 30%)")).toEqual([25.5, 51, 76.5, 1]);
    expect(readColor("rgba(1, 2, 3, 0.4)")).toEqual([1, 2, 3, 0.4]);
    expect(readColor("SlateGray")).toEqual([0x70, 0x80, 0x90, 1]);
    for (const bad of ["red", "#12", "hsl(1, 2%, 3%)", "rgb(1,2)", "url(#x)"]) expect(readColor(bad)).toBeNull();
  });
});
