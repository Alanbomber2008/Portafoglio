import { HOLDINGS, ORIGINAL_WEIGHTS, PUBLISHED, VIEWS } from '../data/portfolio';
import type { Holding } from '../data/types';
import { cholesky, cholSolve, dot, matVec, type Mat, type Vec } from './linalg';
import { ORIGINAL_VEC, type RiskModel } from './model';

/** One view as the user has it: expected 12-month return and confidence, both percent. */
export interface ViewInput { q: number; confidence: number; on: boolean }
export type ViewSet = Record<string, ViewInput>;
export const PUBLISHED_VIEWS: ViewSet = Object.fromEntries(VIEWS.map((v) => [v.id, { q: v.q, confidence: v.confidence, on: true }]));

/** Original-weight basket of the holdings that match, summing to 1. */
const basket = (f: (h: Holding) => boolean): Vec => {
  const t = HOLDINGS.reduce((s, h) => s + (f(h) ? ORIGINAL_WEIGHTS[h.id] : 0), 0);
  return HOLDINGS.map((h) => (f(h) ? ORIGINAL_WEIGHTS[h.id] / t : 0));
};
const equities = basket((h) => h.assetClass === 'Equity');
const minus = (a: Vec, b: Vec) => a.map((x, i) => x - b[i]);

/**
 * The published views as rows over the 24 holdings. “Equities” are the portfolio's own 19, because the
 * team's global reference is not published. Two published views concern assets that are not held
 * (all-maturity government bonds, NVIDIA): they have no row, so they cannot move these weights.
 */
export const VIEW_ROWS: Record<string, Vec> = {
  govt: basket((h) => h.bucket === 'govt'),
  linkers: basket((h) => h.bucket === 'linkers'),
  gold: basket((h) => h.bucket === 'gold'),
  copper: basket((h) => h.bucket === 'copper'),
  ai: basket((h) => h.pillar === 'ai'),
  pqs: minus(basket((h) => h.pillar === 'pqs'), equities),
  energy: minus(basket((h) => h.bucket === 'energy'), equities),
  fin: minus(basket((h) => h.bucket === 'financials'), equities),
};

/**
 * Gain K and the active rows. Ω is diagonal with ω = (1 − c) ÷ c · pΣpᵀ, so confidence c moves a single view
 * by exactly c of the way from prior to view. τ multiplies both terms and cancels out.
 */
function gain(cov: Mat, views: ViewSet) {
  const ids = Object.keys(VIEW_ROWS).filter((id) => views[id]?.on && views[id].confidence > 0);
  const P = ids.map((id) => VIEW_ROWS[id]);
  const SP = P.map((p) => matVec(cov, p));
  const M = P.map((p, i) => SP.map((s, j) => { const v = dot(p, s); const c = Math.min(views[ids[i]].confidence, 99.9) / 100; return i === j ? v / c : v; }));
  const L = ids.length ? cholesky(M) : null;
  return { ids, P, SP, L };
}
/** Prior + K · (q − P · prior). */
export function posterior(cov: Mat, prior: Vec, views: ViewSet): Vec {
  const { ids, P, SP, L } = gain(cov, views);
  if (!L) return prior;
  const x = cholSolve(L, ids.map((id, i) => views[id].q / 100 - dot(P[i], prior)));
  return prior.map((m, a) => m + SP.reduce((s, r, i) => s + r[a] * x[i], 0));
}

/**
 * The prior is not published. This finds the one from which the ten published views lead exactly to the
 * returns the platform already uses (those that reproduce the published 8.3%). Only the views' own
 * combinations P·Π are unknown, so it is a small linear system: (I − A·M⁻¹)·PΠ = Pμ − A·M⁻¹·q, A = PΣPᵀ.
 */
export function reconstructPrior(cov: Mat, target: Vec): Vec {
  const { ids, P, SP, L } = gain(cov, PUBLISHED_VIEWS);
  if (!L) return target;
  const q = ids.map((id) => PUBLISHED_VIEWS[id].q / 100);
  // With x = M⁻¹(q − PΠ): PΠ = Pμ − A·x and M·x = q − PΠ, so (M − A)·x = q − Pμ. M − A = Ω is diagonal.
  const x = ids.map((id, i) => { const c = PUBLISHED_VIEWS[id].confidence / 100; return (q[i] - dot(P[i], target)) / (((1 - c) / c) * dot(P[i], SP[i])); });
  return target.map((m, a) => m - SP.reduce((s, r, i) => s + r[a] * x[i], 0));
}

/** Risk aversion under which the original weights are the best trade-off for the model's own returns. */
export function impliedAversion(m: RiskModel): number {
  const variance = dot(ORIGINAL_VEC, matVec(m.cov, ORIGINAL_VEC));
  return (PUBLISHED.expectedReturn / 100 - PUBLISHED.riskFree / 100) / variance;
}
