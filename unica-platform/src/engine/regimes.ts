import { mean, stdev } from '../analytics/series';
import { corrFrom, type Mat, type Vec } from './linalg';
import { sampleCov, type Panel } from './market';

export type Regime = 'calm' | 'turbulent';
export interface RegimeStats {
  /** Weeks that belong to it. */
  weeks: number;
  /** Plain sample correlations of those weeks: no shrinkage, no decay. */
  corr: Mat;
  /**
   * What the same matrix would show if nothing but the size of the market's moves had changed. Picking weeks with
   * larger moves raises measured correlations by itself (Boyer, Gibson and Loretan 1999; Forbes and Rigobon 2002).
   */
  unchanged: Mat;
}
export const LOOKBACK = 13, SHARE = 0.75;

/** Splits the weeks by how volatile the benchmark had been in the 13 weeks before each, known in advance. */
export function regimes(p: Panel): Record<Regime, RegimeStats> | null {
  const b = p.bench;
  if (!b || b.length < 104) return null;
  const past = b.map((_, t) => (t >= LOOKBACK ? stdev(b.slice(t - LOOKBACK, t)) : NaN)), known = past.filter((x) => x === x).sort((x, y) => x - y);
  const cut = known[Math.floor(SHARE * (known.length - 1))], S = sampleCov(p.rets), mb = mean(b), vb = stdev(b) ** 2;
  const sx: Vec = p.rets.map((r) => { const m = mean(r); return r.reduce((s, x, k) => s + (x - m) * (b[k] - mb), 0) / (r.length - 1); });
  const of = (f: (x: number) => boolean): RegimeStats => {
    const at = past.flatMap((x, t) => (x === x && f(x) ? [t] : [])), k = stdev(at.map((t) => b[t])) ** 2 / vb;
    return { weeks: at.length, corr: corrFrom(sampleCov(p.rets.map((r) => at.map((t) => r[t])))), unchanged: corrFrom(S.map((r, i) => r.map((v, j) => v - ((1 - k) * sx[i] * sx[j]) / vb))) };
  };
  const out = { calm: of((x) => x <= cut), turbulent: of((x) => x > cut) };
  // Fewer weeks than about twice the instruments: the matrix would be mostly noise.
  return Math.min(out.calm.weeks, out.turbulent.weeks) >= 50 ? out : null;
}

/** An order that puts similar instruments side by side: average-linkage clustering on 1 − ρ. */
export function similarityOrder(corr: Mat): number[] {
  let groups = corr.map((_, i) => [i]);
  const far = (a: number[], b: number[]) => a.reduce((s, i) => s + b.reduce((t, j) => t + 1 - corr[i][j], 0), 0) / (a.length * b.length);
  while (groups.length > 1) {
    let best = [Infinity, 0, 1];
    groups.forEach((a, i) => groups.slice(i + 1).forEach((b, k) => { const d = far(a, b); if (d < best[0]) best = [d, i, i + 1 + k]; }));
    const [, i, j] = best, a = groups[i], b = groups[j];
    // Turn each branch so that its closest ends meet.
    const ends = [[a, b], [a, [...b].reverse()], [[...a].reverse(), b], [[...a].reverse(), [...b].reverse()]].sort((x, y) => corr[y[0][y[0].length - 1]][y[1][0]] - corr[x[0][x[0].length - 1]][x[1][0]])[0];
    groups = [...groups.filter((_, q) => q !== i && q !== j), [...ends[0], ...ends[1]]];
  }
  return groups[0];
}

/** Every pair, most correlated first. */
export const pairs = (corr: Mat): { i: number; j: number; v: number }[] => corr.flatMap((r, i) => r.slice(0, i).map((v, j) => ({ i: j, j: i, v }))).sort((a, b) => b.v - a.v);
