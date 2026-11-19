// A small bar or line chart from a checked ```chart payload, drawn with react-native-svg at the width it is given (a few hundred pixels, never a window's
// worth). Values scale between zero and rounded limits, series take the theme's accent and tone colours, and the whole chart is one accessible summary
// of its numbers.
import { useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Line, Polyline, Rect, Text as SvgText } from "react-native-svg";
import { Text, useTheme } from "@sylf/design-system";
import type { ChartPayload } from "../payloads";
import { axisLabels, chartScale, formatValue } from "./chart-scale";

const HEIGHT = 200;
const PAD = { top: 10, right: 8, bottom: 26, left: 44 };

export function ChartBlock({ chart }: { chart: ChartPayload }) {
  const { color, space, shape, type } = useTheme();
  const [width, setWidth] = useState(0);
  const palette = [color.accent.fill, color.positive.mark, color.caution.mark, color.critical.mark];
  const values = chart.series.flatMap((series) => series.values);
  const { low, high, step } = chartScale(values);
  const plot = { width: Math.max(1, width - PAD.left - PAD.right), height: HEIGHT - PAD.top - PAD.bottom };
  const y = (value: number) => PAD.top + plot.height * (1 - (value - low) / (high - low));
  const band = plot.width / chart.labels.length;
  const x = (index: number) => PAD.left + band * (index + 0.5);
  const every = Math.max(1, Math.ceil((chart.labels.length * 44) / plot.width));
  // About 7 points a character at this size: a label that would not fit is replaced by its number, with a key under the chart.
  const { axis, key } = axisLabels(chart.labels, Math.max(3, Math.floor((band * every) / 7)));
  const ticks: number[] = [];
  for (let value = low; value <= high + step / 2; value += step) ticks.push(+value.toFixed(10));
  const barWidth = Math.max(2, Math.min(28, (band * 0.72) / chart.series.length));
  const summary = `${chart.type === "bar" ? "Bar" : "Line"} chart${chart.title ? `, ${chart.title}` : ""}. ${chart.series.map((series) => `${chart.series.length > 1 ? `${series.name}: ` : ""}${chart.labels.map((label, index) => `${label} ${formatValue(series.values[index]!)}`).join(", ")}`).join(". ")}${chart.unit ? ` (${chart.unit})` : ""}`;
  const text = { fill: color.inkSoft, fontSize: 11, fontFamily: type.caption.fontFamily };
  return (
    <View testID="sylvie-chart" accessible accessibilityRole="image" accessibilityLabel={summary.slice(0, 600)}
      style={{ gap: space.xs, padding: space.sm, borderRadius: shape.radius.sm, borderWidth: 1, borderColor: color.line, backgroundColor: color.raised }}>
      {chart.title || chart.unit ? <Text variant="small" style={{ fontWeight: "700" }}>{chart.title ?? ""}{chart.unit ? <Text variant="small" tone="soft">{chart.title ? ` (${chart.unit})` : chart.unit}</Text> : null}</Text> : null}
      <View style={{ height: HEIGHT }} onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}>
        {width > 0 ? (
          <Svg width={width} height={HEIGHT}>
            {ticks.map((tick) => (
              <Line key={`g${tick}`} x1={PAD.left} x2={PAD.left + plot.width} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? color.lineStrong : color.line} strokeWidth={1} />
            ))}
            {ticks.map((tick) => <SvgText key={`t${tick}`} x={PAD.left - 6} y={y(tick) + 4} textAnchor="end" {...text}>{formatValue(tick)}</SvgText>)}
            {chart.labels.map((_label, index) => (index % every === 0 ? <SvgText key={`l${index}`} x={x(index)} y={HEIGHT - 8} textAnchor="middle" {...text}>{axis[index]}</SvgText> : null))}
            {chart.type === "bar"
              ? chart.series.map((series, seriesIndex) => series.values.map((value, index) => {
                const left = x(index) - (barWidth * chart.series.length) / 2 + barWidth * seriesIndex;
                const top = Math.min(y(value), y(0));
                return <Rect key={`b${seriesIndex}-${index}`} x={left + 0.5} y={top} width={Math.max(1, barWidth - 1)} height={Math.max(1, Math.abs(y(value) - y(0)))} rx={Math.min(3, shape.radius.xs)} fill={palette[seriesIndex % palette.length]} />;
              }))
              : chart.series.map((series, seriesIndex) => (
                <Polyline key={`p${seriesIndex}`} points={series.values.map((value, index) => `${x(index)},${y(value)}`).join(" ")} fill="none" stroke={palette[seriesIndex % palette.length]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              ))}
            {chart.type === "line" ? chart.series.map((series, seriesIndex) => series.values.map((value, index) => <Circle key={`c${seriesIndex}-${index}`} cx={x(index)} cy={y(value)} r={3} fill={palette[seriesIndex % palette.length]} />)) : null}
          </Svg>
        ) : null}
      </View>
      {key ? (
        <View testID="sylvie-chart-key" style={{ gap: 2 }}>
          {key.map((label, index) => (
            <View key={index} style={{ flexDirection: "row", gap: space.sm }}>
              <Text variant="caption" tone="soft" style={{ minWidth: 16, textAlign: "right" }}>{index + 1}</Text>
              <Text variant="caption" style={{ flex: 1 }}>{label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {chart.series.length > 1 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.md }}>
          {chart.series.map((series, index) => (
            <View key={index} style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
              <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: palette[index % palette.length] }} />
              <Text variant="caption" tone="soft">{series.name}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
