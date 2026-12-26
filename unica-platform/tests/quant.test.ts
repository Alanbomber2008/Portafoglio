import { describe, expect, it } from 'vitest';
import { ledoitWolf, mean, stdev } from '../src/analytics/series';
import { MARKET, type Market } from '../src/data/market';
import { ORIGINAL_WEIGHTS, PUBLISHED } from '../src/data/portfolio';
import { omega, posterior, PUBLISHED_VIEWS, reconstructPrior, trackingError, VIEW_ROWS } from '../src/engine/bl';
import { cholesky, dot, eigenvalues, type Mat } from '../src/engine/linalg';
import { backtest, completeWeeks, ensurePD, estimate, panel, PANEL, rebound, replay, rollingCorrelation, sampleCov, shrinkCorrelation, shape } from '../src/engine/market';
import { buildModel, IDS, ORIGINAL_VEC } from '../src/engine/model';
import { sampler } from '../src/simulations/montecarlo';
import { gather, runPaths, simulateMany, validateMv, weekSampler, type MvInput } from '../src/simulations/multivariate';
import { divide, perform, type Task } from '../src/simulations/perform';
// @ts-expect-error plain JavaScript shared with the pipeline
import { asOf, calendar, friday, inspect, readChart, readEcb, toEur, weekly } from '../scripts/ingest-lib.mjs';

const g = sampler(11, 't5');
const N = 24, T = 200;
/** Synthetic returns with a common factor. Used by tests only, never by the page. */
const rets: Mat = (() => { const f = Array.from({ length: T }, () => g() * 0.02); return Array.from({ length: N }, (_, i) => f.map((x) => 0.001 + x * (0.4 + i / 24) + g() * 0.015)); })();
const model = buildModel({ volOverrides: {}, muOverrides: {} }).model!;
const mv = (p: Partial<MvInput> = {}): MvInput => ({ capital: 1e7, w: ORIGINAL_VEC, mu: model.mu, cov: model.cov, rets, method: 't', df: 5, block: 8, recentre: true, years: 1, sims: 4000, monthly: 0, rebalance: 'quarterly', cost: 0, fee: 0, seed: 7, ...p });

describe('covariance', () => {
  it.each(['mix', 'lw', 'sample'] as const)('%s is symmetric and positive definite', (m) => {
    const e = estimate(rets, m);
    e.cov.forEach((r, i) => r.forEach((v, j) => expect(v).toBe(e.cov[j][i])));
    expect(cholesky(e.cov)).not.toBeNull();
    expect(e.minEigen).toBeGreaterThan(0);
    expect(e.ridge).toBe(0);
  });
  it('shrinking the correlations leaves each volatility as observed', () => {
    const { cov, shrinkage } = shrinkCorrelation(rets), s = sampleCov(rets);
    cov.forEach((r, i) => expect(r[i]).toBeCloseTo(s[i][i], 12));
    expect(Math.abs(cov[0][1])).toBeLessThan(Math.abs(s[0][1]));
    expect(shrinkage).toBeGreaterThan(0);
  });
  it('shrinkage is between 0 and 1 and keeps the total variance', () => {
    const { cov, shrinkage } = ledoitWolf(rets), s = sampleCov(rets);
    expect(shrinkage).toBeGreaterThan(0); expect(shrinkage).toBeLessThan(1);
    const tr = (c: Mat) => c.reduce((t, r, i) => t + r[i], 0);
    expect(tr(cov)).toBeCloseTo((tr(s) * (T - 1)) / T, 12);
  });
  it('repairs a singular matrix with a ridge instead of failing', () => {
    const same = [rets[0], rets[0], rets[1]], c = sampleCov(same);
    const r = ensurePD(c);
    expect(r.ridge).toBeGreaterThan(0);
    expect(cholesky(r.cov)).not.toBeNull();
    // Fewer weeks than instruments: the sample matrix has no full rank, the shrunk one does.
    expect(estimate(rets.map((x) => x.slice(0, 12)), 'lw').ridge).toBe(0);
  });
  it('eigenvalues match trace and a known case', () => {
    expect(eigenvalues([[2, 1], [1, 2]]).map((x) => +x.toFixed(10))).toEqual([1, 3]);
    expect(eigenvalues(model.cov).reduce((a, b) => a + b, 0)).toBeCloseTo(model.cov.reduce((s, r, i) => s + r[i], 0), 10);
  });
});

describe('Black-Litterman', () => {
  const prior = reconstructPrior(model.cov, model.mu);
  it('published views and τ give back the published return', () => expect(dot(ORIGINAL_VEC, posterior(model.cov, prior, PUBLISHED_VIEWS)) * 100).toBeCloseTo(PUBLISHED.expectedReturn, 8));
  it('τ near zero keeps the prior; a larger τ moves closer to the views', () => {
    posterior(model.cov, prior, PUBLISHED_VIEWS, 1e-9).forEach((m, i) => expect(m).toBeCloseTo(prior[i], 6));
    const one = { ...Object.fromEntries(Object.keys(PUBLISHED_VIEWS).map((k) => [k, { ...PUBLISHED_VIEWS[k], on: k === 'gold' }])) };
    const gap = (tau: number) => Math.abs(dot(VIEW_ROWS.gold, posterior(model.cov, prior, one, tau)) - 0.1);
    expect(gap(0.2)).toBeLessThan(gap(0.05)); expect(gap(0.05)).toBeLessThan(gap(0.01));
  });
  it('matches the textbook formula with explicit Ω', () => {
    const one = Object.fromEntries(Object.keys(PUBLISHED_VIEWS).map((k) => [k, { ...PUBLISHED_VIEWS[k], on: k === 'gold' }]));
    const p = VIEW_ROWS.gold, tau = 0.12, s = model.cov.map((r) => dot(r, p)), om = omega(model.cov, one).gold;
    const want = prior.map((m, i) => m + (tau * s[i] * (0.1 - dot(p, prior))) / (tau * dot(p, s) + om));
    posterior(model.cov, prior, one, tau).forEach((m, i) => expect(m).toBeCloseTo(want[i], 12));
  });
  it('tracking error is zero against itself and symmetric', () => { const e = IDS.map(() => 1 / 24); expect(trackingError(model.cov, e, e)).toBe(0); expect(trackingError(model.cov, e, ORIGINAL_VEC)).toBeCloseTo(trackingError(model.cov, ORIGINAL_VEC, e), 14); });
});

describe('multivariate Monte Carlo', () => {
  it.each(['t', 'normal', 'bootstrap'] as const)('%s: same seed same result, other seed another', (method) => {
    const a = simulateMany(mv({ method, sims: 300 }));
    expect(simulateMany(mv({ method, sims: 300 }))).toEqual(a);
    expect(simulateMany(mv({ method, sims: 300, seed: 8 })).finals).not.toEqual(a.finals);
  });
  // Odd weeks, odd degrees of freedom and an odd number of holdings are the cases in which half a pair of normals is left over.
  it.each([['t', 5, 0.25, 24], ['t', 4, 0.25, 23], ['t', 3, 1, 23], ['normal', 5, 0.25, 23], ['bootstrap', 5, 0.25, 24]] as const)('%s, ν %i, %f years, %i holdings: split in any way, the same paths', (method, df, years, held) => {
    const i = mv({ method, df, years, sims: 230, w: IDS.map((_, k) => (k < held ? 1 / held : 0)), seed: 4294967295 }), whole = simulateMany(i);
    expect(gather(i, [runPaths(i, 0, 100), runPaths(i, 100, 102), runPaths(i, 102, 230)])).toEqual(whole);
    // Red bars and the stated probability of a loss are the same thing, and no path is left out.
    expect(whole.histogram.filter((b) => b.to <= whole.invested).reduce((s, b) => s + b.count, 0) / whole.input.sims).toBeCloseTo(whole.probLoss, 12);
    expect(whole.histogram.reduce((s, b) => s + b.count, 0)).toBe(whole.input.sims);
  });
  it('dividing a task changes nothing, and an invalid one still says why', () => {
    const same = (t: Task) => { const { parts, join } = divide(t), r = parts.map(perform); expect(join(r.map((x) => (x as { result: unknown }).result))).toEqual((perform(t) as { result: unknown }).result); return parts.length; };
    expect(same({ kind: 'mv', input: mv({ years: 10, sims: 600 }) })).toBeGreaterThan(1);
    expect(same({ kind: 'mvs', inputs: [mv({ years: 10, sims: 300 }), mv({ method: 'bootstrap', years: 10, sims: 300 })] })).toBeGreaterThan(2);
    const bad = divide({ kind: 'mv', input: mv({ years: NaN }) });
    expect(bad.parts.length).toBe(1); expect(perform(bad.parts[0])).toEqual({ ok: false, error: expect.stringMatching(/10 anni/) });
  });
  it.each(['t', 'normal'] as const)('%s reproduces the covariance it was given', (method) => {
    const draw = weekSampler(mv({ method, df: 8 })), out = new Float64Array(N), n = 60000;
    const x = [0, 7, 18].map(() => new Float64Array(n));
    for (let k = 0; k < n; k++) { draw(out, !k); [0, 7, 18].forEach((a, j) => { x[j][k] = out[a]; }); }
    [0, 7, 18].forEach((a, i) => [0, 7, 18].forEach((b, j) => { const u = Array.from(x[i]), v = Array.from(x[j]), mu = mean(u), mv_ = mean(v); const c = (u.reduce((s, q, k) => s + (q - mu) * (v[k] - mv_), 0) / n) * 52, sd = Math.sqrt(model.cov[a][a] * model.cov[b][b]); expect(Math.abs(c - model.cov[a][b]) / sd).toBeLessThan(0.05); }));
  });
  it('bootstrap draws whole observed weeks, in order inside a block', () => {
    const draw = weekSampler(mv({ method: 'bootstrap', recentre: false, block: 4 })), out = new Float64Array(N);
    const at: number[] = [];
    for (let k = 0; k < 40; k++) { draw(out, !k); const t = rets[0].indexOf(out[0]); expect(t).toBeGreaterThanOrEqual(0); rets.forEach((r, a) => expect(out[a]).toBe(r[t])); at.push(t); }
    for (let k = 0; k < 40; k++) if (k % 4) expect(at[k]).toBe((at[k - 1] + 1) % T);
  });
  it('quantiles are ordered and tail measures consistent', () => {
    const r = simulateMany(mv());
    r.bands.forEach((b) => b.q.forEach((x, i) => i && expect(x).toBeGreaterThanOrEqual(b.q[i - 1])));
    expect(r.cvar95).toBeLessThanOrEqual(r.var95); expect(r.dd95).toBeGreaterThanOrEqual(r.ddMedian);
    expect(r.bands[0].q.every((x) => x === 1e7)).toBe(true);
  });
  it('fat tails lose more at the extreme than a bell curve with the same volatility', () => {
    // One quarter, where a single bad week still shows.
    const p = { years: 0.25, sims: 20000, df: 3 };
    expect(simulateMany(mv({ ...p, method: 't' })).bands.length).toBe(14);
    const worst = (method: 't' | 'normal') => { const d = weekSampler(mv({ method, df: 3 })), o = new Float64Array(N); let c = 0; const s = model.cov.reduce((t, r, i) => t + ORIGINAL_VEC[i] * dot(r, ORIGINAL_VEC), 0) / 52; for (let k = 0; k < 40000; k++) { d(o, !k); if (dot(Array.from(o), ORIGINAL_VEC) < -4 * Math.sqrt(s)) c++; } return c; };
    expect(worst('t')).toBeGreaterThan(5 * (worst('normal') + 1));
  });
  it('zero risk is plain compounding; costs and fees only subtract', () => {
    const flat = { cov: model.cov.map((r, i) => r.map((_, j) => (i === j ? 1e-13 : 0))), mu: IDS.map(() => 0.052), method: 'normal' as const, sims: 100 };
    const r = simulateMany(mv(flat));
    expect(r.finals[3] / 1e7).toBeCloseTo(1.052, 6); // the annual return exactly, not (1 + μ ÷ 52)^52
    expect(simulateMany(mv({ ...flat, fee: 0.01 })).finals[3] / r.finals[3]).toBeCloseTo(0.99, 6);
    expect(simulateMany(mv({ cost: 0.01 })).finals[3]).toBeLessThan(simulateMany(mv()).finals[3]);
  });
  it('withdrawals that find no money left are not counted as a gain', () => {
    // One holding that loses 1% a week without any risk: every step can be redone by hand.
    const weekly = 0.99, i = mv({ cov: model.cov.map((r, a) => r.map((_, b) => (a === b ? 1e-13 : 0))), mu: IDS.map(() => weekly ** 52 - 1), method: 'normal', sims: 100, monthly: -800000, cost: 0, fee: 0 }), r = simulateMany(i);
    let v = 1e7, paid = 0;
    for (let k = 1; k <= 52; k++) { v *= weekly; if (Math.floor((k * 12) / 52) > Math.floor(((k - 1) * 12) / 52)) { const f = Math.min(v, 800000); v -= f; paid += f; } }
    expect(r.probRuin).toBe(1); expect(paid).toBeLessThan(12 * 800000);
    expect(r.var95).toBeCloseTo((v + paid - 1e7) / 1e7, 5); expect(r.cvar95).toBeCloseTo(r.var95, 5); expect(r.gains[3]).toBeCloseTo(r.var95, 5);
    // As long as the money lasts, nothing changes.
    const well = simulateMany(mv({ monthly: -10000, sims: 500 })); expect(well.probRuin).toBe(0); well.finals.forEach((x, k) => expect(well.gains[k]).toBeCloseTo((x - well.invested) / well.paidIn, 9));
  });
  it('handles one asset, withdrawals and refuses bad input', () => {
    expect(simulateMany(mv({ w: IDS.map((_, i) => (i ? 0 : 1)), sims: 200 })).finals[3]).toBeGreaterThan(0);
    const out = simulateMany(mv({ monthly: -800000, sims: 500 }));
    expect(out.invested).toBe(4e5); expect(out.finals[0]).toBeGreaterThanOrEqual(0);
    expect(validateMv(mv({ w: IDS.map(() => 0.05) }))).toMatch(/100%/);
    expect(validateMv(mv({ method: 'bootstrap', rets: null }))).toMatch(/prezzi reali/);
    expect(validateMv(mv({ years: 11 }))).toMatch(/10 anni/); expect(validateMv(mv({ df: 2 }))).toMatch(/libertà/);
    expect(validateMv(mv({ monthly: -1e6 }))).toMatch(/prelievi/);
  });
});

describe('history and rebalancing', () => {
  it('weekly rebalancing compounds the weighted return', () => {
    const path = backtest(rets, ORIGINAL_VEC, 'weekly');
    let v = 1; for (let k = 0; k < T; k++) v *= 1 + dot(ORIGINAL_VEC, rets.map((r) => r[k]));
    expect(path).toHaveLength(T + 1); expect(path[T]).toBeCloseTo(v, 10);
    const never = backtest(rets, ORIGINAL_VEC, 'never')[T];
    expect(never).toBeCloseTo(ORIGINAL_VEC.reduce((s, w, i) => s + w * rets[i].reduce((q, r) => q * (1 + r), 1), 0), 10);
    expect(backtest(rets, ORIGINAL_VEC, 'quarterly', 0.01)[T]).toBeLessThan(backtest(rets, ORIGINAL_VEC, 'quarterly')[T]);
  });
  it('rebalancing after a shock: weights drift, and a full rebound restores the untouched mix exactly', () => {
    const moves = IDS.map((_, i) => (i % 2 ? -0.4 : 0.1));
    const r = rebound(ORIGINAL_VEC, moves, 1);
    expect(r.drift.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12); expect(r.hold).toBeCloseTo(0, 12); expect(r.rebalanced).toBeGreaterThan(0);
    expect(rebound(ORIGINAL_VEC, moves, 0).rebalanced).toBeCloseTo(r.loss, 12);
    expect(rebound(ORIGINAL_VEC, IDS.map(() => -1), 0.5).loss).toBe(-1);
  });
  it('replay leaves out an unlisted holding and says so', () => {
    const dates = Array.from({ length: 12 }, (_, k) => new Date(Date.UTC(2020, 0, 3) + k * 6048e5).toISOString().slice(0, 10));
    const down = [100, 105, 90, 80, 85, 90, 95, 100, 101, 102, 103, 104];
    const m: Market = { status: 'ok', asOf: dates[11], generatedAt: '', source: '', fxSource: '', currency: 'EUR', missing: [], dates, meta: {}, log: [], series: { benchmark: down, ...Object.fromEntries(IDS.map((id, i) => [id, i === 3 ? down.map((_, k) => (k < 6 ? null : 100)) : down])) } };
    const r = replay(m, { from: dates[0], to: dates[7] }, ORIGINAL_VEC)!;
    expect([r.start, r.end]).toEqual([dates[1], dates[3]]); expect(r.loss).toBeCloseTo(80 / 105 - 1, 12);
    expect(r.absent).toEqual([IDS[3]]); expect(r.moves[3]).toBeNull(); expect(r.absentWeight).toBeCloseTo(ORIGINAL_VEC[3], 12); expect(r.traded).toBeCloseTo(0, 12);
    expect(completeWeeks(m, IDS)).toHaveLength(6); expect(panel(m)).toBeNull();
  });
  it('shape and rolling correlation', () => {
    const s = shape([-3, -1, 0, 1, 3]); expect(s.skew).toBeCloseTo(0, 12); expect(s.worst).toBe(-3);
    rollingCorrelation(rets[0], rets[0], 52).forEach((x) => expect(x).toBeCloseTo(1, 10));
    expect(rollingCorrelation(rets[0], rets[1], 52)).toHaveLength(T - 51);
  });
});

describe('ingestion', () => {
  it('uses Friday weeks and drops the week in progress', () => {
    expect(friday('2024-01-05')).toBe('2024-01-05'); expect(friday('2024-01-06')).toBe('2024-01-12');
    expect(calendar('2024-01-01', '2024-01-24')).toEqual(['2024-01-05', '2024-01-12', '2024-01-19']);
    expect(calendar('2024-01-01', '2024-01-19').at(-1)).toBe('2024-01-12');
  });
  it('never fills a missing week and reports it', () => {
    const f = ['2024-01-05', '2024-01-12', '2024-01-19', '2024-01-26'], s = weekly([['2024-01-04', 10], ['2024-01-18', 16], ['2024-01-25', 16.5]], f);
    expect(s).toEqual([10, null, 16, 16.5]);
    expect(inspect('x', s, f).map((l: { msg: string }) => l.msg).join()).toMatch(/settimane senza prezzo: 1/);
const w = calendar('2024-01-05', '2024-03-15');
    expect(inspect('x', w.map((_: string, k: number) => (k < 3 ? 100 + k : 103)), w).some((l: { level: string; msg: string }) => l.level === 'errore' && /fermo/.test(l.msg))).toBe(true);
    expect(inspect('x', [null, null], f)[0].level).toBe('errore'); expect(inspect('x', [1, 2, 2, null], f).some((l: { level: string }) => l.level === 'errore')).toBe(true);
  });
  it('converts dollars with a past rate only, and refuses other currencies', () => {
    const fx = readEcb('KEY,TIME_PERIOD,OBS_VALUE\nA,2024-01-02,1.25\nA,2024-01-04,1.1\n');
    expect(toEur([['2024-01-01', 10], ['2024-01-03', 10], ['2024-01-05', 11], ['2024-03-05', 11]], 'USD', fx)).toEqual([['2024-01-03', 8], ['2024-01-05', 10]]);
    expect(() => toEur([], 'GBp', fx)).toThrow(/valuta/); expect(asOf(fx)('2023-12-31')).toBeNull();
  });
  it('reads a chart reply and counts bad days', () => {
    const c = readChart({ chart: { result: [{ meta: { currency: 'EUR', longName: 'X', gmtoffset: 3600 }, timestamp: [1704186000, 1704272400], indicators: { adjclose: [{ adjclose: [5, null] }] } }] } });
    expect(c.rows).toEqual([['2024-01-02', 5]]); expect(c.bad).toBe(1);
    expect(() => readChart({ chart: { error: { description: 'No data' } } })).toThrow('No data');
  });
});

describe.runIf(MARKET)('committed market file', () => {
  it('has every instrument, dated weeks and no invented points', () => {
    const m = MARKET!;
    expect(m.missing).toEqual([]);
    m.dates.forEach((d, i) => { expect(new Date(d).getUTCDay()).toBe(5); if (i) expect(Date.parse(d) - Date.parse(m.dates[i - 1])).toBe(6048e5); });
    expect(m.dates.at(-1)).toBe(m.asOf);
    for (const id of [...IDS, 'benchmark']) { expect(m.series[id]).toHaveLength(m.dates.length); expect(m.series[id].every((x) => x === null || x > 0)).toBe(true); expect(m.meta[id].ticker).toBeTruthy(); }
  });
  it('gives a usable model whose original weights add up', () => {
    expect(PANEL!.rets).toHaveLength(24);
    const e = estimate(PANEL!.rets, 'mix'); expect(e.minEigen).toBeGreaterThan(0);
    expect(IDS.reduce((s, id) => s + ORIGINAL_WEIGHTS[id], 0)).toBeCloseTo(100, 10);
    expect(stdev(PANEL!.rets[0])).toBeGreaterThan(0);
  });
});
