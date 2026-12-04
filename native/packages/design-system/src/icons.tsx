// Sylf's original icon set, drawn on a 20-unit grid. Each glyph is a line drawing plus (usually) exactly one filled
// mark: the system's Marker in miniature. It takes the theme's marker shape, and lights up in the accent when active.
//
// The Liquid set (icon style "liquid") redraws the glyphs that have a body as soft, rounded volumes of glass: each gets
// a translucent body lit from above, behind the same line, and its mark becomes a glossy droplet. Glyphs without a body
// (arrows, chevrons, text tools) keep their line, which the style draws round-capped.
import { memo, useId } from "react";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { useTheme } from "./theme/context";
import { svgId } from "./logic/svg-id";

interface Glyph { d: string; mark?: [number, number] }

const glyphs = {
  today: { d: "M2.5 14.5h15M5.5 14.5a4.5 4.5 0 0 1 9 0M4.5 17.5h11", mark: [10, 5] },
  focus: { d: "M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4", mark: [10, 10] },
  circle: { d: "M12.5 10a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12.5 5.2a5 5 0 0 1 0 9.6", mark: [14.75, 10] },
  progress: { d: "M4 17.5v-5M10 17.5V8.5M16 17.5V6.5", mark: [16, 3] },
  notes: { d: "M4.5 2.5h7.5l3.5 3.5v11.5h-11ZM12 2.5V6h3.5M9.5 10.5h3.5M7 14h6", mark: [7.25, 10.5] },
  paper: { d: "M4.5 2.5h7.5l3.5 3.5v11.5h-11ZM12 2.5V6h3.5" },
  pdf: { d: "M4.5 17.5v-15h7.5l3.5 3.5v11.5ZM12 2.5V6h3.5M7 6.5h2M7 14.5h6", mark: [10, 10.5] },
  whiteboard: { d: "M2.5 3.5h15v10h-15ZM7.5 13.5l-2 4M12.5 13.5l2 4M6 7.5h4", mark: [13.5, 9.5] },
  planner: { d: "M8.5 5h9M8.5 10h9M8.5 15h9M3 14h2.5v2.5H3ZM3 9h2.5v2.5H3Z", mark: [4.25, 5] },
  calendar: { d: "M3 5h14v12.5H3ZM3 9h14M7 2.5V6M13 2.5V6", mark: [12.5, 13] },
  timer: { d: "M16.5 11.25a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM8 2.5h4M10 4.75v2.5", mark: [10, 11.25] },
  sylvie: { d: "M9 4c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7Z", mark: [15.5, 3.5] },
  calculator: { d: "M4.5 2.5h11v15h-11ZM7.5 6h5M7.5 10h.8M7.5 14h.8M11.7 14h.8", mark: [12, 10] },
  audio: { d: "M3.5 8v4M7 5v10M10.5 7.5v5M14 8.5v3M17 9.25v1.5", mark: [14, 5] },
  resources: { d: "M3 7h14v10.5H3ZM5 7V4.5h10V7M7.5 2.5h5", mark: [10, 12] },
  spaces: { d: "M3 3h6v6H3ZM11 11h6v6h-6ZM3 11h6v6H3Z", mark: [14, 6] },
  // One grid, three positions: the mark shows which Space is current (`spaces` itself is Workspace's position), so the
  // closed switcher still says where you are.
  spacesHome: { d: "M11 3h6v6h-6ZM11 11h6v6h-6ZM3 11h6v6H3Z", mark: [6, 6] },
  spacesWorld: { d: "M3 3h6v6H3ZM11 3h6v6h-6ZM3 11h6v6H3Z", mark: [14, 14] },
  home: { d: "M2.5 10L10 3.5l7.5 6.5M4.5 8.5v9h11v-9", mark: [10, 13] },
  workspace: { d: "M2.5 3.5h15v10h-15ZM7 16.5h6", mark: [13.5, 7.5] },
  world: { d: "M2.5 10.5h15M4.5 10.5l2.5 4h2l1 3 1-3h2l2.5-4", mark: [10, 5.5] },
  plus: { d: "M10 3.5v13M3.5 10h13" },
  minus: { d: "M3.5 10h13" },
  close: { d: "M4.5 4.5l11 11M15.5 4.5l-11 11" },
  check: { d: "M3.5 10.5l4.5 4.5 8.5-10" },
  chevronLeft: { d: "M12.5 4l-6 6 6 6" },
  chevronRight: { d: "M7.5 4l6 6-6 6" },
  chevronUp: { d: "M4 12.5l6-6 6 6" },
  chevronDown: { d: "M4 7.5l6 6 6-6" },
  arrowRight: { d: "M3 10h13.5M11 4.5l5.5 5.5-5.5 5.5" },
  search: { d: "M14 8.75a5.25 5.25 0 1 1-10.5 0 5.25 5.25 0 0 1 10.5 0ZM12.5 12.5l5 5", mark: [8.75, 8.75] },
  sliders: { d: "M2.5 6h7M14 6h3.5M2.5 14h3M10 14h7.5", mark: [11.75, 6] },
  // A cog: a ring with eight short teeth, the mark at its hub.
  settings: { d: "M15.5 10a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0ZM10 2v2.5M10 15.5V18M2 10h2.5M15.5 10H18M4.3 4.3l1.8 1.8M13.9 13.9l1.8 1.8M4.3 15.7l1.8-1.8M13.9 6.1l1.8-1.8", mark: [10, 10] },
  more: { d: "", mark: [10, 10] },
  pin: { d: "M7 2.5h6l-.8 6 2.8 3H5l2.8-3ZM10 11.5v6" },
  /** Keeping something in view as it moves (Sylvie's Follow): a sight with its mark at the centre. */
  follow: { d: "M15.5 10a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0ZM10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3", mark: [10, 10] },
  split: { d: "M2.5 3.5h15v13h-15ZM10 3.5v13" },
  float: { d: "M2.5 3.5h15v13h-15ZM9.5 9.5h5.5v4.5H9.5Z" },
  expand: { d: "M11.5 8.5l6-6M12.5 2.5h5v5M8.5 11.5l-6 6M7.5 17.5h-5v-5" },
  collapse: { d: "M17.5 2.5l-6 6M11.5 3.5v5h5M2.5 17.5l6-6M8.5 16.5v-5h-5" },
  grip: { d: "M7 4.5v.01M13 4.5v.01M7 10v.01M13 10v.01M7 15.5v.01M13 15.5v.01" },
  play: { d: "M5.5 3.5l11 6.5-11 6.5Z" },
  pause: { d: "M6.5 3.5v13M13.5 3.5v13" },
  stop: { d: "M4.5 4.5h11v11h-11Z" },
  sun: { d: "M13.5 10a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.5 1.5M14.2 14.2l1.5 1.5M4.3 15.7l1.5-1.5M14.2 5.8l1.5-1.5" },
  moon: { d: "M16.5 11.8A7 7 0 0 1 8.2 3.5a7 7 0 1 0 8.3 8.3Z", mark: [14.5, 4.5] },
  auto: { d: "M16.5 10a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM10 3.5v13", mark: [13, 10] },
  palette: { d: "M10 2.5a7.5 7.5 0 1 0 0 15c1.4 0 1.9-1 1.5-2-.5-1.3.2-2.5 1.6-2.5H15c1.5 0 2.5-1.2 2.5-2.8 0-4-3.3-7.7-7.5-7.7Z", mark: [7, 8] },
  type: { d: "M3 16.5L8 3.5l5 13M4.8 12h6.4M14.5 11.5h3v5h-3Z" },
  corner: { d: "M3 17V10a7 7 0 0 1 7-7h7", mark: [13.5, 13.5] },
  layers: { d: "M10 2.5l7.5 4-7.5 4-7.5-4ZM2.5 10.5l7.5 4 7.5-4M2.5 14l7.5 4 7.5-4" },
  motion: { d: "M2.5 6.5h9M2.5 10h6M2.5 13.5h9", mark: [15.5, 10] },
  density: { d: "M3 4.5h14M3 8.5h14M3 12.5h14M3 16.5h14" },
  pen: { d: "M12.5 3.5l4 4L7 17H3v-4ZM10.5 5.5l4 4" },
  eraser: { d: "M7 17.5h10M11.5 3.5l5.5 5.5-8.5 8.5H6L3 14.5Z" },
  lock: { d: "M4 9h12v8.5H4ZM6.5 9V6.5a3.5 3.5 0 0 1 7 0V9", mark: [10, 13.25] },
  bell: { d: "M5 13.5V9a5 5 0 0 1 10 0v4.5l1.5 2h-13ZM8.5 18h3" },
  info: { d: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM10 9.5v5", mark: [10, 6.5] },
  warning: { d: "M10 3l8 14H2ZM10 8.5v4", mark: [10, 14.75] },
  undo: { d: "M4 7.5h8.5a4.5 4.5 0 0 1 0 9H7M7.5 4L4 7.5 7.5 11" },
  redo: { d: "M16 7.5H7.5a4.5 4.5 0 0 0 0 9H13M12.5 4L16 7.5 12.5 11" },
  trash: { d: "M3 5.5h14M7.5 5.5v-3h5v3M4.5 5.5l1 12h9l1-12" },
  copy: { d: "M7 7h10.5v10.5H7ZM13 7V2.5H2.5V13H7" },
  bookmark: { d: "M5 2.5h10v15l-5-4-5 4Z" },
  reset: { d: "M3.5 10a6.5 6.5 0 1 0 2-4.7L3.5 7M3.5 3v4h4" },
  eye: { d: "M2 10s3-5.5 8-5.5 8 5.5 8 5.5-3 5.5-8 5.5S2 10 2 10Z", mark: [10, 10] },
  keyboard: { d: "M2 5h16v10.5H2ZM5.5 12.5h9M5.5 8.5h.8M9.6 8.5h.8M13.7 8.5h.8" },
  pointer: { d: "M4.5 3l10.5 7-5 1-2.5 4.5Z" },
  touch: { d: "M8 9V4a1.5 1.5 0 0 1 3 0v5l4.5 1.5a1.5 1.5 0 0 1 1 1.6L16 17.5H8.5L4.5 12a1.4 1.4 0 0 1 2-1.8L8 11.5" },
  // Notes, PDFs and Whiteboard (Phase 14).
  highlighter: { d: "M11 3.5l5.5 5.5-6 6H7v-3.5ZM7 15l-2.5 2.5M3 17.5h14" },
  lasso: { d: "M10 3c4.4 0 7.5 2 7.5 4.75S14.4 12.5 10 12.5 2.5 10.5 2.5 7.75 5.6 3 10 3ZM5.5 11.5c-1 1.5-.5 3 1 3.5s1.5 2 0 3", mark: [6.5, 18] },
  shapes: { d: "M2.5 9.5L6.5 3l4 6.5ZM11.5 11.5h6v6h-6ZM9.5 14.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z" },
  bold: { d: "M5.5 3.5h5a3.25 3.25 0 0 1 0 6.5h-5ZM5.5 10h6a3.25 3.25 0 0 1 0 6.5h-6Z" },
  italic: { d: "M8.5 3.5h7M4.5 16.5h7M12 3.5l-4 13" },
  underline: { d: "M5.5 3v6a4.5 4.5 0 0 0 9 0V3M4 17.5h12" },
  strike: { d: "M14.5 5.5c-.8-1.5-2.4-2.5-4.5-2.5-2.5 0-4.5 1.4-4.5 3.5 0 4.5 9 2.5 9 7 0 2.1-2 3.5-4.5 3.5-2.2 0-3.9-1-4.7-2.6M3 10h14" },
  heading: { d: "M4 3.5v13M12 3.5v13M4 10h8M15 9l2-1.5v9" },
  bulletList: { d: "M8 5h9.5M8 10h9.5M8 15h9.5", mark: [4, 5] },
  numberList: { d: "M8 5h9.5M8 10h9.5M8 15h9.5M3 3.5l1.5-1v5M2.5 12.5c.5-1 2.5-1 2.5.5S2.5 15 2.5 16.5H5" },
  checkList: { d: "M9 5h8.5M9 14h8.5M2.5 3h4v4h-4ZM2.5 12h4v4h-4ZM3.5 5l1 1 2-2.5" },
  quote: { d: "M3 4.5v11M7 6.5h10M7 10h10M7 13.5h6" },
  code: { d: "M7 5l-4.5 5L7 15M13 5l4.5 5-4.5 5M11.5 3.5l-3 13" },
  pagePlus: { d: "M4.5 2.5h7.5l3.5 3.5v11.5h-11ZM12 2.5V6h3.5M10 9v6M7 12h6" },
  fileImport: { d: "M4.5 9V2.5h7.5l3.5 3.5v11.5H10M12 2.5V6h3.5M2.5 14h6M6 11.5l2.5 2.5L6 16.5" },
  sidebar: { d: "M2.5 4h15v12h-15ZM7.5 4v12", mark: [5, 8] },
  grid: { d: "M3 3h5.5v5.5H3ZM11.5 3H17v5.5h-5.5ZM3 11.5h5.5V17H3ZM11.5 11.5H17V17h-5.5Z" },
  list: { d: "M7 5h10M7 10h10M7 15h10M3 5h.5M3 10h.5M3 15h.5" },
  folder: { d: "M2.5 5h5.5l1.5 2h8v9.5h-15Z", mark: [14, 13] },
  hand: { d: "M6 10V5a1.25 1.25 0 0 1 2.5 0v4M8.5 9V3.75a1.25 1.25 0 0 1 2.5 0V9M11 9V4.75a1.25 1.25 0 0 1 2.5 0V10M13.5 9.5V7a1.25 1.25 0 0 1 2.5 0v5.5a5.5 5.5 0 0 1-5.5 5.5H10a5 5 0 0 1-4.3-2.5L3.3 12a1.3 1.3 0 0 1 2.2-1.3L6 11.5" },
  image: { d: "M2.5 4h15v12h-15ZM2.5 13l4.5-4.5 3.5 3.5 2-2 5 5", mark: [13.5, 7.5] },
  modeType: { d: "M4 5.5V4h12v1.5M10 4v12M7.5 16h5" },
  fit: { d: "M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4M7 7h6v6H7Z" },
  // Settings and account.
  user: { d: "M13 6.25a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM4.5 17c0-2.75 2.5-4.5 5.5-4.5s5.5 1.75 5.5 4.5" },
  shield: { d: "M10 2.5l6 2.5v4.8c0 4-2.6 6.4-6 7.7-3.4-1.3-6-3.7-6-7.7V5Z", mark: [10, 9.5] },
  link: { d: "M8.25 13.75l-1.5 1.5a2.8 2.8 0 0 1-4-4l1.5-1.5M11.75 6.25l1.5-1.5a2.8 2.8 0 0 1 4 4l-1.5 1.5M7.25 12.75l5.5-5.5" },
  globe: { d: "M17.5 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM2.5 10h15M10 2.5c2.2 2.2 3.1 4.7 3.1 7.5s-.9 5.3-3.1 7.5M10 2.5C7.8 4.7 6.9 7.2 6.9 10s.9 5.3 3.1 7.5" },
  mail: { d: "M2.5 4.75h15v10.5h-15ZM2.5 5.5l7.5 5 7.5-5" },
  device: { d: "M2.5 3.75h15v9.5h-15ZM7 16.25h6M10 13.25v3" },
  logOut: { d: "M10.5 3.5H4.5v13h6M8.5 10h8.5M14 7l3 3-3 3" },
  // Ambient sounds, for the sound mixer.
  rain: { d: "M5.5 11a3.5 3.5 0 1 1 1-6.85A4.5 4.5 0 0 1 15 5.5a2.75 2.75 0 0 1 0 5.5ZM7 13.5l-1 3M10.5 13.5l-1 3M14 13.5l-1 3" },
  storm: { d: "M5.5 11a3.5 3.5 0 1 1 1-6.85A4.5 4.5 0 0 1 15 5.5a2.75 2.75 0 0 1 0 5.5ZM10.5 12.5l-2 3h3l-2 3" },
  wind: { d: "M2.5 7.5h9a2.25 2.25 0 1 0-2.25-2.25M2.5 10.5h12a2.5 2.5 0 1 1-2.5 2.5M2.5 13.5h5" },
  waves: { d: "M2.5 8c1.25-1.5 2.5-1.5 3.75 0s2.5 1.5 3.75 0 2.5-1.5 3.75 0 2.5 1.5 3.75 0M2.5 12.5c1.25-1.5 2.5-1.5 3.75 0s2.5 1.5 3.75 0 2.5-1.5 3.75 0 2.5 1.5 3.75 0" },
  drop: { d: "M10 2.5c3 3.6 5 6.4 5 9a5 5 0 0 1-10 0c0-2.6 2-5.4 5-9Z", mark: [10, 12.5] },
  leaf: { d: "M4 16c0-7 4.5-11.5 12-12 0 7.5-4.5 12-11 12ZM4 16l7-7" },
  flame: { d: "M10 17.5a4.75 4.75 0 0 1-4.75-4.75c0-3 2.4-4.6 3.2-7.25 1.6 1.2 2.1 2.9 2.1 4.3 1-.6 1.6-1.8 1.7-3 1.6 1.6 2.5 3.6 2.5 5.95A4.75 4.75 0 0 1 10 17.5Z", mark: [10, 14] },
  cup: { d: "M4 8h9.5v4.5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4ZM13.5 9.5h1a2.25 2.25 0 0 1 0 4.5h-1.3M7 2.5c-.6 1 .6 1.8 0 3M10.5 2.5c-.6 1 .6 1.8 0 3" },
  train: { d: "M4.5 3h11v10.5h-11ZM4.5 8.5h11M7 13.5l-2 4M13 13.5l2 4", mark: [7.5, 11] },
  city: { d: "M3 17.5V8.5h5v9M8 17.5v-14h6v14M14 10.5h3v7M2 17.5h16", mark: [11, 7] },
  noise: { d: "M2.5 10h2l1.5-3.5 2 7 2-9.5 2 11 2-8 1.5 4.5 1-1.5h1.5" },
} satisfies Record<string, Glyph>;

export type IconName = keyof typeof glyphs;
export const ICON_NAMES = Object.keys(glyphs) as IconName[];

// Liquid geometry. Numbers are trimmed so the paths stay short.
const n = (v: number) => String(+v.toFixed(2));
/** A rounded rectangle, drawn clockwise from the top left. */
function rr(x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  return `M${n(x + k)} ${n(y)}h${n(w - 2 * k)}a${n(k)} ${n(k)} 0 0 1 ${n(k)} ${n(k)}v${n(h - 2 * k)}a${n(k)} ${n(k)} 0 0 1 ${n(-k)} ${n(k)}h${n(-(w - 2 * k))}a${n(k)} ${n(k)} 0 0 1 ${n(-k)} ${n(-k)}v${n(-(h - 2 * k))}a${n(k)} ${n(k)} 0 0 1 ${n(k)} ${n(-k)}Z`;
}
function disc(cx: number, cy: number, r: number) {
  return `M${n(cx + r)} ${n(cy)}a${n(r)} ${n(r)} 0 1 1 ${n(-2 * r)} 0a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0Z`;
}
const page = "M6.5 2.5h5.5l3.5 3.5v9.5a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2Z";

/** A Liquid redraw: `d` replaces the line where the glass needs softer geometry; `body` is the volume of glass. */
interface LiquidGlyph { d?: string; body: string; mark?: [number, number] }

const LIQUID: Partial<Record<IconName, LiquidGlyph>> = {
  home: { d: "M2.5 10L10 3.5l7.5 6.5M4.5 8.6v6.9a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2V8.6", body: "M4.5 9.2L10 4.4l5.5 4.8v6.3a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2Z" },
  workspace: { d: `${rr(2.5, 3.5, 15, 10, 2.5)}M7 16.5h6`, body: rr(2.5, 3.5, 15, 10, 2.5) },
  world: { body: "M4.5 10.5L7 14.5h2l1 3 1-3h2l2.5-4Z" },
  spaces: { d: `${rr(3, 3, 6, 6, 1.8)}${rr(11, 11, 6, 6, 1.8)}${rr(3, 11, 6, 6, 1.8)}`, body: `${rr(3, 3, 6, 6, 1.8)}${rr(11, 11, 6, 6, 1.8)}${rr(3, 11, 6, 6, 1.8)}` },
  spacesHome: { d: `${rr(11, 3, 6, 6, 1.8)}${rr(11, 11, 6, 6, 1.8)}${rr(3, 11, 6, 6, 1.8)}`, body: `${rr(11, 3, 6, 6, 1.8)}${rr(11, 11, 6, 6, 1.8)}${rr(3, 11, 6, 6, 1.8)}` },
  spacesWorld: { d: `${rr(3, 3, 6, 6, 1.8)}${rr(11, 3, 6, 6, 1.8)}${rr(3, 11, 6, 6, 1.8)}`, body: `${rr(3, 3, 6, 6, 1.8)}${rr(11, 3, 6, 6, 1.8)}${rr(3, 11, 6, 6, 1.8)}` },
  today: { body: "M5.5 14.5a4.5 4.5 0 0 1 9 0Z" },
  focus: { d: "M3 7.5V5a2 2 0 0 1 2-2h2.5M12.5 3H15a2 2 0 0 1 2 2v2.5M17 12.5V15a2 2 0 0 1-2 2h-2.5M7.5 17H5a2 2 0 0 1-2-2v-2.5", body: disc(10, 10, 3.4) },
  timer: { body: disc(10, 11.25, 6.5) },
  circle: { body: disc(7.5, 10, 5) },
  notes: { d: `${page}M12 2.5V6h3.5M9.5 10.5h3.5M7 14h6`, body: page },
  paper: { d: `${page}M12 2.5V6h3.5`, body: page },
  pdf: { d: `${page}M12 2.5V6h3.5M7 6.5h2M7 14.5h6`, body: page },
  whiteboard: { d: `${rr(2.5, 3.5, 15, 10, 2)}M7.5 13.5l-2 4M12.5 13.5l2 4M6 7.5h4`, body: rr(2.5, 3.5, 15, 10, 2) },
  planner: { d: `M8.5 5h9M8.5 10h9M8.5 15h9${rr(3, 8.75, 2.5, 2.5, 0.9)}${rr(3, 13.75, 2.5, 2.5, 0.9)}`, body: `${rr(3, 8.75, 2.5, 2.5, 0.9)}${rr(3, 13.75, 2.5, 2.5, 0.9)}` },
  calendar: { d: `${rr(3, 5, 14, 12.5, 2.5)}M3 9h14M7 2.5V6M13 2.5V6`, body: rr(3, 5, 14, 12.5, 2.5) },
  sylvie: { body: "M9 4c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7Z" },
  calculator: { d: `${rr(4.5, 2.5, 11, 15, 2.2)}M7.5 6h5M7.5 10h.8M7.5 14h.8M11.7 14h.8`, body: rr(4.5, 2.5, 11, 15, 2.2) },
  resources: { d: `${rr(3, 7, 14, 10.5, 2.2)}M5 7V5.5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1V7M7.5 2.5h5`, body: rr(3, 7, 14, 10.5, 2.2) },
  settings: { body: disc(10, 10, 5.5) },
  search: { body: disc(8.75, 8.75, 5.25) },
  user: { body: `${disc(10, 6.25, 3)}M4.5 17c0-2.75 2.5-4.5 5.5-4.5s5.5 1.75 5.5 4.5Z` },
  bell: { d: "M5 13.5V9a5 5 0 0 1 10 0v4.5l1.2 1.6a.6.6 0 0 1-.5.9H4.3a.6.6 0 0 1-.5-.9ZM8.5 18h3", body: "M5 13.5V9a5 5 0 0 1 10 0v4.5l1.2 1.6a.6.6 0 0 1-.5.9H4.3a.6.6 0 0 1-.5-.9Z" },
  palette: { body: "M10 2.5a7.5 7.5 0 1 0 0 15c1.4 0 1.9-1 1.5-2-.5-1.3.2-2.5 1.6-2.5H15c1.5 0 2.5-1.2 2.5-2.8 0-4-3.3-7.7-7.5-7.7Z" },
  sun: { body: disc(10, 10, 3.5) },
  moon: { body: "M16.5 11.8A7 7 0 0 1 8.2 3.5a7 7 0 1 0 8.3 8.3Z" },
  auto: { body: "M10 3.5a6.5 6.5 0 0 1 0 13Z" },
  folder: { d: "M2.5 6.5A1.5 1.5 0 0 1 4 5h4l1.5 2H16a1.5 1.5 0 0 1 1.5 1.5V15a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 15Z", body: "M2.5 6.5A1.5 1.5 0 0 1 4 5h4l1.5 2H16a1.5 1.5 0 0 1 1.5 1.5V15a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 15Z" },
  play: { d: "M6.6 3.9l9 5.2a1 1 0 0 1 0 1.8l-9 5.2a1 1 0 0 1-1.5-.9V4.8a1 1 0 0 1 1.5-.9Z", body: "M6.6 3.9l9 5.2a1 1 0 0 1 0 1.8l-9 5.2a1 1 0 0 1-1.5-.9V4.8a1 1 0 0 1 1.5-.9Z" },
  pause: { d: `${rr(5.25, 3.5, 2.5, 13, 1.25)}${rr(12.25, 3.5, 2.5, 13, 1.25)}`, body: `${rr(5.25, 3.5, 2.5, 13, 1.25)}${rr(12.25, 3.5, 2.5, 13, 1.25)}` },
  stop: { d: rr(4.5, 4.5, 11, 11, 2.6), body: rr(4.5, 4.5, 11, 11, 2.6) },
  lock: { d: `${rr(4, 9, 12, 8.5, 2.2)}M6.5 9V6.5a3.5 3.5 0 0 1 7 0V9`, body: rr(4, 9, 12, 8.5, 2.2) },
  shield: { body: "M10 2.5l6 2.5v4.8c0 4-2.6 6.4-6 7.7-3.4-1.3-6-3.7-6-7.7V5Z" },
  info: { body: disc(10, 10, 7) },
  warning: { d: "M8.7 3.8a1.5 1.5 0 0 1 2.6 0l6.4 11.2a1.5 1.5 0 0 1-1.3 2.25H3.6a1.5 1.5 0 0 1-1.3-2.25ZM10 8.5v3.5", body: "M8.7 3.8a1.5 1.5 0 0 1 2.6 0l6.4 11.2a1.5 1.5 0 0 1-1.3 2.25H3.6a1.5 1.5 0 0 1-1.3-2.25Z" },
  eye: { body: "M2 10s3-5.5 8-5.5 8 5.5 8 5.5-3 5.5-8 5.5S2 10 2 10Z" },
  trash: { d: "M3 5.5h14M7.5 5.5V4a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 12.5 4v1.5M4.5 5.5l1 10.5A1.5 1.5 0 0 0 7 17.5h6a1.5 1.5 0 0 0 1.5-1.5l1-10.5", body: "M4.5 5.5h11l-1 10.5a1.5 1.5 0 0 1-1.5 1.5H7a1.5 1.5 0 0 1-1.5-1.5Z" },
  bookmark: { d: "M6.5 2.5h7A1.5 1.5 0 0 1 15 4v13.5l-5-4-5 4V4a1.5 1.5 0 0 1 1.5-1.5Z", body: "M6.5 2.5h7A1.5 1.5 0 0 1 15 4v13.5l-5-4-5 4V4a1.5 1.5 0 0 1 1.5-1.5Z" },
  mail: { d: `${rr(2.5, 4.75, 15, 10.5, 2.2)}M3.2 6l6.8 4.75L16.8 6`, body: rr(2.5, 4.75, 15, 10.5, 2.2) },
  globe: { body: disc(10, 10, 7.5) },
  device: { d: `${rr(2.5, 3.75, 15, 9.5, 2)}M7 16.25h6M10 13.25v3`, body: rr(2.5, 3.75, 15, 9.5, 2) },
  image: { d: `${rr(2.5, 4, 15, 12, 2.2)}M2.8 13.2l4.2-4.2 3.5 3.5 2-2 4.7 4.7`, body: rr(2.5, 4, 15, 12, 2.2) },
  copy: { d: `${rr(7, 7, 10.5, 10.5, 2)}M13 7V4.5a2 2 0 0 0-2-2H4.5a2 2 0 0 0-2 2V11a2 2 0 0 0 2 2H7`, body: rr(7, 7, 10.5, 10.5, 2) },
  keyboard: { d: `${rr(2, 5, 16, 10.5, 2)}M5.5 12.5h9M5.5 8.5h.8M9.6 8.5h.8M13.7 8.5h.8`, body: rr(2, 5, 16, 10.5, 2) },
  sidebar: { d: `${rr(2.5, 4, 15, 12, 2.2)}M7.5 4v12`, body: "M7.5 4H4.7a2.2 2.2 0 0 0-2.2 2.2v7.6A2.2 2.2 0 0 0 4.7 16h2.8Z" },
  grid: { d: `${rr(3, 3, 5.5, 5.5, 1.6)}${rr(11.5, 3, 5.5, 5.5, 1.6)}${rr(3, 11.5, 5.5, 5.5, 1.6)}${rr(11.5, 11.5, 5.5, 5.5, 1.6)}`, body: `${rr(3, 3, 5.5, 5.5, 1.6)}${rr(11.5, 11.5, 5.5, 5.5, 1.6)}` },
  split: { d: `${rr(2.5, 3.5, 15, 13, 2.2)}M10 3.5v13`, body: rr(2.5, 3.5, 15, 13, 2.2) },
  float: { d: `${rr(2.5, 3.5, 15, 13, 2.2)}${rr(9.5, 9.5, 5.5, 4.5, 1.2)}`, body: rr(9.5, 9.5, 5.5, 4.5, 1.2) },
  pin: { body: "M7 2.5h6l-.8 6 2.8 3H5l2.8-3Z" },
  progress: { body: `${rr(3, 12.5, 2, 5, 1)}${rr(9, 8.5, 2, 9, 1)}${rr(15, 6.5, 2, 11, 1)}` },
};

export interface IconProps { name: IconName; size?: number; color?: string; active?: boolean; markColor?: string }

export const Icon = memo(function Icon({ name, size = 20, color, active, markColor }: IconProps) {
  const theme = useTheme();
  const stroke = color ?? theme.color.ink;
  const base: Glyph = glyphs[name];
  const liquid = theme.icon.set === "liquid" ? LIQUID[name] : undefined;
  const d = liquid?.d ?? base.d;
  const at = liquid?.mark ?? base.mark;
  const fill = markColor ?? (active ? theme.color.accent.mote : stroke);
  const { marker, icon, gloss } = theme;
  const pixel = name === "more" ? 2.4 : Math.max(2.2, icon.stroke + 0.8) + (liquid ? 0.4 : 0);
  const id = svgId(`glass-${useId()}`);
  const mark = (x: number, y: number, key: string) => (
    <Rect key={key} x={x - pixel / 2} y={y - pixel / 2} width={pixel} height={pixel} rx={marker.radius > 1 ? pixel / 2 : 0} fill={fill} transform={marker.rotate ? `rotate(${marker.rotate} ${x} ${y})` : undefined} />
  );
  // A glossy mark catches a point of light on its upper left, like the Marker it miniaturizes.
  const shine = (x: number, y: number, key: string) => (gloss && marker.radius > 1 ? <Rect key={key} x={x - pixel * 0.34} y={y - pixel * 0.36} width={pixel * 0.36} height={pixel * 0.36} rx={pixel * 0.18} fill={gloss} /> : null);
  // The glass body: the line's color (the accent when active), lit from above and clearing toward the bottom.
  const tint = active ? theme.color.accent.mote : stroke;
  const strength = icon.body * (active ? 1.7 : 1);
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden>
      {liquid ? (
        <>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={tint} stopOpacity={Math.min(1, strength * 1.5)} />
              <Stop offset="1" stopColor={tint} stopOpacity={strength * 0.55} />
            </LinearGradient>
          </Defs>
          <Path d={liquid.body} fill={`url(#${id})`} />
        </>
      ) : null}
      {d ? <Path d={d} stroke={stroke} strokeWidth={icon.stroke} strokeLinecap={icon.cap} strokeLinejoin={icon.join} /> : null}
      {name === "more" ? [mark(4, 10, "a"), mark(10, 10, "b"), mark(16, 10, "c")] : at ? mark(at[0], at[1], "m") : null}
      {liquid && at ? shine(at[0], at[1], "s") : null}
    </Svg>
  );
});

/** The Sylf mark: a sprout holding one point of light, reduced from the companion's leaf. */
export function SylfMark({ size = 24, color }: { size?: number; color?: string }) {
  const theme = useTheme();
  const ink = color ?? theme.color.ink;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <Path d="M12 21V11.5" stroke={ink} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M12 13.5C7 13.5 3.8 10.4 3 5.5c5 .2 8.4 3 9 8Z" fill={ink} />
      <Path d="M12 10.5c.4-4.3 3.2-7.1 9-7.8-.3 5.1-3.6 8-9 7.8Z" stroke={ink} strokeWidth={1.4} strokeLinejoin="round" />
      <Rect x={15.6} y={15.6} width={3.2} height={3.2} rx={theme.marker.radius > 1 ? 1.6 : 0} fill={theme.color.accent.mote} transform={theme.marker.rotate ? `rotate(${theme.marker.rotate} 17.2 17.2)` : undefined} />
    </Svg>
  );
}
