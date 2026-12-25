import { HOLDINGS, LIMITS, PUBLISHED, VIEWS } from '../data/portfolio';
import { CLASSES } from '../pages/shared';
import { optimise, type Problem } from '../optimization/optimizer';
import { equilibrium, impliedAversion, posterior, predictiveCov, PUBLISHED_VIEWS, reconstructPrior, trackingError, type ViewSet } from './bl';
import { dot, matVec, type Mat, type Vec } from './linalg';
import { IDS, ORIGINAL_VEC, type RiskModel } from './model';

export interface BlInput { views: ViewSet; prior: 'report' | 'equal'; tau: number; aversion: number | null; mandate: boolean; /** Adds the uncertainty of the mean to the risk: Σ + M in place of Σ. The report does not. */ uncertain: boolean }
export const BL_DEFAULT: BlInput = { views: PUBLISHED_VIEWS, prior: 'report', tau: PUBLISHED.tau, aversion: null, mandate: true, uncertain: false };
const EQUAL = IDS.map(() => 1 / IDS.length);

export const blUntouched = (x: BlInput) => x.aversion === null && x.mandate && !x.uncertain && x.prior === 'report' && x.tau === PUBLISHED.tau
  && VIEWS.every((v) => { const a = x.views[v.id], b = PUBLISHED_VIEWS[v.id]; return a.on === b.on && a.q === b.q && a.confidence === b.confidence; });

/** Prior, posterior and the optimisation that turns the posterior into weights. */
export function blSetup(base: RiskModel, x: BlInput) {
  const lambda = x.aversion ?? impliedAversion(base);
  const prior = x.prior === 'report' ? reconstructPrior(base.cov, base.mu) : equilibrium(base.cov, EQUAL, lambda);
  return { lambda, prior, mu: posterior(base.cov, prior, x.views, x.tau), cov: x.uncertain ? predictiveCov(base.cov, x.views, x.tau) : base.cov };
}
export function blProblem(cov: Mat, mu: Vec, mandate: boolean): Problem {
  const row = (f: (h: (typeof HOLDINGS)[number]) => boolean, lo: number, hi: number) => ({ a: HOLDINGS.map((h) => (f(h) ? 1 : 0)), lo: lo / 100, hi: hi / 100 });
  return {
    cov, mu, rf: PUBLISHED.riskFree / 100, lo: HOLDINGS.map(() => 0), hi: HOLDINGS.map((h) => (!mandate ? 1 : h.assetClass === 'Equity' ? LIMITS.stock / 100 : 1)),
    groups: mandate ? [...CLASSES.map((c) => row((h) => h.assetClass === c.id, LIMITS[c.id][0], LIMITS[c.id][1])), ...(['ai', 'pqs'] as const).map((t) => row((h) => h.pillar === t, 0, LIMITS.theme))] : [],
  };
}
/** Percent with four decimals, so that sums of weights at a limit do not seem to exceed it; the largest position absorbs the rounding, so the total is exactly 100. */
export function roundWeights(w: Vec): Record<string, number> {
  const r = w.map((x) => Math.round(x * 1e6) / 1e4), big = r.indexOf(Math.max(...r));
  r[big] = +(r[big] + 100 - r.reduce((a, b) => a + b, 0)).toFixed(4);
  return Object.fromEntries(IDS.map((id, i) => [id, r[i]]));
}
/**
 * The closest weights that respect every limit of the mandate, volatility included: the least sum of squared changes.
 * Closeness alone fixes the weights; when volatility is still too high, risk is given just enough say to bring it back. Null when nothing fits.
 */
export function nearestWithin(w: Vec, cov: Mat): Vec | null {
  // A hair inside the limit, so that rounding the weights cannot cross it.
  const cap = LIMITS.vol / 100 - 1e-5;
  const at = (k: number) => { const r = optimise(blProblem(cov.map((row, i) => row.map((x, j) => k * x + (i === j ? 1 : 0))), w, true), { type: 'riskAversion', value: 1 }, 1); return r.ok ? r.best.w : null; };
  const vol = (x: Vec) => Math.sqrt(dot(x, matVec(cov, x)));
  let best = at(0);
  if (!best || vol(best) <= cap) return best;
  let lo = 0, hi = 1;
  for (best = at(hi); best && vol(best) > cap; best = at(hi)) { lo = hi; hi *= 4; if (hi > 1e4) return null; }
  for (let i = 0; i < 14 && best; i++) { const mid = (lo + hi) / 2, x = at(mid); if (!x) return null; if (vol(x) > cap) lo = mid; else { hi = mid; best = x; } }
  return best;
}
/** `traded` adds purchases and sales; one-way turnover is half of it. */
export function blStats(cov: Mat, mu: Vec, w: Vec) {
  const ret = dot(w, mu), vol = Math.sqrt(dot(w, matVec(cov, w)));
  return { ret, vol, sharpe: (ret - PUBLISHED.riskFree / 100) / vol, te: trackingError(cov, w, ORIGINAL_VEC), traded: w.reduce((s, x, i) => s + Math.abs(x - ORIGINAL_VEC[i]), 0) };
}

/** The same optimisation with one view (or all of them) moved from no confidence at all upwards. */
export const SWEEP = Array.from({ length: 11 }, (_, k) => k * 10);
/** For a single view the step is its confidence; for all views it is the share of each one's confidence that is kept. */
export const atConfidence = (views: ViewSet, id: string | 'all', x: number): ViewSet => Object.fromEntries(Object.entries(views).map(([k, v]) => [k, id === 'all' ? { ...v, confidence: (v.confidence * x) / 100 } : k === id ? { ...v, confidence: x, on: true } : v]));
export function sweepProblems(base: RiskModel, x: BlInput, id: string | 'all') {
  return SWEEP.map((c) => { const s = blSetup(base, { ...x, views: atConfidence(x.views, id, c) }); return { problem: blProblem(s.cov, s.mu, x.mandate), aversion: s.lambda }; });
}
