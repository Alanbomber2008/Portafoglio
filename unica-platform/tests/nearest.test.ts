import { describe, expect, it } from 'vitest';
import { HOLDINGS, ORIGINAL_WEIGHTS } from '../src/data/portfolio';
import { MARKET } from '../src/data/market';
import { nearestWithin, roundWeights } from '../src/engine/blRun';
import { dot, matVec, type Mat, type Vec } from '../src/engine/linalg';
import { estimate, panelOf } from '../src/engine/market';
import { ORIGINAL_VEC } from '../src/engine/model';
import { checkLimits, type Weights } from '../src/engine/portfolio';
import { rebalanceGroup } from '../src/engine/swan';

const cov: Mat = estimate(panelOf(MARKET)!.rets, 'mix').cov, vec = (w: Weights): Vec => HOLDINGS.map((h) => w[h.id] / 100), vol = (x: Vec, c = cov) => Math.sqrt(dot(x, matVec(c, x)));
describe('the closest portfolio inside the mandate', () => {
  it('leaves an admissible portfolio alone', () => nearestWithin(ORIGINAL_VEC, cov)!.forEach((x, i) => expect(x).toBeCloseTo(ORIGINAL_VEC[i], 4)));
  it('respects all six limits from every single pillar at 0, 40 and 80%', () => {
    for (const p of ['real', 'defensive', 'ai', 'pqs', 'income'] as const) for (const q of [0, 40, 80]) {
      const x = roundWeights(nearestWithin(vec(rebalanceGroup(ORIGINAL_WEIGHTS, (h) => h.pillar === p, q)), cov)!);
      expect(checkLimits(x, vol(vec(x))).filter((c) => !c.ok).map((c) => c.label), `${p} ${q}`).toEqual([]);
    }
  });
  it('also brings volatility back, giving up no more than needed, and says when nothing fits', () => {
    const wild = cov.map((r) => r.map((x) => x * 1.6)), x = nearestWithin(ORIGINAL_VEC, wild)!;
    expect(vol(ORIGINAL_VEC, wild)).toBeGreaterThan(0.17);
    expect(vol(x, wild)).toBeLessThanOrEqual(0.16); expect(vol(x, wild)).toBeGreaterThan(0.1595);
    expect(nearestWithin(ORIGINAL_VEC, cov.map((r) => r.map((y) => y * 9)))).toBeNull();
  });
});
