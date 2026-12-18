"use client";

// A bar or line chart from a checked ```chart payload, drawn as SVG at the width it is given. Values scale between zero and rounded limits;
// pointing at a bar or point shows its values. The whole chart also has a text summary of its numbers for screen readers.
import { useRef, useState } from "react";
import { ChartColumn, ChartLine } from "lucide-react";
import type { ChartPayload } from "@/lib/ai/sylvie/rich/payloads";
import { axisLabels, chartScale, formatValue } from "@/lib/ai/sylvie/rich/chart-scale";
import { useWidth } from "./useWidth";
import styles from "./Rich.module.css";

const HEIGHT = 184;
const PAD = { top: 10, right: 8, bottom: 24, left: 38 };
/** A calm series set: the accent, then muted tones blended toward the text colour so they sit well on any background. */
const SERIES_COLORS = ["var(--accent-primary)", "color-mix(in srgb, var(--status-green) 75%, var(--text-muted))", "color-mix(in srgb, var(--status-gold) 75%, var(--text-muted))", "color-mix(in srgb, var(--status-red) 70%, var(--text-muted))"] as const;

export function ChartBlock({ chart }: { chart: ChartPayload }) {
  const frame = useRef<HTMLDivElement>(null);
  const width = useWidth(frame);
  const [hover, setHover] = useState<number | null>(null);
  const values = chart.series.flatMap(series => series.values);
  const { low, high, step } = chartScale(values);
  const plot = { width: Math.max(1, width - PAD.left - PAD.right), height: HEIGHT - PAD.top - PAD.bottom };
  const y = (value: number) => PAD.top + plot.height * (1 - (value - low) / (high - low));
  const band = plot.width / chart.labels.length;
  const x = (index: number) => PAD.left + band * (index + 0.5);
  const every = Math.max(1, Math.ceil((chart.labels.length * 44) / plot.width));
  const { axis, key } = axisLabels(chart.labels, Math.max(3, Math.floor((band * every) / 7)));
  const ticks: number[] = [];
  for (let value = low; value <= high + step / 2; value += step) ticks.push(+value.toFixed(10));
  // Keep roughly four to six gridlines: drop every other one when the scale is dense (zero is always kept).
  const shown = ticks.length > 6 ? ticks.filter((_tick, index) => index % 2 === (ticks.indexOf(0) >= 0 ? ticks.indexOf(0) % 2 : 0)) : ticks;
  const barWidth = Math.max(2, Math.min(22, (band * 0.62) / chart.series.length));
  const unit = chart.unit ? ` ${chart.unit}` : "";
  const summary = `${chart.type === "bar" ? "Bar" : "Line"} chart${chart.title ? `, ${chart.title}` : ""}. ${chart.series.map(series => `${chart.series.length > 1 ? `${series.name}: ` : ""}${chart.labels.map((label, index) => `${label} ${formatValue(series.values[index]!)}`).join(", ")}`).join(". ")}${chart.unit ? ` (${chart.unit})` : ""}`;
  const Icon = chart.type === "bar" ? ChartColumn : ChartLine;
  return <figure className={styles.block} style={{ margin: 0 }}>
    <div className={styles.blockHeader}>
      <span className={styles.kind}><Icon size={13} aria-hidden="true" />Chart</span>
      {chart.title && <figcaption className={styles.blockTitle}>{chart.title}{chart.unit && <span className={styles.muted}> ({chart.unit})</span>}</figcaption>}
    </div>
    <div ref={frame} className={styles.canvas} style={{ height: HEIGHT }} onPointerLeave={() => setHover(null)}>
      {width > 0 && <svg width={width} height={HEIGHT} role="img" aria-label={summary.slice(0, 600)}
        onPointerMove={event => {
          const box = event.currentTarget.getBoundingClientRect();
          const scaleX = width > 0 && box.width > 0 ? box.width / width : 1;
          const left = (event.clientX - box.left) / scaleX - PAD.left;
          const index = Math.floor(left / band);
          setHover(index >= 0 && index < chart.labels.length ? index : null);
        }}>
        {shown.map(tick => <line key={`g${tick}`} x1={PAD.left} x2={PAD.left + plot.width} y1={y(tick)} y2={y(tick)} className={tick === 0 ? styles.axisLine : styles.gridLine} />)}
        {shown.map(tick => <text key={`t${tick}`} x={PAD.left - 7} y={y(tick) + 3.5} textAnchor="end" className={styles.axisText}>{formatValue(tick)}</text>)}
        {chart.labels.map((_label, index) => (index % every === 0 ? <text key={`l${index}`} x={x(index)} y={HEIGHT - 7} textAnchor="middle" className={styles.axisText}>{axis[index]}</text> : null))}
        {hover !== null && <rect x={PAD.left + band * hover} y={PAD.top} width={band} height={plot.height} rx={4} style={{ fill: "var(--accent-primary)", opacity: 0.07 }} />}
        {chart.type === "bar"
          ? chart.series.map((series, seriesIndex) => series.values.map((value, index) => {
            const left = x(index) - (barWidth * chart.series.length) / 2 + barWidth * seriesIndex;
            return <rect key={`b${seriesIndex}-${index}`} x={left + 0.5} y={Math.min(y(value), y(0))} width={Math.max(1, barWidth - 1)} height={Math.max(1, Math.abs(y(value) - y(0)))} rx={Math.min(4, barWidth / 2)}
              style={{ fill: SERIES_COLORS[seriesIndex % SERIES_COLORS.length], opacity: hover === null || hover === index ? 0.88 : 0.45, transition: "opacity .15s" }} />;
          }))
          : chart.series.map((series, seriesIndex) => {
            const color = SERIES_COLORS[seriesIndex % SERIES_COLORS.length];
            const line = series.values.map((value, index) => `${x(index)},${y(value)}`).join(" ");
            const sparse = series.values.length <= 8;
            return <g key={`p${seriesIndex}`} style={{ stroke: color, fill: color }}>
              {chart.series.length === 1 && series.values.length > 1 && <polygon points={`${x(0)},${y(Math.max(low, 0))} ${line} ${x(series.values.length - 1)},${y(Math.max(low, 0))}`} stroke="none" style={{ opacity: 0.08 }} />}
              <polyline points={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {series.values.map((value, index) => (sparse || hover === index
                ? <circle key={index} cx={x(index)} cy={y(value)} r={hover === index ? 4 : 2.5} stroke="var(--surface-1)" strokeWidth={hover === index ? 1.5 : 1} /> : null))}
            </g>;
          })}
      </svg>}
      {hover !== null && width > 0 && <div className={styles.tooltip} style={{ left: Math.min(Math.max(x(hover), 70), width - 70), top: PAD.top + 4 }} aria-hidden="true">
        <strong>{chart.labels[hover]}</strong>
        {chart.series.map((series, index) => <div key={index}>{chart.series.length > 1 ? `${series.name}: ` : ""}{formatValue(series.values[hover]!)}{unit}</div>)}
      </div>}
    </div>
    {key && <div className={styles.key}>{key.map((label, index) => <span key={index} style={{ display: "contents" }}><b>{index + 1}</b><span>{label}</span></span>)}</div>}
    {chart.series.length > 1 && <div className={styles.legend}>{chart.series.map((series, index) => <span key={index}><i className={styles.swatchBox} style={{ background: SERIES_COLORS[index % SERIES_COLORS.length] }} />{series.name}</span>)}</div>}
  </figure>;
}
