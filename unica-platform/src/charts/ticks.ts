/** Round gridlines (0, 20, 40…) that cover the data. `most` limits the intervals, for charts too low to hold many labels. */
export function roundTicks(values: (number | null | undefined)[], most = 6): number[] {
  const v = values.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  if (!v.length) return [0, 1];
  const min = Math.min(...v), max = Math.max(...v), rough = (max - min || Math.abs(max) || 1) / 4, unit = 10 ** Math.floor(Math.log10(rough));
  const ends = (step: number) => [Math.floor(min / step + 1e-9), Math.ceil(max / step - 1e-9)];
  const step = [1, 2, ...(unit >= 10 ? [2.5] : []), 5, 10, 20, 50].map((k) => k * unit).find((s) => s >= rough * 0.999 && ends(s)[1] - ends(s)[0] <= Math.max(2, most))!, [from, to] = ends(step);
  return Array.from({ length: Math.max(1, to - from) + 1 }, (_, i) => +((from + i) * step).toPrecision(12));
}
