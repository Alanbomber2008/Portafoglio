import { protectedReturn, putPrice, readSwan, rebalancePillar, recovery, scaleShock, swanName } from '../src/engine/swan';
import { describe, expect, it } from 'vitest';
import { SOURCE_CORRELATION } from '../src/data/correlation';
import { CAPITAL, HOLDINGS, ORIGINAL_WEIGHTS, PILLARS, PUBLISHED, PUBLISHED_MC } from '../src/data/portfolio';
import { cholesky, sum } from '../src/engine/linalg';
import { buildModel, IDS } from '../src/engine/model';
import { analyse, checkLimits, classWeight, normalise, pillarWeight, scalePillar, totalWeight } from '../src/engine/portfolio';
import { decompose, meanCorrelation, parametricVar, stressCorrelation, tailProbability } from '../src/engine/risk';
import { instrumentMoves, propagate, runStress, SCENARIOS, ZERO_SHOCK } from '../src/engine/stress';
import { optimise, type Problem } from '../src/optimization/optimizer';
import { sampler, simulate, validateMc, type McInput } from '../src/simulations/montecarlo';
import { csvTemplate, drawdowns, historicalVar, ledoitWolf, monthly, parsePrices, portfolioReturns, summary } from '../src/analytics/series';

import { covarianceFrom } from '../src/engine/market';
import { validate } from '../src/engine/validation';
import ref from './reference.json';

const built = buildModel({ volOverrides: {}, muOverrides: {} });
const model = built.model!;
const original = analyse(ORIGINAL_WEIGHTS, model)!;

describe('source data', () => {
  it('has 24 holdings that add up to the published totals', () => {
    expect(HOLDINGS).toHaveLength(24);
    expect(totalWeight(ORIGINAL_WEIGHTS)).toBeCloseTo(100, 10);
    for (const p of PILLARS) expect(pillarWeight(ORIGINAL_WEIGHTS, p.id)).toBeCloseTo(p.weight, 10);
    expect(['Equity', 'Bond', 'Commodity'].map((c) => classWeight(ORIGINAL_WEIGHTS, c as 'Equity'))).toEqual([73, 15, 12]);
    expect(sum(PILLARS.map((p) => p.riskShare))).toBeCloseTo(99.9, 6);
  });
  it('matches the published dollar exposure', () => {
    const usd = sum(HOLDINGS.filter((h) => h.usd).map((h) => h.weight));
    expect(usd).toBeCloseTo(PUBLISHED.usdExposure, 10);
    expect(usd + ORIGINAL_WEIGHTS.gold).toBeCloseTo(PUBLISHED.usdExposureWithGold, 10);
  });
  it('reads a usable correlation matrix that agrees with the published averages', () => {
    const c = SOURCE_CORRELATION;
    c.forEach((r, i) => { expect(r[i]).toBe(1); r.forEach((v, j) => expect(v).toBe(c[j][i])); });
    expect(cholesky(c)).not.toBeNull();
    const eq = HOLDINGS.flatMap((h, i) => (h.assetClass === 'Equity' ? [i] : []));
    expect(Math.abs(meanCorrelation(c) - PUBLISHED.meanCorrelation)).toBeLessThan(0.015);
    expect(Math.abs(meanCorrelation(c, eq) - PUBLISHED.meanEquityCorrelation)).toBeLessThan(0.015);
  });
  it('satisfies the published mandate limits', () => {
    expect(checkLimits(ORIGINAL_WEIGHTS, original.risk.vol).filter((c) => !c.ok)).toEqual([]);
  });
});

describe('risk model', () => {
  it('reproduces the published return, volatility, Sharpe ratio and risk shares', () => {
    expect(original.risk.vol * 100).toBeCloseTo(15, 6);
    expect(original.ret * 100).toBeCloseTo(8.3, 6);
    expect(original.sharpe).toBeCloseTo(0.39, 2);
    for (const p of PILLARS) {
      const share = sum(original.risk.share.filter((_, i) => HOLDINGS[i].pillar === p.id));
      expect(share * 100).toBeCloseTo(p.riskShare / 0.999, 5);
    }
    expect(original.risk.share[IDS.indexOf('thales')] * 100).toBeCloseTo(8, 5);
  });
  it('has components that reconcile to total risk, and marginals that match a numerical derivative', () => {
    expect(sum(original.risk.component)).toBeCloseTo(original.risk.vol, 12);
    expect(sum(original.risk.share)).toBeCloseTo(1, 12);
    const e = 1e-6;
    const w = original.w.slice();
    w[3] += e;
    expect((decompose(w, model.cov).vol - original.risk.vol) / e).toBeCloseTo(original.risk.marginal[3], 5);
  });
  it('refuses unusable inputs', () => {
    expect(buildModel({ volOverrides: { gold: 0 }, muOverrides: {} }).model).toBeNull();
    expect(buildModel({ volOverrides: { gold: NaN }, muOverrides: {} }).model).toBeNull();
    expect(buildModel({ volOverrides: {}, muOverrides: { gold: NaN } }).model).toBeNull();
    expect(analyse({ ...ORIGINAL_WEIGHTS, gold: 9 }, model)).toBeNull();
    expect(analyse({ ...ORIGINAL_WEIGHTS, gold: -1, silver: 11 }, model)).toBeNull();
  });
  it('keeps stressed correlations valid and raises risk', () => {
    const s = stressCorrelation(model.corr, 0.5);
    expect(cholesky(s)).not.toBeNull();
    expect(s[0][1]).toBeGreaterThan(model.corr[0][1]);
  });
  it('computes parametric tails', () => {
    const n = parametricVar(0, 0.1, 1, 95, 'normal');
    expect(n.var).toBeCloseTo(0.16449, 4);
    expect(n.cvar).toBeCloseTo(0.20627, 4);
    // Student-t against a large sample
    const d = sampler(1, 't5');
    const x = Float64Array.from({ length: 400000 }, d).sort();
    const t = parametricVar(0, 1, 1, 95, 't5');
    expect(-x[20000]).toBeCloseTo(t.var, 1);
    expect(-x.subarray(0, 20000).reduce((a, b) => a + b, 0) / 20000).toBeCloseTo(t.cvar, 1);
  });
});

describe('allocation', () => {
  it('normalises and scales pillars', () => {
    const w = normalise({ ...ORIGINAL_WEIGHTS, gold: 28 })!;
    expect(totalWeight(w)).toBeCloseTo(100, 10);
    expect(normalise(Object.fromEntries(IDS.map((i) => [i, 0])))).toBeNull();
    const s = scalePillar(ORIGINAL_WEIGHTS, 'ai', 33);
    expect(pillarWeight(s, 'ai')).toBeCloseTo(33, 10);
    expect(s.alphabet).toBeCloseTo(12, 10);
    const zero = scalePillar(ORIGINAL_WEIGHTS, 'ai', 0);
    expect(scalePillar(zero, 'ai', 16.5).alphabet).toBeCloseTo(6, 10);
  });
});

describe('stress', () => {
  it('reproduces the published dollar scenario and reconciles', () => {
    const r = runStress(ORIGINAL_WEIGHTS, SCENARIOS.find((s) => s.id === 'usd')!.shock);
    expect(r.total * 100).toBeCloseTo(-3.2, 1);
    expect(sum(r.rows.map((x) => x.contribution))).toBeCloseTo(r.total, 12);
    expect(sum(r.rows.map((x) => x.after))).toBeCloseTo(100, 8);
    expect(runStress(ORIGINAL_WEIGHTS, ZERO_SHOCK).total).toBe(0);
    for (const s of SCENARIOS) for (const m of Object.values(instrumentMoves(s.shock))) expect(m).toBeGreaterThan(-1);
  });
  it('propagates a shock by beta', () => {
    const p = propagate(model.cov, new Map([[0, -0.2]]))!;
    expect(p[0]).toBe(-0.2);
    expect(p[1]).toBeCloseTo((model.cov[1][0] / model.cov[0][0]) * -0.2, 10);
  });
});

describe('monte carlo', () => {
  const base: McInput = { capital: 1e7, mu: 0.083, vol: 0.15, years: 3, sims: 10000, monthly: 0, dist: 't5', seed: 42 };
  const r = simulate(base);
  it('is reproducible', () => {
    expect(simulate(base).finals).toEqual(r.finals);
    expect(simulate({ ...base, seed: 43 }).finals).not.toEqual(r.finals);
  });
  it('lands on the published three-year simulation', () => {
    const pub = PUBLISHED_MC[1];
    expect(Math.abs((r.finals[3] / 1e7 - 1) * 100 - pub.median)).toBeLessThan(2);
    expect(Math.abs((r.finals[0] / 1e7 - 1) * 100 - pub.p5)).toBeLessThan(2);
    expect(Math.abs((r.finals[6] / 1e7 - 1) * 100 - pub.p95)).toBeLessThan(5);
    expect(Math.abs(r.probLoss * 100 - pub.loss)).toBeLessThan(2);
    expect(Math.abs(r.cvar95 * 100 - pub.cvar)).toBeLessThan(2);
    console.log('MC 3y', { median: r.finals[3], p5: r.finals[0], p95: r.finals[6], loss: r.probLoss, cvar: r.cvar95, dd20: r.probDD20 });
  });
  it('handles flows and zero volatility exactly', () => {
    const f = simulate({ ...base, mu: 0, vol: 0, sims: 100, years: 1, monthly: 1000 });
    expect(f.invested).toBe(1e7 + 12000);
    expect(f.finals[3]).toBeCloseTo(f.invested, 4);
    const w = simulate({ ...f.input, monthly: -50000 });
    expect(w.paidIn).toBe(1e7);
    expect(w.cvar95).toBeCloseTo(0, 9);
    expect(f.probLoss).toBe(0);
  });
  it('validates inputs', () => {
    expect(validateMc(base)).toBeNull();
    expect(validateMc({ ...base, sims: 10 })).toBeTruthy();
    expect(validateMc({ ...base, capital: NaN })).toBeTruthy();
    expect(validateMc({ ...base, monthly: -1e6 })).toBeTruthy();
  });
});

describe('optimizer', () => {
  const p: Problem = { cov: ref.cov, mu: ref.mu, rf: 0.02, lo: [0, 0, 0, 0, 0], hi: [0.4, 0.4, 0.4, 0.4, 0.4], groups: [] };
  const vol = (w: number[]) => decompose(w, ref.cov).vol;
  const run = (o: Parameters<typeof optimise>[1]) => { const x = optimise(p, o); if (!x.ok) throw new Error(x.reason); return x.best; };
  it('agrees with SLSQP', () => {
    expect(run({ type: 'minVol' }).vol).toBeCloseTo(vol(ref.minVol), 5);
    expect(run({ type: 'targetReturn', value: 0.075 }).vol).toBeCloseTo(vol(ref.target), 5);
    const s = run({ type: 'maxSharpe' });
    const rs = ref.sharpe.reduce((a, w, i) => a + w * ref.mu[i], 0);
    expect((s.ret - 0.02) / s.vol).toBeCloseTo((rs - 0.02) / vol(ref.sharpe), 3);
  });
  it('returns nothing when limits conflict or inputs are bad', () => {
    expect(optimise({ ...p, hi: [0.1, 0.1, 0.1, 0.1, 0.1] }, { type: 'minVol' }).ok).toBe(false);
    expect(optimise(p, { type: 'targetReturn', value: 0.5 }).ok).toBe(false);
    expect(optimise(p, { type: 'volCap', value: 0.0001 }).ok).toBe(false);
    expect(optimise({ ...p, mu: [NaN, 0, 0, 0, 0] }, { type: 'minVol' }).ok).toBe(false);
    expect(optimise({ ...p, cov: p.cov.map(() => [1, 1, 1, 1, 1]) }, { type: 'minVol' }).ok).toBe(false);
  });
  it('returns the original portfolio for max Sharpe under implied returns', () => {
    const t0 = performance.now();
    const full: Problem = { cov: model.cov, mu: model.mu, rf: 0.025, lo: IDS.map(() => 0), hi: IDS.map(() => 0.2), groups: PILLARS.map((q) => ({ a: HOLDINGS.map((h) => (h.pillar === q.id ? 1 : 0)), lo: 0, hi: 0.5 })) };
    const o = optimise(full, { type: 'maxSharpe' });
    if (!o.ok) throw new Error(o.reason);
    console.log('24-asset optimise ms', Math.round(performance.now() - t0), 'frontier', o.frontier.length);
    expect((o.best.ret - 0.025) / o.best.vol).toBeCloseTo(original.sharpe, 3);
    o.best.w.forEach((w, i) => expect(Math.abs(w - original.w[i])).toBeLessThan(0.01));
    for (let i = 1; i < o.frontier.length; i++) expect(o.frontier[i].vol).toBeGreaterThanOrEqual(o.frontier[i - 1].vol - 1e-6);
  });
});

describe('price analytics (synthetic fixtures, used in tests only)', () => {
  it('matches scikit-learn Ledoit-Wolf', () => {
    const r = ledoitWolf(ref.X);
    expect(r.shrinkage).toBeCloseTo(ref.shrink, 8);
    r.cov.forEach((row, i) => row.forEach((v, j) => expect(v).toBeCloseTo(ref.lw[i][j], 10)));
  });
  it('computes drawdown, VaR and months', () => {
    expect(drawdowns([0.1, -0.5, 0.2]).max).toBeCloseTo(-0.5, 12);
    const v = historicalVar(Array.from({ length: 101 }, (_, i) => (i - 50) / 100), 95);
    expect(v.var).toBeCloseTo(0.45, 10);
    expect(v.cvar).toBeCloseTo(0.475, 10);
    expect(monthly(['2026-01-30', '2026-01-31', '2026-02-01'], [0.1, 0.2])).toEqual([{ month: '2026-01', value: expect.closeTo(0.1, 10) }, { month: '2026-02', value: expect.closeTo(0.2, 10) }]);
  });
  it('imports a price file without inventing rows', () => {
    const draw = sampler(9, 'normal');
    const head = csvTemplate().trim();
    const px = head.split(';').slice(1).map(() => 100);
    const rows = Array.from({ length: 120 }, (_, k) => {
      const d = new Date(Date.UTC(2024, 0, 5 + 7 * k)).toISOString().slice(0, 10);
      const common = draw() * 0.01;
      px.forEach((_, i) => (px[i] *= 1 + common + draw() * 0.015));
      return `${d};${px.map((x, i) => (k === 5 && i === 0 ? '' : x.toFixed(6).replace('.', ','))).join(';')}`;
    });
    const r = parsePrices([head, ...rows].join('\n'), 'x.csv');
    if ('error' in r) throw new Error(r.error);
    expect(r.table.periodsPerYear).toBe(52);
    expect(r.table.dates).toHaveLength(119);
    const c = covarianceFrom(r.table)!;
    expect(cholesky(c.cov)).not.toBeNull();
    const m = buildModel({ volOverrides: {}, muOverrides: {}, imported: c }).model!;
    expect(analyse(ORIGINAL_WEIGHTS, m)!.ret * 100).toBeCloseTo(8.3, 8);
    const pr = portfolioReturns(r.table, ORIGINAL_WEIGHTS)!;
    expect(summary(pr, 52, 0.025).vol).toBeGreaterThan(0);
  });
  it('explains bad files', () => {
    expect(parsePrices('a,b\n1,2', 'x')).toHaveProperty('error');
    expect(parsePrices('date,gold,silver\n2026-13-45,1,2', 'x')).toHaveProperty('error');
    expect(parsePrices('date,gold,silver\n2026-01-01,1,2', 'x')).toHaveProperty('error');
  });
});

describe('black swan tools', () => {
  it('scales shocks without passing a total loss', () => {
    const s = scaleShock(SCENARIOS.find((x) => x.id === 'severe')!.shock, 2.5);
    expect(s.buckets.financials).toBe(-100);
    expect(s.buckets.gold).toBe(-12.5);
    expect(readSwan(swanName('Recessione', 1.5))).toMatchObject({ size: 1.5, preset: { id: 'recession' } });
    expect(readSwan('Recessione (modificato)').preset).toBeNull();
  });
  it('keeps the total at 100% when one pillar moves, even from extremes', () => {
    const all = rebalancePillar(ORIGINAL_WEIGHTS, 'ai', 100);
    expect(totalWeight(all)).toBeCloseTo(100, 9);
    const back = rebalancePillar(all, 'ai', 16.5);
    expect(totalWeight(back)).toBeCloseTo(100, 9);
    expect(back.gold).toBeCloseTo(8, 9);
  });
  it('prices a put to the textbook value and floors the loss', () => {
    // Black–Scholes, S 100, K 100, r 5%, σ 20%, one year: 5.5735
    expect(putPrice(1, 0.2, 0.05) * 100).toBeCloseTo(5.5735, 3);
    const c = putPrice(0.8, 0.2, 0.025);
    expect(protectedReturn(-0.2, 1, 0.8, 0.2, 0.025)).toBeCloseTo(0.8 * (1 - c) - 1, 12);
    expect(protectedReturn(0.1, 0, 0.8, 0.2, 0.025)).toBeCloseTo(0.1, 12);
  });
  it('knows a 50% loss needs a 100% gain', () => { expect(recovery(0.5)).toBe(1); });
});

describe('validation and tails', () => {
  it('passes every live check on the original portfolio and catches a bad total', () => {
    const model = buildModel({ volOverrides: {}, muOverrides: {} }).model;
    const st = { weights: { ...ORIGINAL_WEIGHTS }, capital: CAPITAL, shock: SCENARIOS[0].shock };
    expect(validate(st, model).filter((t) => !t.ok)).toEqual([]);
    expect(validate({ ...st, weights: { ...st.weights, gold: 9 } }, model).filter((t) => !t.ok).length).toBeGreaterThan(0);
  });
  it('matches reference tail probabilities', () => {
    // SciPy: norm.cdf(-1), norm.cdf(-4), t.cdf(-2.015048, 5)
    expect(tailProbability(-1, 'normal')).toBeCloseTo(0.158655, 6);
    expect(tailProbability(-4, 'normal') / 3.16712e-5).toBeCloseTo(1, 4);
    expect(tailProbability(-2.015048 * Math.sqrt(0.6), 't5')).toBeCloseTo(0.05, 6);
    expect(tailProbability(1, 'normal') + tailProbability(-1, 'normal')).toBeCloseTo(1, 12);
  });
});
