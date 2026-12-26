import { describe, expect, it } from 'vitest';
import { HOLDINGS, LIMITS, PILLARS, PUBLISHED, VIEWS } from '../src/data/portfolio';
import { impliedAversion, posterior, PUBLISHED_VIEWS, reconstructPrior, VIEW_ROWS } from '../src/engine/bl';
import { dot } from '../src/engine/linalg';
import { buildModel } from '../src/engine/model';
import { optimise, type Problem } from '../src/optimization/optimizer';

const m = buildModel({ volOverrides: {}, muOverrides: {} }).model!;
const prior = reconstructPrior(m.cov, m.mu);
const pick = (f: (h: (typeof HOLDINGS)[number]) => boolean, [lo, hi]: readonly [number, number] | number[]) => ({ a: HOLDINGS.map((h) => (f(h) ? 1 : 0)), lo: lo / 100, hi: hi / 100 });
const solve = (mu: number[]) => {
  const problem: Problem = { cov: m.cov, mu, rf: PUBLISHED.riskFree / 100, lo: HOLDINGS.map(() => 0), hi: HOLDINGS.map((h) => (h.assetClass === 'Equity' ? LIMITS.stock : 10) / 100), groups: [...(['Equity', 'Bond', 'Commodity'] as const).map((c) => pick((h) => h.assetClass === c, LIMITS[c])), ...PILLARS.map((p) => pick((h) => h.pillar === p.id, [0, p.id === 'ai' || p.id === 'pqs' ? 18 : 100]))] };
  const r = optimise(problem, { type: 'riskAversion', value: impliedAversion(m) }, 1);
  if (!r.ok) throw new Error(r.reason);
  return r.best.w;
};

describe('Black-Litterman', () => {
  it('adding a view always brings its own combination closer to it, by no more than the whole way', () => {
    for (const [id, v] of Object.entries(PUBLISHED_VIEWS)) if (VIEW_ROWS[id]) {
      const at = (views: typeof PUBLISHED_VIEWS) => dot(VIEW_ROWS[id], posterior(m.cov, prior, views)) - v.q / 100;
      const without = at({ ...PUBLISHED_VIEWS, [id]: { ...v, on: false } }), share = at(PUBLISHED_VIEWS) / without;
      expect(share, id).toBeGreaterThanOrEqual(0); expect(share, id).toBeLessThan(1);
    }
  });
  it('returns the published portfolio at the published views', () => {
    posterior(m.cov, prior, PUBLISHED_VIEWS).forEach((x, i) => expect(x).toBeCloseTo(m.mu[i], 10));
    solve(posterior(m.cov, prior, PUBLISHED_VIEWS)).forEach((w, i) => expect(w * 100).toBeCloseTo(HOLDINGS[i].weight, 1));
  });
  it('returns the prior without views', () => expect(posterior(m.cov, prior, {})).toEqual(prior));
  it('moves a single view by its confidence', () => {
    const p = VIEW_ROWS.gold;
    const post = posterior(m.cov, prior, { gold: { q: 20, confidence: 40, on: true } });
    expect(dot(p, post)).toBeCloseTo(dot(p, prior) + 0.4 * (0.2 - dot(p, prior)), 10);
  });
  it('raises an asset’s weight when its view improves', () => {
    const w = solve(posterior(m.cov, prior, { ...PUBLISHED_VIEWS, copper: { q: 15, confidence: 40, on: true } }));
    const i = HOLDINGS.findIndex((h) => h.id === 'copper');
    expect(w[i]).toBeGreaterThan(HOLDINGS[i].weight / 100);
  });
  it('leaves out only the views on assets that are not held', () => expect(VIEWS.filter((v) => !VIEW_ROWS[v.id]).map((v) => v.id)).toEqual(['long', 'nvda']));
  it('keeps the reconstructed prior in a sensible range', () => prior.forEach((x) => { expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(0.25); }));
});
