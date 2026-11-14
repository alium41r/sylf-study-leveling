// A drawing Sylvie made, drawn from the sanitized tree only (`sanitizeSvg`), never from her text. Each kept element becomes the matching react-native-svg
// component with its checked attributes; ids are prefixed per drawing so two drawings on one page never borrow each other's markers or gradients. Black and
// `currentColor` take the theme's ink and white takes the frame's surface (`themePaint`), so a diagram drawn for white paper reads in dark mode too.
import { useId, useMemo, type ComponentType, type ReactNode } from "react";
import { View } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Marker, Path, Polygon, Polyline, Rect, Stop, Text as SvgText, TSpan } from "react-native-svg";
import { useTheme } from "@sylf/design-system";
import { svgFrame, themePaint, type SvgChild, type SvgNode, type SvgTag } from "../svg-sanitize";

const COMPONENTS: Record<Exclude<SvgTag, "svg">, ComponentType<Record<string, unknown>>> = {
  g: G, path: Path, rect: Rect, circle: Circle, ellipse: Ellipse, line: Line, polyline: Polyline, polygon: Polygon,
  text: SvgText, tspan: TSpan, defs: Defs, marker: Marker, linearGradient: LinearGradient, stop: Stop,
} as unknown as Record<Exclude<SvgTag, "svg">, ComponentType<Record<string, unknown>>>;
const PAINTS = new Set(["fill", "stroke", "stop-color"]);
/** Attributes of the root that belong to the frame, not to what is drawn in it. */
const FRAME = new Set(["width", "height", "viewBox", "preserveAspectRatio", "x", "y", "id"]);
const camel = (name: string) => name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

interface Look { ink: string; surface: string; prefix: string }
function props(attrs: Record<string, string>, look: Look, skip?: Set<string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, raw] of Object.entries(attrs)) {
    if (skip?.has(name)) continue;
    let value = raw.replace(/url\(\s*#([\w-]+)\s*\)/g, (_, id: string) => `url(#${look.prefix}-${id})`);
    if (name === "id") value = `${look.prefix}-${raw}`;
    else if (PAINTS.has(name)) value = themePaint(value, look);
    out[camel(name)] = value;
  }
  return out;
}

function draw(child: SvgChild, key: number, look: Look): ReactNode {
  if ("text" in child) return child.text;
  const Component = COMPONENTS[child.tag as Exclude<SvgTag, "svg">];
  if (!Component) return null;
  return <Component key={key} {...props(child.attrs, look)}>{child.children.length ? child.children.map((item, index) => draw(item, index, look)) : undefined}</Component>;
}

/** The words written in a drawing, for its accessible label. */
function words(node: SvgNode, out: string[] = []): string[] {
  for (const child of node.children) { if ("text" in child) out.push(child.text.trim()); else words(child, out); }
  return out;
}

export function SvgBlock({ svg, label }: { svg: SvgNode; label?: string }) {
  const { color, shape, space, type } = useTheme();
  const id = useId();
  const frame = svgFrame(svg);
  const aspect = Math.min(4, Math.max(0.3, frame.width / frame.height));
  const look = useMemo(() => ({ ink: color.ink, surface: color.raised, prefix: `d${id.replace(/[^a-zA-Z0-9_-]/g, "")}` }), [color.ink, color.raised, id]);
  const drawn = useMemo(() => svg.children.map((child, index) => draw(child, index, look)), [svg, look]);
  const said = words(svg).filter(Boolean).slice(0, 12).join(", ");
  return (
    <View testID="sylvie-drawing" accessible accessibilityRole="image" accessibilityLabel={label ?? (said ? `Drawing: ${said}` : "Drawing")}
      style={{ alignSelf: "flex-start", width: "100%", maxWidth: Math.min(640, 420 * aspect), padding: space.sm, borderRadius: shape.radius.sm, borderWidth: 1, borderColor: color.line, backgroundColor: color.raised }}>
      <View style={{ width: "100%", aspectRatio: aspect }}>
        <Svg width="100%" height="100%" viewBox={`${frame.x} ${frame.y} ${frame.width} ${frame.height}`} preserveAspectRatio={svg.attrs.preserveAspectRatio ?? "xMidYMid meet"}>
          <G fill={color.ink} fontFamily={type.small.fontFamily} {...props(svg.attrs, look, FRAME)}>{drawn}</G>
        </Svg>
      </View>
    </View>
  );
}
