import { cholesky, type Mat, type Vec } from '../engine/linalg';
import { PCTS, quantile, rng } from './montecarlo';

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
  input: { capital: number; years: number; sims: number };
  bands: { t: number; q: number[] }[];
  finals: number[];
  paths: number[][];
  histogram: { from: number; to: number; count: number }[];
  invested: number;
  paidIn: number;
  probLoss: number;
  /** On the money paid in, as signed returns. */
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

/** Fills `out` with one week of returns for every holding. */
export function weekSampler(i: Pick<MvInput, 'mu' | 'cov' | 'rets' | 'method' | 'df' | 'block' | 'recentre' | 'seed'>): (out: Float64Array, first: boolean) => void {
  const n = i.mu.length, u = rng(i.seed);
  if (i.method === 'bootstrap') {
    const T = i.rets![0].length;
    const shift = i.rets!.map((r, a) => (i.recentre ? weeklyMean(i.mu[a]) - r.reduce((s, x) => s + x, 0) / T : 0));
    let at = 0, left = 0;
    // Circular blocks: each starts at a random week and wraps round the end, so every week is equally likely.
    return (out, first) => { if (first || !left) { at = Math.floor(u() * T); left = i.block; } for (let a = 0; a < n; a++) out[a] = i.rets![a][at] + shift[a]; at = (at + 1) % T; left--; };
  }
  const L = cholesky(i.cov);
  if (!L) throw new Error('La covarianza non è definita positiva.');
  const l = Float64Array.from({ length: n * n }, (_, k) => L[Math.floor(k / n)][k % n] / Math.sqrt(52)), m = i.mu.map(weeklyMean), z = new Float64Array(n);
  let spare = NaN;
  const normal = () => { if (spare === spare) { const s = spare; spare = NaN; return s; } const r = Math.sqrt(-2 * Math.log(1 - u())), a = 2 * Math.PI * u(); spare = r * Math.sin(a); return r * Math.cos(a); };
  return (out) => {
    for (let a = 0; a < n; a++) z[a] = normal();
    let k = 1;
    if (i.method === 't') {
      // One χ² for the whole week: all holdings share the bad draw, which is what makes tails move together.
      let chi = 0;
      for (let d = 2; d <= i.df; d += 2) chi -= 2 * Math.log(1 - u());
      if (i.df % 2) chi += normal() ** 2;
      k = Math.sqrt((i.df - 2) / chi);
    }
    for (let a = 0; a < n; a++) { let s = 0; for (let b = 0, o = a * n; b <= a; b++) s += l[o + b] * z[b]; out[a] = m[a] + s * k; }
  };
}

export function simulateMany(i: MvInput): MvResult {
  const err = validateMv(i);
  if (err) throw new Error(err);
  const used = i.w.map((x, a) => (x > 0 ? a : -1)).filter((a) => a >= 0);
  const pick = <T,>(v: T[]) => used.map((a) => v[a]);
  const w = pick(i.w), n = w.length;
  const next = weekSampler({ ...i, mu: pick(i.mu), cov: pick(i.cov).map(pick), rets: i.rets && pick(i.rets) });
  const steps = Math.round(i.years * 52), marks = Math.min(60, steps), feeW = (1 - i.fee) ** (1 / 52);
  const markAt = Array.from({ length: marks + 1 }, (_, k) => Math.round((k * steps) / marks));
  const grid = markAt.map(() => new Float64Array(i.sims)), dds = new Float64Array(i.sims);
  const months = Math.floor((steps * 12) / 52), pays = Array.from({ length: steps + 1 }, (_, k) => Math.floor((k * 12) / 52) > Math.floor(((k - 1) * 12) / 52));
  const h = new Float64Array(n), r = new Float64Array(n);
  let ruin = 0;
  for (let p = 0; p < i.sims; p++) {
    for (let a = 0; a < n; a++) h[a] = w[a] * i.capital;
    let v = i.capital, unit = 1, peak = 1, dd = 0, mark = 1;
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
        }
        if (!(v > 1e-9)) { v = 0; h.fill(0); }
      }
      if (k === markAt[mark]) grid[mark++][p] = v;
    }
    dds[p] = dd;
    if (v <= 0) ruin++;
  }
  const paths = Array.from({ length: Math.min(14, i.sims) }, (_, p) => grid.map((g) => g[p]));
  const sorted = grid.map((g) => g.sort()), fin = sorted[marks];
  dds.sort();
  const invested = i.capital + months * i.monthly, paidIn = i.capital + months * Math.max(0, i.monthly);
  const tail = Math.max(1, Math.floor(i.sims * 0.05)), lo = quantile(fin, 0.002), hi = quantile(fin, 0.99), width = (hi - lo) / 40 || 1;
  const histogram = Array.from({ length: 40 }, (_, b) => ({ from: lo + b * width, to: lo + (b + 1) * width, count: 0 }));
  for (const x of fin) if (x >= lo && x <= hi) histogram[Math.min(39, Math.floor((x - lo) / width))].count++;
  return {
    input: { capital: i.capital, years: i.years, sims: i.sims }, paths, histogram, invested, paidIn,
    bands: sorted.map((g, k) => ({ t: markAt[k] / 52, q: PCTS.map((q) => quantile(g, q / 100)) })), finals: PCTS.map((q) => quantile(fin, q / 100)),
    probLoss: fin.reduce((c, x) => c + (x < invested ? 1 : 0), 0) / i.sims,
    var95: (quantile(fin, 0.05) - invested) / paidIn, cvar95: (fin.subarray(0, tail).reduce((a, b) => a + b, 0) / tail - invested) / paidIn,
    ddMedian: quantile(dds, 0.5), dd95: quantile(dds, 0.95), probDD20: dds.reduce((c, x) => c + (x > 0.2 ? 1 : 0), 0) / i.sims, probRuin: ruin / i.sims, worst: fin[0], mean: fin.reduce((s, x) => s + x, 0) / i.sims, sorted: fin,
  };
}
