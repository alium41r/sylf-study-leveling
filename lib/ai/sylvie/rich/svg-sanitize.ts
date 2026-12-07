// Sylvie's drawings, made safe. A model writes SVG text, and SVG can carry scripts, remote images, links, styles and references to other documents, so
// the text is never handed to an SVG renderer. Instead a small reader turns it into a tree, keeps only the elements and attributes on the allowlist below,
// checks every kept value against a strict pattern, and drops everything else (with its children). The renderer builds react-native-svg components from
// that tree, so nothing the model wrote is ever parsed by a browser. Anything malformed, too big or too deep is refused as a whole, and the caller shows the
// source as code instead. A DOCTYPE is refused outright, because it can declare entities.

export const SVG_LIMITS = { chars: 40_000, nodes: 2_000, depth: 24, text: 400, path: 12_000 } as const;

export const SVG_TAGS = ["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "defs", "marker", "linearGradient", "radialGradient", "clipPath", "stop"] as const;
export type SvgTag = (typeof SVG_TAGS)[number];
export interface SvgNode { tag: SvgTag; attrs: Record<string, string>; children: SvgChild[] }
export type SvgChild = SvgNode | { text: string };

const TAGS = new Set<string>(SVG_TAGS);
/** Elements whose content is kept when the element itself is not: a link around a shape keeps the shape and loses the link. */
const UNWRAP = new Set(["a"]);
/** Only these hold text. Text anywhere else is layout whitespace or stray, and is dropped. */
const TEXT_TAGS = new Set(["text", "tspan"]);

const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;
const LENGTH = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?(?:px|%|em)?$/;
const NUMBERS = /^[-+0-9.eE,\s]*$/;
const UNIT = (value: string) => NUMBER.test(value) && Number(value) >= 0 && Number(value) <= 1;
const LOCAL_URL = /^url\(\s*#([A-Za-z][\w-]{0,63})\s*\)$/;
const HEX = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const FUNCTION_COLOR = /^(?:rgb|rgba|hsl|hsla)\(\s*[-+0-9.%\s,/]*\)$/;
/** Named colours a drawing may use. An unknown name is dropped rather than passed to a renderer that may not know it. */
const NAMED_COLORS = new Set(("black white red green blue yellow orange purple pink brown gray grey cyan magenta navy teal maroon olive lime aqua fuchsia silver gold indigo violet "
  + "crimson coral salmon tomato orchid plum tan khaki beige ivory lavender turquoise skyblue steelblue royalblue darkblue darkred darkgreen darkorange lightblue "
  + "lightgreen lightgray lightgrey darkgray darkgrey dimgray slategray forestgreen seagreen firebrick chocolate sienna goldenrod orangered hotpink deeppink "
  + "mediumpurple rebeccapurple transparent").split(" "));
const named = (value: string) => NAMED_COLORS.has(value.toLowerCase());
const paint = (value: string) => { const low = value.toLowerCase(); return low === "none" || low === "currentcolor" || HEX.test(value) || FUNCTION_COLOR.test(value) || LOCAL_URL.test(value) || named(value); };
const color = (value: string) => value.toLowerCase() === "currentcolor" || HEX.test(value) || FUNCTION_COLOR.test(value) || named(value);
const oneOf = (...values: string[]) => (value: string) => values.includes(value);
const TRANSFORM = /^(?:\s*(?:matrix|translate|scale|rotate|skewX|skewY)\s*\([-+0-9.eE,\s]*\)\s*,?)+\s*$/;

/** Every attribute that may survive, with the test its value must pass. Kebab-case, as SVG writes them. */
const ATTRIBUTES: Record<string, (value: string) => boolean> = {
  x: LENGTH.test.bind(LENGTH), y: LENGTH.test.bind(LENGTH), x1: LENGTH.test.bind(LENGTH), y1: LENGTH.test.bind(LENGTH), x2: LENGTH.test.bind(LENGTH), y2: LENGTH.test.bind(LENGTH),
  cx: LENGTH.test.bind(LENGTH), cy: LENGTH.test.bind(LENGTH), fx: LENGTH.test.bind(LENGTH), fy: LENGTH.test.bind(LENGTH), r: LENGTH.test.bind(LENGTH), rx: LENGTH.test.bind(LENGTH), ry: LENGTH.test.bind(LENGTH), dx: LENGTH.test.bind(LENGTH), dy: LENGTH.test.bind(LENGTH),
  width: LENGTH.test.bind(LENGTH), height: LENGTH.test.bind(LENGTH),
  d: (value) => value.length <= SVG_LIMITS.path && /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]*$/.test(value),
  points: (value) => value.length <= SVG_LIMITS.path && NUMBERS.test(value),
  viewBox: (value) => { const parts = value.trim().split(/[\s,]+/); return parts.length === 4 && parts.every((part) => NUMBER.test(part)) && Number(parts[2]) > 0 && Number(parts[3]) > 0; },
  preserveAspectRatio: (value) => /^(?:none|x(?:Min|Mid|Max)Y(?:Min|Mid|Max))(?:\s+(?:meet|slice))?$/.test(value.trim()),
  fill: paint, stroke: paint, "stop-color": color,
  "stroke-width": LENGTH.test.bind(LENGTH), "stroke-dasharray": (value) => value === "none" || (value.length <= 80 && NUMBERS.test(value)),
  "stroke-linecap": oneOf("butt", "round", "square"), "stroke-linejoin": oneOf("miter", "round", "bevel"),
  opacity: UNIT, "fill-opacity": UNIT, "stroke-opacity": UNIT, "stop-opacity": UNIT,
  transform: (value) => value.length <= 300 && TRANSFORM.test(value),
  "font-size": LENGTH.test.bind(LENGTH), "font-weight": oneOf("normal", "bold", "100", "200", "300", "400", "500", "600", "700", "800", "900"), "font-style": oneOf("normal", "italic"),
  "text-anchor": oneOf("start", "middle", "end"), "dominant-baseline": oneOf("auto", "middle", "central", "hanging", "alphabetic", "text-top", "text-bottom"),
  "marker-start": (value) => value === "none" || LOCAL_URL.test(value), "marker-mid": (value) => value === "none" || LOCAL_URL.test(value), "marker-end": (value) => value === "none" || LOCAL_URL.test(value),
  "clip-path": (value) => value === "none" || LOCAL_URL.test(value),
  "fill-rule": oneOf("nonzero", "evenodd"), "clip-rule": oneOf("nonzero", "evenodd"),
  markerWidth: LENGTH.test.bind(LENGTH), markerHeight: LENGTH.test.bind(LENGTH), refX: LENGTH.test.bind(LENGTH), refY: LENGTH.test.bind(LENGTH),
  orient: (value) => value === "auto" || value === "auto-start-reverse" || NUMBER.test(value), markerUnits: oneOf("strokeWidth", "userSpaceOnUse"),
  gradientUnits: oneOf("userSpaceOnUse", "objectBoundingBox"), offset: LENGTH.test.bind(LENGTH),
  id: (value) => /^[A-Za-z][\w-]{0,63}$/.test(value),
};

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: "\"", apos: "'", nbsp: " ", minus: "−", times: "×", deg: "°" };
function decode(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-zA-Z]{2,8});/g, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1] === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) && code !== 0xfffe && code !== 0xffff ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[name] ?? whole;
  });
}

/** Keeps what the allowlist accepts. A `style="a: b; c: d"` attribute is read as separate attributes and each goes through the same tests. */
function cleanAttributes(raw: [string, string][]): Record<string, string> {
  const attrs: Record<string, string> = {};
  const keep = (name: string, value: string) => {
    const trimmed = value.trim();
    const test = ATTRIBUTES[name];
    if (test && !(name in attrs) && trimmed && test(trimmed)) attrs[name] = trimmed;
  };
  for (const [name, value] of raw) if (name !== "style") keep(name, decode(value));
  const style = raw.find(([name]) => name === "style")?.[1];
  if (style && style.length <= 1000) for (const rule of decode(style).split(";")) { const at = rule.indexOf(":"); if (at > 0) keep(rule.slice(0, at).trim(), rule.slice(at + 1)); }
  return attrs;
}

// Sticky patterns, read in place, so a long drawing is never copied while it is read.
const NAME = /[A-Za-z_][-A-Za-z0-9_.:]*/y;
const ATTRIBUTE = /\s+([A-Za-z_:][-A-Za-z0-9_.:]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`/]+)))?/y;
const TAG_END = /\s*(\/?)>/y;
const END_TAG = /<\/\s*([A-Za-z_][-A-Za-z0-9_.:]*)\s*>/y;
const sticky = (pattern: RegExp, text: string, at: number) => { pattern.lastIndex = at; return pattern.exec(text); };

/**
 * Reads SVG text into the safe tree, or returns null when the text is not one well-formed `<svg>` element within the limits. Never throws.
 */
export function sanitizeSvg(source: string): SvgNode | null {
  if (typeof source !== "string" || source.length > SVG_LIMITS.chars) return null;
  const text = source.trim();
  // Each open element: the kept node (null when dropped) and whether it or an ancestor was dropped.
  const stack: { name: string; node: SvgNode | null; dropped: boolean; unwrapped: boolean }[] = [];
  let root: SvgNode | null = null;
  let closedRoot = false;
  let nodes = 0;
  let at = 0;
  const parent = () => { for (let index = stack.length - 1; index >= 0; index--) { const entry = stack[index]!; if (entry.dropped && !entry.unwrapped) return null; if (entry.node) return entry.node; } return null; };
  while (at < text.length) {
    if (text[at] !== "<") {
      const end = text.indexOf("<", at);
      const raw = text.slice(at, end === -1 ? text.length : end);
      at = end === -1 ? text.length : end;
      if (!stack.length) { if (raw.trim()) return null; continue; }
      const holder = parent();
      if (holder && TEXT_TAGS.has(holder.tag) && raw.trim()) {
        const piece = decode(raw).replace(/\s+/g, " ");
        const prev = holder.children.at(-1);
        if (prev && "text" in prev && prev.text.endsWith("<")) prev.text = `${prev.text}${piece}`.slice(0, SVG_LIMITS.text);
        else holder.children.push({ text: piece.slice(0, SVG_LIMITS.text) });
      }
      continue;
    }
    if (text.startsWith("<!--", at)) { const end = text.indexOf("-->", at + 4); if (end === -1) return null; at = end + 3; continue; }
    if (text.startsWith("<![CDATA[", at)) {
      const end = text.indexOf("]]>", at + 9);
      if (end === -1 || !stack.length) return null;
      const holder = parent();
      const raw = text.slice(at + 9, end);
      if (holder && TEXT_TAGS.has(holder.tag) && raw.trim()) holder.children.push({ text: raw.replace(/\s+/g, " ").slice(0, SVG_LIMITS.text) });
      at = end + 3;
      continue;
    }
    if (text.startsWith("<!", at)) return null; // DOCTYPE, ENTITY and anything like them.
    if (text.startsWith("<?", at)) { if (stack.length || root) return null; const end = text.indexOf("?>", at + 2); if (end === -1) return null; at = end + 2; continue; }
    if (text.startsWith("</", at)) {
      const match = sticky(END_TAG, text, at);
      const open = stack.pop();
      if (!match || !open || match[1] !== open.name) return null;
      at += match[0].length;
      if (!stack.length) closedRoot = true;
      continue;
    }
    // Inside <text>/<tspan>, a bare "<" not starting a tag/comment/directive (like "T < 300 K") is literal comparison text.
    const holderForLt = stack.length ? parent() : null;
    if (holderForLt && TEXT_TAGS.has(holderForLt.tag) && !/[A-Za-z_/!?]/.test(text[at + 1] ?? "")) {
      const prev = holderForLt.children.at(-1);
      if (prev && "text" in prev && prev.text.length < SVG_LIMITS.text) prev.text = `${prev.text}<`.slice(0, SVG_LIMITS.text);
      else holderForLt.children.push({ text: "<" });
      at++;
      continue;
    }
    // An opening tag.
    if (closedRoot) return null;
    const name = sticky(NAME, text, at + 1)?.[0];
    if (!name || name.length > 100) return null;
    let cursor = at + 1 + name.length;
    const raw: [string, string][] = [];
    for (let attribute = sticky(ATTRIBUTE, text, cursor); attribute; attribute = sticky(ATTRIBUTE, text, cursor)) {
      if (raw.length >= 64) return null;
      raw.push([attribute[1]!, attribute[2] ?? attribute[3] ?? attribute[4] ?? ""]);
      cursor += attribute[0].length;
    }
    const close = sticky(TAG_END, text, cursor);
    if (!close) return null;
    at = cursor + close[0].length;
    const selfClosing = close[1] === "/";
    if (++nodes > SVG_LIMITS.nodes || stack.length >= SVG_LIMITS.depth) return null;
    const local = name.includes(":") ? name.slice(name.indexOf(":") + 1) : name;
    let node: SvgNode | null = null;
    let dropped = true;
    let unwrapped = false;
    if (!stack.length) {
      if (local !== "svg" || root) return null;
      node = root = { tag: "svg", attrs: cleanAttributes(raw), children: [] };
      dropped = false;
    } else if (TAGS.has(local) && local !== "svg" && !name.includes(":")) {
      const holder = parent();
      if (holder) { node = { tag: local as SvgTag, attrs: cleanAttributes(raw), children: [] }; holder.children.push(node); dropped = false; }
    } else if (UNWRAP.has(local)) unwrapped = true;
    if (!selfClosing) stack.push({ name, node, dropped, unwrapped });
    else if (!stack.length) closedRoot = true;
  }
  return root && closedRoot && !stack.length ? root : null;
}

/** The box a drawing is laid out in: its viewBox, else its width and height, else the SVG default of 300 by 150. */
export function svgFrame(root: SvgNode): { x: number; y: number; width: number; height: number } {
  const box = root.attrs.viewBox?.split(/[\s,]+/).map(Number);
  if (box && box.length === 4 && box.every(Number.isFinite) && box[2]! > 0 && box[3]! > 0) return { x: box[0]!, y: box[1]!, width: box[2]!, height: box[3]! };
  const width = Number.parseFloat(root.attrs.width ?? "");
  const height = Number.parseFloat(root.attrs.height ?? "");
  const plain = (value: string | undefined) => value !== undefined && !value.endsWith("%");
  if (plain(root.attrs.width) && plain(root.attrs.height) && width > 0 && height > 0) return { x: 0, y: 0, width, height };
  return { x: 0, y: 0, width: 300, height: 150 };
}

/** Named greys, read as amounts of ink like any other neutral. Every other name is a colour and is kept. */
const NAMED_NEUTRALS: Record<string, string> = { black: "#000000", white: "#ffffff", gray: "#808080", grey: "#808080", silver: "#c0c0c0", lightgray: "#d3d3d3", lightgrey: "#d3d3d3", darkgray: "#a9a9a9", darkgrey: "#a9a9a9", dimgray: "#696969", slategray: "#708090" };
/** A colour whose channels differ by no more than this (of 255) reads as grey: ink on paper, not a colour the drawing means. */
const NEUTRAL_SPREAD = 51;

/** Reads #rgb, #rgba, #rrggbb, #rrggbbaa and rgb()/rgba() into channels (0 to 255) and alpha (0 to 1), or null. */
export function readColor(value: string): [number, number, number, number] | null {
  const key = value.trim().toLowerCase();
  const named = NAMED_NEUTRALS[key];
  if (named) return readColor(named);
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(key)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((digit) => digit + digit).join("") : hex;
    const channel = (at: number) => parseInt(full.slice(at, at + 2), 16);
    return [channel(0), channel(2), channel(4), full.length === 8 ? channel(6) / 255 : 1];
  }
  const rgb = /^rgba?\(\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*[,\s]\s*([\d.]+%?)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/.exec(key);
  if (!rgb) return null;
  const part = (text: string, scale: number) => Math.min(scale, Math.max(0, text.endsWith("%") ? (Number.parseFloat(text) / 100) * scale : Number.parseFloat(text)));
  const alpha = rgb[4] === undefined ? 1 : part(rgb[4], 1);
  const channels = [part(rgb[1]!, 255), part(rgb[2]!, 255), part(rgb[3]!, 255)];
  return channels.every(Number.isFinite) && Number.isFinite(alpha) ? [channels[0]!, channels[1]!, channels[2]!, alpha] : null;
}

const toHex = (channels: number[]) => `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;

/**
 * The theme's colour for a paint the model chose. A model draws for white paper, so its greys are read as amounts of ink on that paper: black and
 * `currentColor` become the theme's ink, white becomes the surface the drawing sits on, and every grey between (slate text, a light fill) lands the same
 * share of the way from ink to surface. A drawing made for white paper then reads the same in dark mode and with custom colours. Real colours (a red
 * force arrow, a blue label), `none` and local gradients are kept exactly as written. Alpha is kept.
 */
export function themePaint(value: string, theme: { ink: string; surface: string }): string {
  if (value.trim().toLowerCase() === "currentcolor") return theme.ink;
  const color = readColor(value);
  if (!color) return value;
  const [red, green, blue, alpha] = color;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);
  if (spread > NEUTRAL_SPREAD) return value;
  const ink = readColor(theme.ink);
  const paper = readColor(theme.surface);
  const lightness = (Math.max(red, green, blue) + Math.min(red, green, blue)) / 2 / 255;
  if (!ink || !paper) return lightness < 0.5 ? theme.ink : theme.surface;
  const mixed = [0, 1, 2].map((index) => ink[index]! + (paper[index]! - ink[index]!) * lightness);
  return alpha < 1 ? `rgba(${mixed.map(Math.round).join(", ")}, ${+alpha.toFixed(3)})` : toHex(mixed);
}
