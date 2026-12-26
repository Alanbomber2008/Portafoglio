import { tailProbability, type Confidence } from './risk';

/**
 * How a year can end. `normal` and `t5` compound independent weeks, exactly as the simulation does; `crisis` ties the weeks
 * together: the whole year has the shape of a single week. Same mean and same standard deviation, compounding included.
 */
export type YearTail = 'normal' | 't5' | 'crisis';
const SIZE = 4096, REACH = 12, WEEKS = 52;

/** Discrete Fourier transform in place; `back` undoes it, apart from the factor SIZE. */
function transform(re: Float64Array, im: Float64Array, back = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len / 2, step = ((back ? 2 : -2) * Math.PI) / len;
    for (let k = 0; k < half; k++) {
      const c = Math.cos(step * k), s = Math.sin(step * k);
      for (let i = k; i < n; i += len) {
        const j = i + half, a = re[j] * c - im[j] * s, b = re[j] * s + im[j] * c;
        re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b;
      }
    }
  }
}
/** Cumulative probability of the result, at SIZE + 1 evenly spaced points: of the logarithm of growth when weeks compound. */
interface Law { from: number; dx: number; cdf: Float64Array; log: boolean }
function law(mu: number, vol: number, tail: YearTail, years: number): Law {
  const s = vol * Math.sqrt(years), width = 2 * REACH * s, dx = width / SIZE, cdf = new Float64Array(SIZE + 1);
  if (tail === 'crisis') {
    // The standard deviation that independent weeks reach once compounded, so that only the shape differs.
    const n = years * WEEKS, m = (1 + mu) ** (1 / WEEKS), end = (1 + mu) ** years, sd = end * Math.sqrt((1 + vol ** 2 / WEEKS / m ** 2) ** n - 1), step = (2 * REACH * sd) / SIZE, from = end - 1 - REACH * sd;
    for (let i = 0; i <= SIZE; i++) cdf[i] = tailProbability((from + i * step - end + 1) / sd, 't5');
    return { from, dx: step, cdf, log: false };
  }
  // One week first: the probability of each small step of its logarithm, in a circle that starts at zero.
  const weeks = years * WEEKS, m = (1 + mu) ** (1 / WEEKS) - 1, sd = vol / Math.sqrt(WEEKS), re = new Float64Array(SIZE), im = new Float64Array(SIZE);
  const upTo = (x: number) => tailProbability((Math.exp(x) - 1 - m) / sd, tail);
  let low = 0;
  for (let i = -SIZE / 2; i < SIZE / 2; i++) { const high = i === SIZE / 2 - 1 ? 1 : upTo((i + 0.5) * dx); re[(i + SIZE) % SIZE] = high - low; low = high; }
  transform(re, im);
  // Adding up independent weeks multiplies their transforms.
  for (let i = 0; i < SIZE; i++) { const r = Math.hypot(re[i], im[i]) ** weeks, a = Math.atan2(im[i], re[i]) * weeks; re[i] = r * Math.cos(a); im[i] = r * Math.sin(a); }
  transform(re, im, true);
  let sum = 0;
  for (let i = 0; i < SIZE; i++) cdf[i + 1] = sum += Math.max(0, re[(i + SIZE / 2) % SIZE]) / SIZE;
  for (let i = 0; i <= SIZE; i++) cdf[i] /= sum;
  return { from: (-SIZE / 2 - 0.5) * dx, dx, cdf, log: true };
}

const N = 20000;
export interface Outcome { /** N evenly spaced quantiles of the return, from the lowest. */ quantiles: Float64Array; /** Probability of a return of r or less. */ below: (r: number) => number }
const kept = new Map<string, Outcome>();
/** The return over `years`. Nobody can lose more than everything. */
export function outcome(mu: number, vol: number, tail: YearTail, years = 1): Outcome {
  const key = `${mu} ${vol} ${tail} ${years}`, known = kept.get(key);
  if (known) return known;
  const { from, dx, cdf, log } = law(mu, vol, tail, years), quantiles = new Float64Array(N);
  for (let k = 0, i = 0; k < N; k++) {
    const p = (k + 0.5) / N;
    while (i < SIZE - 1 && cdf[i + 1] < p) i++;
    const x = from + (i + Math.min(1, Math.max(0, (p - cdf[i]) / (cdf[i + 1] - cdf[i] || 1)))) * dx;
    quantiles[k] = log ? Math.exp(x) - 1 : Math.max(-1, x);
  }
  const below = (r: number) => {
    if (r <= -1 && log) return 0;
    const x = ((log ? Math.log(1 + r) : r) - from) / dx, i = Math.floor(x);
    return i < 0 ? cdf[0] : i >= SIZE ? 1 : cdf[i] + (x - i) * (cdf[i + 1] - cdf[i]);
  };
  if (kept.size > 60) kept.clear();
  const out = { quantiles, below };
  kept.set(key, out);
  return out;
}
/** VaR and CVaR as positive fractions of capital. Never below zero. */
export function yearLoss(mu: number, vol: number, conf: Confidence, tail: YearTail, years = 1) {
  const q = outcome(mu, vol, tail, years).quantiles, n = Math.round((N * (100 - conf)) / 100);
  return { var: Math.max(0, -(q[n - 1] + q[n]) / 2), cvar: Math.max(0, -q.subarray(0, n).reduce((s, x) => s + x, 0) / n) };
}
/**
 * Mean, VaR and CVaR of a year whose return goes through `f`, such as a put. The loss of the average bad year is not
 * the average of the losses: the whole distribution has to be transformed and ranked again.
 */
export function yearThrough(mu: number, vol: number, f: (r: number) => number, tail: YearTail = 't5') {
  const y = outcome(mu, vol, tail).quantiles.map(f).sort(), mean = (n: number) => y.subarray(0, n).reduce((s, x) => s + x, 0) / n;
  return { mean: mean(N), var95: y[N / 20], cvar95: mean(N / 20), cvar99: mean(N / 100) };
}
