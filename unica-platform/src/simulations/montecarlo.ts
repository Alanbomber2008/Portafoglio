export interface McInput {
  capital: number;
  /** Annual, decimal. */
  mu: number;
  vol: number;
  years: number;
  sims: number;
  /** Added each month; negative means a withdrawal. */
  monthly: number;
  dist: 'normal' | 't5';
  seed: number;
}

export const PCTS = [5, 10, 25, 50, 75, 90, 95] as const;
export interface McResult {
  input: McInput;
  /** One entry per checkpoint: time in years, and wealth at each percentile in PCTS. */
  bands: { t: number; q: number[] }[];
  finals: number[];
  /** Starting capital plus contributions, before any withdrawal. */
  paidIn: number;
  histogram: { from: number; to: number; count: number }[];
  paths: number[][];
  invested: number;
  probLoss: number;
  /** 95% sampling interval of probLoss. */
  probLossCI: [number, number];
  medianCI: [number, number];
  p5CI: [number, number];
  mean: number;
  /** Tail measures as returns on the money put in. */
  var95: number;
  cvar95: number;
  probDD20: number;
  probRuin: number;
}

export function validateMc(i: McInput): string | null {
  if (!(i.capital > 0)) return 'Il capitale iniziale deve essere sopra zero.';
  if (!(i.vol >= 0 && i.vol <= 2)) return 'La volatilità deve essere tra 0% e 200%.';
  if (!(Math.abs(i.mu) <= 1)) return 'Il rendimento atteso deve essere tra −100% e 100%.';
  if (!(i.years >= 0.25 && i.years <= 20)) return 'L’orizzonte deve essere tra 3 mesi e 20 anni.';
  if (!(Number.isInteger(i.sims) && i.sims >= 100 && i.sims <= 50000)) return 'Usa tra 100 e 50.000 simulazioni.';
  if (!Number.isInteger(i.seed)) return 'Il seme deve essere un numero intero.';
  if (!Number.isFinite(i.monthly)) return 'Inserisci un importo mensile, oppure 0.';
  if (i.monthly < 0 && i.capital + i.monthly * i.years * 12 <= 0) return 'I prelievi previsti superano il capitale iniziale. Riduci l’importo o accorcia l’orizzonte.';
  return null;
}

/** mulberry32: small, fast, and the same sequence for the same seed. */
/** Step of the generator's counter. Each number depends only on the counter, so any point of the sequence can be reached directly. */
export const STEP = 0x6d2b79f5;
export const mix = (a: number) => {
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => mix((a = (a + STEP) | 0));
}

export function sampler(seed: number, dist: 'normal' | 't5') {
  const u = rng(seed);
  let spare: number | null = null;
  const normal = () => {
    if (spare !== null) { const s = spare; spare = null; return s; }
    const r = Math.sqrt(-2 * Math.log(1 - u()));
    const a = 2 * Math.PI * u();
    spare = r * Math.sin(a);
    return r * Math.cos(a);
  };
  if (dist === 'normal') return normal;
  // Student-t with 5 degrees of freedom, rescaled to unit variance. χ²₅ = χ²₄ + z².
  return () => {
    const z = normal();
    const c = normal();
    const chi = -2 * Math.log((1 - u()) * (1 - u())) + c * c;
    return (z / Math.sqrt(chi / 5)) * Math.sqrt(0.6);
  };
}

/** Linear-interpolated quantile of an ascending array. */
export function quantile(s: ArrayLike<number>, p: number) {
  const k = (s.length - 1) * p;
  const f = Math.floor(k);
  return s[f] + (s[Math.min(f + 1, s.length - 1)] - s[f]) * (k - f);
}

const STEPS_PER_YEAR = 52;

/**
 * Bars between round values, one edge exactly on the money paid in: the bars below it add up to the probability of a loss.
 * The first and the last also hold everything beyond them, so together they always make the whole.
 */
export function distribution(sorted: ArrayLike<number>, invested: number): { from: number; to: number; count: number }[] {
  const n = sorted.length, at = (q: number) => sorted[Math.min(n - 1, Math.floor(q * n))], lo = at(0.002), hi = at(0.99);
  const raw = (hi - lo) / 36 || 1, mag = 10 ** Math.floor(Math.log10(raw)), width = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw * 0.999)!;
  const a = Math.min(0, Math.floor((lo - invested) / width)), b = Math.max(1, Math.ceil((hi - invested) / width));
  const bars = Array.from({ length: b - a }, (_, i) => ({ from: invested + (a + i) * width, to: invested + (a + i + 1) * width, count: 0 }));
  for (let i = 0; i < n; i++) bars[Math.max(0, Math.min(b - a - 1, Math.floor((sorted[i] - invested) / width) - a))].count++;
  return bars;
}

export function simulate(i: McInput): McResult {
  const err = validateMc(i);
  if (err) throw new Error(err);
  const steps = Math.round(i.years * STEPS_PER_YEAR);
  const marks = Math.min(60, steps);
  const markAt = Array.from({ length: marks + 1 }, (_, k) => Math.round((k * steps) / marks));
  const grid = markAt.map(() => new Float64Array(i.sims));
  const draw = sampler(i.seed, i.dist);
  const m = i.mu / STEPS_PER_YEAR;
  const s = i.vol / Math.sqrt(STEPS_PER_YEAR);
  const flowAt = Array.from({ length: steps + 1 }, (_, k) => Math.floor((k * 12) / STEPS_PER_YEAR) - Math.floor(((k - 1) * 12) / STEPS_PER_YEAR));
  const months = Math.floor((steps * 12) / STEPS_PER_YEAR);
  const earned = new Float64Array(i.sims);
  let dd20 = 0;
  let ruin = 0;
  for (let p = 0; p < i.sims; p++) {
    let v = i.capital;
    let unit = 1;
    let peak = 1;
    let dd = 0;
    let next = 1;
    let taken = 0;
    grid[0][p] = v;
    for (let k = 1; k <= steps; k++) {
      const g = Math.max(0, 1 + m + s * draw());
      unit *= g;
      if (unit > peak) peak = unit;
      else if (1 - unit / peak > dd) dd = 1 - unit / peak;
      if (v > 0) { const f = Math.max(-v * g, flowAt[k] * i.monthly); taken -= Math.min(0, f); v = v * g + f; if (v <= 0) v = 0; }
      if (k === markAt[next]) grid[next++][p] = v;
    }
    if (dd > 0.2) dd20++;
    if (v <= 0) ruin++;
    // Withdrawals that found no money left are not a gain.
    earned[p] = (v - i.capital - months * Math.max(0, i.monthly) + taken) / (i.capital + months * Math.max(0, i.monthly));
  }
  const paths = Array.from({ length: Math.min(24, i.sims) }, (_, p) => grid.map((g) => g[p]));
  const sorted = grid.map((g) => g.slice().sort());
  const finals = sorted[marks];
  earned.sort();
  const invested = i.capital + months * i.monthly;
  // Gains are measured against all money paid in, so withdrawals do not shrink the base.
  const paidIn = i.capital + months * Math.max(0, i.monthly);
  const losses = finals.reduce((c, v) => c + (v < invested ? 1 : 0), 0);
  const pl = losses / i.sims;
  // Wilson interval for a proportion; order statistics for quantiles.
  const z = 1.96;
  const nn = i.sims;
  const mid = (pl + (z * z) / (2 * nn)) / (1 + (z * z) / nn);
  const half = (z * Math.sqrt((pl * (1 - pl)) / nn + (z * z) / (4 * nn * nn))) / (1 + (z * z) / nn);
  const qCI = (q: number): [number, number] => { const e = z * Math.sqrt((q * (1 - q)) / nn); return [quantile(finals, Math.max(0, q - e)), quantile(finals, Math.min(1, q + e))]; };
  const tailN = Math.max(1, Math.floor(nn * 0.05));
  const histogram = distribution(finals, invested);
  return {
    input: i, invested, paidIn, histogram, paths,
    bands: sorted.map((g, k) => ({ t: markAt[k] / STEPS_PER_YEAR, q: PCTS.map((q) => quantile(g, q / 100)) })),
    finals: PCTS.map((q) => quantile(finals, q / 100)),
    probLoss: pl, probLossCI: [Math.max(0, mid - half), Math.min(1, mid + half)],
    medianCI: qCI(0.5), p5CI: qCI(0.05),
    mean: finals.reduce((a, b) => a + b, 0) / nn,
    var95: quantile(earned, 0.05),
    cvar95: earned.subarray(0, tailN).reduce((a, b) => a + b, 0) / tailN,
    probDD20: dd20 / nn, probRuin: ruin / nn,
  };
}
