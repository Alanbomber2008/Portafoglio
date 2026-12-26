import { cholesky, type Mat, type Vec } from '../engine/linalg';
import { distribution, mix, PCTS, quantile, STEP } from './montecarlo';

export type McMethod = 't' | 'normal' | 'bootstrap';
export interface MvInput {
  capital: number;
  /** Target weights, decimal, adding up to 1. */
  w: Vec;
  /** Annual, decimal. */
  mu: Vec;
  cov: Mat;
  /** Observed weekly returns, one row per holding. Needed by the bootstrap only. */
  rets: Mat | null;
  method: McMethod;
  /** Degrees of freedom of the Student-t. */
  df: number;
  /** Consecutive weeks drawn together by the bootstrap. */
  block: number;
  /** Bootstrap only: replace the past average return with mu. */
  recentre: boolean;
  years: number;
  sims: number;
  monthly: number;
  rebalance: 'quarterly' | 'never';
  /** Fraction lost on each euro traded, and yearly running cost, decimal. */
  cost: number;
  fee: number;
  seed: number;
}
export interface MvResult {
  /** What was simulated, without the matrices: a result can always say where it comes from. */
  input: Omit<MvInput, 'w' | 'mu' | 'cov' | 'rets'>;
  bands: { t: number; q: number[] }[];
  finals: number[];
  paths: number[][];
  histogram: { from: number; to: number; count: number }[];
  invested: number;
  paidIn: number;
  probLoss: number;
  /** On the money paid in, as signed returns, counting only the withdrawals that were really paid; the first at the same percentiles as `finals`. */
  gains: number[];
  var95: number;
  cvar95: number;
  /** Drawdowns are positive fractions. */
  ddMedian: number;
  dd95: number;
  probDD20: number;
  probRuin: number;
  /** The single worst final value of all paths. */
  worst: number;
  /** Average final value: the expected one, always above the median when results are skewed. */
  mean: number;
  /** Every final value, ascending: any target can be checked without simulating again. */
  sorted: Float64Array;
}

/** Share of paths that end at or above a value. */
export function reaching(r: Pick<MvResult, 'sorted'>, target: number): number {
  let lo = 0, hi = r.sorted.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (r.sorted[m] < target) lo = m + 1; else hi = m; }
  return 1 - lo / r.sorted.length;
}
/** Half-width of the 95% interval that the number of paths leaves around a probability (Wilson). */
export const samplingError = (p: number, n: number) => { const z = 1.96, d = 1 + (z * z) / n; return ((z / d) * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))); };

export const MAX_WEEKS = 520;
export function validateMv(i: MvInput): string | null {
  const n = i.w.length;
  if (!(i.capital > 0)) return 'Il capitale deve essere sopra zero.';
  if (Math.abs(i.w.reduce((a, b) => a + b, 0) - 1) > 1e-4 || i.w.some((x) => !(x >= 0))) return 'I pesi devono essere positivi e sommare a 100%.';
  if (i.mu.length !== n || i.cov.length !== n) return 'Rendimenti e covarianza non corrispondono agli strumenti.';
  if (i.mu.some((x) => !(x > -1))) return 'Un rendimento atteso è pari o inferiore a −100%.';
  if (!(i.years >= 0.25 && i.years * 52 <= MAX_WEEKS)) return 'L’orizzonte deve essere tra 3 mesi e 10 anni.';
  if (!(Number.isInteger(i.sims) && i.sims >= 100 && i.sims <= 20000)) return 'Usa tra 100 e 20.000 percorsi.';
  if (!Number.isInteger(i.seed) || i.seed < 0) return 'Il seme deve essere un numero intero positivo.';
  if (i.method === 't' && !(Number.isInteger(i.df) && i.df >= 3 && i.df <= 30)) return 'I gradi di libertà devono essere tra 3 e 30.';
  if (i.method === 'bootstrap' && !i.rets?.[0]?.length) return 'Il bootstrap richiede i prezzi reali, che qui mancano.';
  if (i.method === 'bootstrap' && !(Number.isInteger(i.block) && i.block >= 1 && i.block <= i.rets![0].length)) return 'Il blocco deve essere un numero intero di settimane.';
  if (i.monthly < 0 && i.capital + i.monthly * i.years * 12 <= 0) return 'I prelievi previsti superano il capitale.';
  return null;
}

/** The weekly average that compounds to the annual return: dividing by 52 would turn 8.3% into 8.6%. */
export const weeklyMean = (mu: number) => (1 + mu) ** (1 / 52) - 1;

type Draws = Pick<MvInput, 'mu' | 'cov' | 'rets' | 'method' | 'df' | 'block' | 'recentre' | 'seed'>;
/**
 * Fills `out` with one week of returns for every holding. `skip` paths of `weeks` weeks are passed over without
 * drawing them, so a run split between several workers uses the very same numbers. Outside the bootstrap `skip` is even.
 */
export function weekSampler(i: Draws, skip = 0, weeks = 0): (out: Float64Array, first: boolean) => void {
  const n = i.mu.length;
  // Kept in arrays, and read once a week: this loop is where nearly all the time goes.
  const at = new Int32Array(1), start = (used: number) => { at[0] = (i.seed + Math.imul(used, STEP)) | 0; };
  if (i.method === 'bootstrap') {
    const T = i.rets![0].length;
    const shift = i.rets!.map((r, a) => (i.recentre ? weeklyMean(i.mu[a]) - r.reduce((s, x) => s + x, 0) / T : 0));
    let row = 0, left = 0;
    start(skip * Math.ceil(weeks / i.block));
    // Circular blocks: each starts at a random week and wraps round the end, so every week is equally likely.
    return (out, first) => { if (first || !left) { at[0] += STEP; row = Math.floor(mix(at[0]) * T); left = i.block; } for (let a = 0; a < n; a++) out[a] = i.rets![a][row] + shift[a]; row = (row + 1) % T; left--; };
  }
  const L = cholesky(i.cov);
  if (!L) throw new Error('La covarianza non è definita positiva.');
  const l = Float64Array.from({ length: n * n }, (_, k) => L[Math.floor(k / n)][k % n] / Math.sqrt(52)), m = Float64Array.from(i.mu, weeklyMean);
  const fat = i.method === 't', odd = fat && i.df % 2 === 1, pairs = fat ? i.df >> 1 : 0;
  // Normals come two at a time, so an even number of paths always ends on a whole pair.
  start(skip * weeks * (n + (odd ? 1 : 0) + pairs));
  const z = new Float64Array(n), rest = new Float64Array([NaN]);
  return (out) => {
    let a = at[0], spare = rest[0], k = 1, q = 0;
    if (spare === spare) { z[q++] = spare; spare = NaN; }
    for (; q < n; q += 2) {
      const r = Math.sqrt(-2 * Math.log(1 - mix((a = (a + STEP) | 0)))), g = 2 * Math.PI * mix((a = (a + STEP) | 0));
      z[q] = r * Math.cos(g);
      if (q + 1 < n) z[q + 1] = r * Math.sin(g); else spare = r * Math.sin(g);
    }
    if (fat) {
      // One χ² for the whole week: all holdings share the bad draw, which is what makes tails move together.
      let chi = 0;
      for (let d = 0; d < pairs; d++) chi -= 2 * Math.log(1 - mix((a = (a + STEP) | 0)));
      if (odd) {
        if (spare === spare) { chi += spare ** 2; spare = NaN; }
        else { const r = Math.sqrt(-2 * Math.log(1 - mix((a = (a + STEP) | 0)))), g = 2 * Math.PI * mix((a = (a + STEP) | 0)); chi += (r * Math.cos(g)) ** 2; spare = r * Math.sin(g); }
      }
      k = Math.sqrt((i.df - 2) / chi);
    }
    at[0] = a; rest[0] = spare;
    for (let x = 0, o = 0; x < n; x++, o += n) { let s = 0; for (let b = 0; b <= x; b++) s += l[o + b] * z[b]; out[x] = m[x] + s * k; }
  };
}

/** What a stretch of paths leaves behind: values at each mark, the worst fall of each path, the withdrawals that found no money left, how many ran out of it. */
export interface Stretch { grid: Float64Array[]; dds: Float64Array; unpaid: Float64Array; ruin: number }
/** The weeks at which values are kept: sixty points are enough to draw the bands. */
const marksOf = (i: MvInput) => { const steps = Math.round(i.years * 52), marks = Math.min(60, steps); return Array.from({ length: marks + 1 }, (_, k) => Math.round((k * steps) / marks)); };

/** Paths from `from` (even) up to `to`. However a run is divided, its paths are the same. */
export function runPaths(i: MvInput, from = 0, to = i.sims): Stretch {
  const err = validateMv(i);
  if (err) throw new Error(err);
  const used = i.w.map((x, a) => (x > 0 ? a : -1)).filter((a) => a >= 0);
  const pick = <T,>(v: T[]) => used.map((a) => v[a]);
  const markAt = marksOf(i), steps = markAt[markAt.length - 1], size = to - from, w = pick(i.w), n = w.length, feeW = (1 - i.fee) ** (1 / 52);
  const next = weekSampler({ ...i, mu: pick(i.mu), cov: pick(i.cov).map(pick), rets: i.rets && pick(i.rets) }, from, steps);
  const grid = markAt.map(() => new Float64Array(size)), dds = new Float64Array(size), unpaid = new Float64Array(size);
  const pays = Array.from({ length: steps + 1 }, (_, k) => Math.floor((k * 12) / 52) > Math.floor(((k - 1) * 12) / 52));
  const h = new Float64Array(n), r = new Float64Array(n);
  const planned = Math.max(0, -i.monthly) * pays.reduce((s, x, k) => s + (k && x ? 1 : 0), 0);
  let ruin = 0;
  for (let p = 0; p < size; p++) {
    for (let a = 0; a < n; a++) h[a] = w[a] * i.capital;
    let v = i.capital, unit = 1, peak = 1, dd = 0, mark = 1, taken = 0;
    grid[0][p] = v;
    for (let k = 1; k <= steps; k++) {
      next(r, k === 1);
      if (v > 0) {
        const before = v;
        v = 0;
        for (let a = 0; a < n; a++) { h[a] *= Math.max(0, 1 + r[a]) * feeW; v += h[a]; }
        if (i.rebalance === 'quarterly' && k % 13 === 0 && v > 0) {
          let traded = 0;
          for (let a = 0; a < n; a++) traded += Math.abs(h[a] - w[a] * v);
          v -= traded * i.cost;
          for (let a = 0; a < n; a++) h[a] = w[a] * v;
        }
        unit *= v / before;
        if (unit > peak) peak = unit; else if (1 - unit / peak > dd) dd = 1 - unit / peak;
        if (pays[k] && i.monthly && v > 0) {
          // Deposits buy the target mix; withdrawals sell every holding in proportion.
          const f = i.monthly > 0 ? i.monthly * (1 - i.cost) : Math.max(-v, i.monthly);
          if (f > 0) for (let a = 0; a < n; a++) h[a] += w[a] * f; else for (let a = 0; a < n; a++) h[a] *= 1 + f / v;
          v += f;
          if (f < 0) taken -= f;
        }
        if (!(v > 1e-9)) { v = 0; h.fill(0); }
      }
      if (k === markAt[mark]) grid[mark++][p] = v;
    }
    dds[p] = dd;
    // Money that was never paid out is not a gain, even if the plan counted on it.
    if (v <= 0) { ruin++; unpaid[p] = Math.max(0, planned - taken); }
  }
  return { grid, dds, unpaid, ruin };
}

/** Puts the stretches of a run back together, in order, and reads the results off all its paths. */
export function gather(i: MvInput, parts: Stretch[]): MvResult {
  const all = (of: (s: Stretch) => Float64Array) => { if (parts.length === 1) return of(parts[0]); const out = new Float64Array(i.sims); let at = 0; for (const s of parts) { out.set(of(s), at); at += of(s).length; } return out; };
  const markAt = marksOf(i), marks = markAt.length - 1, months = Math.floor((markAt[marks] * 12) / 52), ruin = parts.reduce((s, x) => s + x.ruin, 0);
  const grid = markAt.map((_, k) => all((s) => s.grid[k])), dds = all((s) => s.dds);
  const paths = Array.from({ length: Math.min(14, i.sims) }, (_, p) => grid.map((g) => g[p]));
  const invested = i.capital + months * i.monthly, paidIn = i.capital + months * Math.max(0, i.monthly);
  // What each path has earned: what is left, plus what was really withdrawn, less what was paid in. From the worst.
  const unpaid = all((s) => s.unpaid), earned = grid[marks].map((x, p) => (x - invested - unpaid[p]) / paidIn).sort();
  const sorted = grid.map((g) => g.sort()), fin = sorted[marks];
  dds.sort();
  const tail = Math.max(1, Math.floor(i.sims * 0.05)), histogram = distribution(fin, invested);
  const { w, mu, cov, rets, ...input } = i;
  return {
    input, paths, histogram, invested, paidIn,
    bands: sorted.map((g, k) => ({ t: markAt[k] / 52, q: PCTS.map((q) => quantile(g, q / 100)) })), finals: PCTS.map((q) => quantile(fin, q / 100)),
    probLoss: fin.reduce((c, x) => c + (x < invested ? 1 : 0), 0) / i.sims,
    gains: PCTS.map((q) => quantile(earned, q / 100)), var95: quantile(earned, 0.05), cvar95: earned.subarray(0, tail).reduce((a, b) => a + b, 0) / tail,
    ddMedian: quantile(dds, 0.5), dd95: quantile(dds, 0.95), probDD20: dds.reduce((c, x) => c + (x > 0.2 ? 1 : 0), 0) / i.sims, probRuin: ruin / i.sims, worst: fin[0], mean: fin.reduce((s, x) => s + x, 0) / i.sims, sorted: fin,
  };
}

export const simulateMany = (i: MvInput): MvResult => gather(i, [runPaths(i)]);
