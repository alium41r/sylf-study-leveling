// Graphs of y = f(x) from a checked ```plot payload, to explore: each slider changes one letter in the formulas and the curves follow. The
// formulas were read by `parseFormula` into a tree and are worked out by `evaluateFormula`; nothing the model wrote is run. The axes are
// fixed from the starting values, so moving a slider shows the curve change rather than the graph rescaling. Slider positions live only on
// screen; nothing is saved.
import { useMemo, useState } from "react";
import { View } from "react-native";
import Svg, { Circle, G, Line, Polyline, Text as SvgText } from "react-native-svg";
import { Slider, Text, useTheme } from "@sylf/design-system";
import type { PlotPayload } from "../payloads";
import { formatValue } from "./chart-scale";
import { autoRange, axisTicks, formatParam, niceAxis, sample, visibleSegments } from "./plot-scale";

const HEIGHT = 240;
const PAD = { top: 10, right: 12, bottom: 24, left: 40 };

export function PlotBlock({ plot }: { plot: PlotPayload }) {
  const { color, space, shape, type } = useTheme();
  const [width, setWidth] = useState(0);
  const [values, setValues] = useState<Record<string, number>>(() => Object.fromEntries(plot.params.map((param) => [param.name, param.value])));
  const palette = [color.accent.fill, color.positive.mark, color.caution.mark, color.critical.mark];
  const area = { width: Math.max(1, width - PAD.left - PAD.right), height: HEIGHT - PAD.top - PAD.bottom };
  const samples = Math.min(320, Math.max(80, Math.round(area.width / 2)));
  // The axes come from the starting values only, so they stay still while a slider moves.
  const axes = useMemo(() => {
    const start = Object.fromEntries(plot.params.map((param) => [param.name, param.value]));
    const yRange = plot.y ?? autoRange(plot.functions.map((graph) => sample(graph.formula, plot.x, start, 160)), plot.points.map((point) => point.y));
    return { x: niceAxis(plot.x[0], plot.x[1]), y: niceAxis(yRange[0], yRange[1]) };
  }, [plot]);
  const toX = (value: number) => PAD.left + (area.width * (value - axes.x.low)) / (axes.x.high - axes.x.low);
  const toY = (value: number) => PAD.top + area.height * (1 - (value - axes.y.low) / (axes.y.high - axes.y.low));
  const curves = useMemo(() => plot.functions.map((graph) => visibleSegments(sample(graph.formula, [axes.x.low, axes.x.high], values, samples), axes.y.low, axes.y.high)), [plot, axes, values, samples]);
  const text = { fill: color.inkSoft, fontSize: 11, fontFamily: type.caption.fontFamily };
  const xTicks = axisTicks(axes.x);
  const yTicks = axisTicks(axes.y);
  const zeroX = axes.x.low <= 0 && axes.x.high >= 0 ? toX(0) : null;
  const zeroY = axes.y.low <= 0 && axes.y.high >= 0 ? toY(0) : null;
  const summary = `Graph${plot.title ? `, ${plot.title}` : ""}: ${[...plot.functions.map((graph) => `${graph.label ? `${graph.label}, ` : ""}y = ${graph.expr}`), ...plot.points.map((point) => `${point.label ?? "point"} at (${point.x}, ${point.y})`)].join("; ")}. x from ${formatValue(axes.x.low)} to ${formatValue(axes.x.high)}.`;
  return (
    <View testID="sylvie-plot" style={{ gap: space.sm, padding: space.sm, borderRadius: shape.radius.sm, borderWidth: 1, borderColor: color.line, backgroundColor: color.raised }}>
      {plot.title ? <Text variant="small" style={{ fontWeight: "700" }}>{plot.title}</Text> : null}
      <View style={{ height: HEIGHT }} accessible accessibilityRole="image" accessibilityLabel={summary.slice(0, 600)} onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}>
        {width > 0 ? (
          <Svg width={width} height={HEIGHT}>
            {xTicks.map((tick) => <Line key={`gx${tick}`} x1={toX(tick)} x2={toX(tick)} y1={PAD.top} y2={PAD.top + area.height} stroke={color.line} strokeWidth={1} />)}
            {yTicks.map((tick) => <Line key={`gy${tick}`} x1={PAD.left} x2={PAD.left + area.width} y1={toY(tick)} y2={toY(tick)} stroke={color.line} strokeWidth={1} />)}
            {zeroX !== null ? <Line x1={zeroX} x2={zeroX} y1={PAD.top} y2={PAD.top + area.height} stroke={color.lineStrong} strokeWidth={1.25} /> : null}
            {zeroY !== null ? <Line x1={PAD.left} x2={PAD.left + area.width} y1={zeroY} y2={zeroY} stroke={color.lineStrong} strokeWidth={1.25} /> : null}
            {xTicks.map((tick) => <SvgText key={`tx${tick}`} x={toX(tick)} y={HEIGHT - 8} textAnchor="middle" {...text}>{formatValue(tick)}</SvgText>)}
            {yTicks.map((tick) => <SvgText key={`ty${tick}`} x={PAD.left - 6} y={toY(tick) + 4} textAnchor="end" {...text}>{formatValue(tick)}</SvgText>)}
            {plot.xLabel ? <SvgText x={PAD.left + area.width} y={(zeroY ?? PAD.top + area.height) - 5} textAnchor="end" {...text} fontStyle="italic">{plot.xLabel}</SvgText> : null}
            {plot.yLabel ? <SvgText x={(zeroX ?? PAD.left) + 5} y={PAD.top + 11} textAnchor="start" {...text} fontStyle="italic">{plot.yLabel}</SvgText> : null}
            {curves.map((parts, index) => parts.map((part, partIndex) => (
              <Polyline key={`c${index}-${partIndex}`} points={part.map(([x, y]) => `${toX(x).toFixed(1)},${toY(y).toFixed(1)}`).join(" ")} fill="none" stroke={palette[index % palette.length]} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
            )))}
            {plot.points.filter((point) => point.x >= axes.x.low && point.x <= axes.x.high && point.y >= axes.y.low && point.y <= axes.y.high).map((point, index) => (
              <G key={`p${index}`}>
                <Circle cx={toX(point.x)} cy={toY(point.y)} r={4} fill={color.ink} stroke={color.raised} strokeWidth={1.5} />
                {point.label ? <SvgText x={toX(point.x) + 7} y={toY(point.y) - 7} {...text} fill={color.ink} fontWeight="700">{point.label}</SvgText> : null}
              </G>
            ))}
          </Svg>
        ) : null}
      </View>
      {plot.functions.length > 1 || plot.functions.some((graph) => graph.label) ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.md }}>
          {plot.functions.map((graph, index) => (
            <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
              <View style={{ width: 14, height: 3, borderRadius: 2, backgroundColor: palette[index % palette.length] }} />
              <Text variant="caption" tone="soft">{graph.label ?? `y = ${graph.expr}`}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {plot.params.map((param) => (
        <Slider key={param.name} label={param.name} value={values[param.name] ?? param.value} min={param.min} max={param.max} step={param.step}
          format={(value) => `${param.name} = ${formatParam(value, param.step)}`} onChange={(value) => setValues((now) => ({ ...now, [param.name]: value }))} />
      ))}
    </View>
  );
}
