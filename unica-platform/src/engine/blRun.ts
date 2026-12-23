import { HOLDINGS, LIMITS, PUBLISHED, VIEWS } from '../data/portfolio';
import { CLASSES } from '../pages/shared';
import type { Problem } from '../optimization/optimizer';
import { equilibrium, impliedAversion, posterior, PUBLISHED_VIEWS, reconstructPrior, trackingError, type ViewSet } from './bl';
import { dot, matVec, type Vec } from './linalg';
import { IDS, ORIGINAL_VEC, type RiskModel } from './model';

export interface BlInput { views: ViewSet; prior: 'report' | 'equal'; tau: number; aversion: number | null; mandate: boolean }
export const BL_DEFAULT: BlInput = { views: PUBLISHED_VIEWS, prior: 'report', tau: PUBLISHED.tau, aversion: null, mandate: true };
const EQUAL = IDS.map(() => 1 / IDS.length);

export const blUntouched = (x: BlInput) => x.aversion === null && x.mandate && x.prior === 'report' && x.tau === PUBLISHED.tau
  && VIEWS.every((v) => { const a = x.views[v.id], b = PUBLISHED_VIEWS[v.id]; return a.on === b.on && a.q === b.q && a.confidence === b.confidence; });

/** Prior, posterior and the optimisation that turns the posterior into weights. */
export function blSetup(base: RiskModel, x: BlInput) {
  const lambda = x.aversion ?? impliedAversion(base);
  const prior = x.prior === 'report' ? reconstructPrior(base.cov, base.mu) : equilibrium(base.cov, EQUAL, lambda);
  return { lambda, prior, mu: posterior(base.cov, prior, x.views, x.tau) };
}
export function blProblem(base: RiskModel, mu: Vec, mandate: boolean): Problem {
  const row = (f: (h: (typeof HOLDINGS)[number]) => boolean, lo: number, hi: number) => ({ a: HOLDINGS.map((h) => (f(h) ? 1 : 0)), lo: lo / 100, hi: hi / 100 });
  return {
    cov: base.cov, mu, rf: PUBLISHED.riskFree / 100, lo: HOLDINGS.map(() => 0), hi: HOLDINGS.map((h) => (!mandate ? 1 : h.assetClass === 'Equity' ? LIMITS.stock / 100 : 0.1)),
    groups: mandate ? [...CLASSES.map((c) => row((h) => h.assetClass === c.id, LIMITS[c.id][0], LIMITS[c.id][1])), ...(['ai', 'pqs'] as const).map((t) => row((h) => h.pillar === t, 0, LIMITS.theme))] : [],
  };
}
/** Percent with two decimals; the largest position absorbs the rounding, so the total is exactly 100. */
export function roundWeights(w: Vec): Record<string, number> {
  const r = w.map((x) => Math.round(x * 1e4) / 100), big = r.indexOf(Math.max(...r));
  r[big] = +(r[big] + 100 - r.reduce((a, b) => a + b, 0)).toFixed(2);
  return Object.fromEntries(IDS.map((id, i) => [id, r[i]]));
}
export function blStats(base: RiskModel, mu: Vec, w: Vec) {
  const ret = dot(w, mu), vol = Math.sqrt(dot(w, matVec(base.cov, w)));
  return { ret, vol, sharpe: (ret - PUBLISHED.riskFree / 100) / vol, te: trackingError(base.cov, w, ORIGINAL_VEC), traded: w.reduce((s, x, i) => s + Math.abs(x - ORIGINAL_VEC[i]), 0) };
}
