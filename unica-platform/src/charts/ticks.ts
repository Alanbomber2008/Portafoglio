/** Round gridlines (0, 20, 40…) that cover the data. */
export function roundTicks(values: (number | null | undefined)[]): number[] {
  const v = values.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  if (!v.length) return [0, 1];
  const min = Math.min(...v), max = Math.max(...v), rough = (max - min || Math.abs(max) || 1) / 4, unit = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, ...(unit >= 10 ? [2.5] : []), 5, 10].find((k) => k * unit >= rough * 0.999)! * unit, from = Math.floor(min / step + 1e-9), to = Math.ceil(max / step - 1e-9);
  return Array.from({ length: Math.max(1, to - from) + 1 }, (_, i) => +((from + i) * step).toPrecision(12));
}
