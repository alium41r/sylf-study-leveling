// The arithmetic behind a chart, kept apart from drawing so it can be tested without a renderer.

/** Rounded limits and the step between gridlines, always including zero. */
export function chartScale(values: number[]): { low: number; high: number; step: number } {
  let low = Math.min(0, ...values);
  let high = Math.max(0, ...values);
  if (low === high) high = low + 1;
  const rough = (high - low) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((multiple) => multiple * power >= rough) ?? 10) * power;
  low = Math.floor(low / step) * step;
  high = Math.ceil(high / step) * step;
  return { low, high, step };
}

export function formatValue(value: number): string {
  const size = Math.abs(value);
  const trim = (text: string) => text.replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
  if (size >= 1e9) return `${trim((value / 1e9).toFixed(1))}B`;
  if (size >= 1e6) return `${trim((value / 1e6).toFixed(1))}M`;
  if (size >= 1e4) return `${trim((value / 1e3).toFixed(1))}k`;
  return trim(value.toFixed(size >= 100 ? 0 : 2));
}

/**
 * What goes under each bar or point. A label that fits is written there; when any would not, every one is numbered and the chart gets a
 * key, because a cut label cannot be read (Stage 6 live run: "Missin", "Wrong", "Forget", "Roundi" for six kinds of mistake).
 * `fit` is how many characters fit under one label's place.
 */
export function axisLabels(labels: readonly string[], fit: number): { axis: string[]; key: string[] | null } {
  if (labels.every((label) => label.length <= Math.max(1, fit))) return { axis: [...labels], key: null };
  return { axis: labels.map((_, index) => String(index + 1)), key: [...labels] };
}
