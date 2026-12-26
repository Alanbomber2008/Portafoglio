import { dot, matVec, type Mat, type Vec } from './linalg';

export interface RiskResult {
  /** Annualised volatility, decimal. */
  vol: number;
  /** Marginal contribution to risk: ∂σ/∂w. */
  marginal: Vec;
  /** wᵢ · marginalᵢ. Adds up to vol. */
  component: Vec;
  /** component ÷ vol. Adds up to 1. */
  share: Vec;
}

/** Euler decomposition of σ = √(wᵀΣw). */
export function decompose(w: Vec, cov: Mat): RiskResult {
  const sw = matVec(cov, w);
  const vol = Math.sqrt(Math.max(0, dot(w, sw)));
  const marginal = sw.map((x) => (vol > 0 ? x / vol : 0));
  const component = marginal.map((m, i) => m * w[i]);
  return { vol, marginal, component, share: component.map((c) => (vol > 0 ? c / vol : 0)) };
}

/** Weighted average of stand-alone volatilities ÷ portfolio volatility. */
export const diversificationRatio = (w: Vec, vols: Vec, vol: number) => (vol > 0 ? dot(w, vols) / vol : 0);
export const hhi = (w: Vec) => w.reduce((s, x) => s + x * x, 0);

/** Average off-diagonal correlation, optionally over a subset. */
export function meanCorrelation(corr: Mat, idx = corr.map((_, i) => i)): number {
  let s = 0;
  let n = 0;
  for (let a = 0; a < idx.length; a++) for (let b = a + 1; b < idx.length; b++) { s += corr[idx[a]][idx[b]]; n++; }
  return n ? s / n : NaN;
}

/** Correlation between two sub-portfolios held at the given weights. */
export function groupCorrelation(w: Vec, cov: Mat, a: number[], b: number[]): number | null {
  const c = (x: number[], y: number[]) => x.reduce((s, i) => s + y.reduce((t, j) => t + w[i] * w[j] * cov[i][j], 0), 0);
  const va = c(a, a);
  const vb = c(b, b);
  return va > 0 && vb > 0 ? c(a, b) / Math.sqrt(va * vb) : null;
}

export type Tail = 'normal' | 't5';
export type Confidence = 95 | 99;
// Quantiles, and expected shortfall in units of σ. The t values are rescaled by √(3/5) to unit variance.
const TAIL: Record<Tail, Record<Confidence, { z: number; es: number }>> = {
  normal: { 95: { z: 1.644854, es: 2.062713 }, 99: { z: 2.326348, es: 2.665214 } },
  t5: { 95: { z: 2.015048 * Math.sqrt(0.6), es: 2.890129 * Math.sqrt(0.6) }, 99: { z: 3.36493 * Math.sqrt(0.6), es: 4.452429 * Math.sqrt(0.6) } },
};

/** Parametric loss as positive fractions of capital, over `years`. Never below zero. */
export function parametricVar(mu: number, vol: number, years: number, conf: Confidence, tail: Tail) {
  const { z, es } = TAIL[tail][conf];
  const s = vol * Math.sqrt(years);
  return { var: Math.max(0, z * s - mu * years), cvar: Math.max(0, es * s - mu * years) };
}

/** Moves every correlation a fraction k of the way towards 1. Stays positive semi-definite. */
export const stressCorrelation = (corr: Mat, k: number): Mat => corr.map((r, i) => r.map((c, j) => (i === j ? 1 : c + k * (1 - c))));

/** Volatility when every correlation moves a share k of the way to 1: a closed form, so the whole curve costs nothing. */
export const volAt = (w: Vec, vols: Vec, vol: number, k: number) => Math.sqrt((1 - k) * vol ** 2 + k * dot(w, vols) ** 2);
/** The shock at which the portfolio reaches a volatility; null when it never does. */
export function shockAt(w: Vec, vols: Vec, vol: number, limit: number): number | null {
  const all = dot(w, vols) ** 2 - vol ** 2, k = (limit ** 2 - vol ** 2) / all;
  return all > 0 && k <= 1 ? Math.max(0, k) : null;
}

/** Lower-tail probability at z standard deviations. The t version is rescaled to unit variance. */
export function tailProbability(z: number, tail: Tail): number {
  if (tail === 't5') {
    const th = Math.atan(z / Math.sqrt(0.6) / Math.sqrt(5));
    const c = Math.cos(th);
    return 0.5 + (th + Math.sin(th) * c * (1 + (2 / 3) * c * c)) / Math.PI;
  }
  // Complementary error function by continued fraction in the tail, by series near the centre.
  const x = Math.abs(z);
  const phi = Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI);
  let q: number;
  if (x < 3) {
    let term = x, s = x;
    for (let n = 1; n < 80; n++) { term *= (x * x) / (2 * n + 1); s += term; }
    q = 0.5 - phi * s;
  } else {
    let f = 0;
    for (let n = 60; n > 0; n--) f = n / (x + f);
    q = phi / (x + f);
  }
  return z < 0 ? q : 1 - q;
}
