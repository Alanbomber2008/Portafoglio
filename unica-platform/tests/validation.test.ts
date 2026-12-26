/** The engine against tests/validation.json, which scripts/validate.py works out with other libraries and other formulas. */
import { describe, expect, it } from 'vitest';
import { episodes, historicalVar, summary, toReturns, versus } from '../src/analytics/series';
import { MARKET } from '../src/data/market';
import { ORIGINAL_WEIGHTS, PUBLISHED } from '../src/data/portfolio';
import { posterior, predictiveCov, PUBLISHED_VIEWS } from '../src/engine/bl';
import { BL_DEFAULT, blProblem, blSetup } from '../src/engine/blRun';
import { dot, matVec } from '../src/engine/linalg';
import { backtest, betas, CRISES, longPanel, marketModel, ownFall, PANEL, replay, shape } from '../src/engine/market';
import { buildModel, IDS, ORIGINAL_VEC } from '../src/engine/model';
import { analyse } from '../src/engine/portfolio';
import { regimes } from '../src/engine/regimes';
import { meanCorrelation, parametricVar } from '../src/engine/risk';
import { protectedReturn, putPrice } from '../src/engine/swan';
import { outcome, yearLoss, yearThrough, type YearTail } from '../src/engine/year';
import { optimise } from '../src/optimization/optimizer';
import { simulateMany } from '../src/simulations/multivariate';
import ref from './validation.json';

// New prices make the reference stale. `npm run validate` refreshes it; until then this file has nothing to compare.
describe.runIf(MARKET?.asOf === ref.asOf)(`contro il ricalcolo indipendente (${ref.weeks} settimane)`, () => {
  const p = PANEL!, est = marketModel('mix')!, base = buildModel({ volOverrides: {}, muOverrides: {}, imported: est }).model!, a = analyse(ORIGINAL_WEIGHTS, base)!;
  const path = backtest(p.rets, ORIGINAL_VEC, 'quarterly', 0.001), r = toReturns(path);
  const near = (x: number[], y: number[], digits: number) => { expect(x).toHaveLength(y.length); x.forEach((v, i) => expect(v).toBeCloseTo(y[i], digits)); };

  it('stesso ordine degli strumenti e stesse settimane', () => { expect(IDS).toEqual(ref.ids); expect(r).toHaveLength(ref.weeks); });
  it('covarianza', () => {
    near(est.vols, ref.covariance.vols, 10); near(est.cov[0], ref.covariance.firstRow, 10);
    near([est.shrinkage, est.minEigen, meanCorrelation(est.corr)], [ref.covariance.shrinkage, ref.covariance.minEigen, ref.covariance.meanCorr], 7);
  });
  it('rendimento, volatilità, Sharpe e contributi al rischio', () => {
    near([a.ret, a.risk.vol, a.sharpe, a.effective, dot(a.w, base.vols)], [ref.portfolio.ret, ref.portfolio.vol, ref.portfolio.sharpe, ref.portfolio.effective, ref.portfolio.sumOfRisks], 9);
    near(a.risk.marginal, ref.portfolio.marginal, 8); near(a.risk.share, ref.portfolio.share, 8);
  });
  it('VaR e CVaR parametrici', () => ref.parametric.forEach((x) => { const v = parametricVar(PUBLISHED.expectedReturn / 100, a.risk.vol, x.years, x.conf as 95, x.tail as 't5'); near([v.var, v.cvar], [x.var, x.cvar], 6); }));
  it('VaR, CVaR e probabilità a un anno', () => {
    ref.yearly.forEach((x) => { const v = yearLoss(a.ret, a.risk.vol, x.conf as 95, x.tail as YearTail); near([v.var, v.cvar], [x.var, x.cvar], 3); });
    ref.rare.forEach((x) => expect(outcome(a.ret, a.risk.vol, x.tail as YearTail).below(-x.loss) / x.prob).toBeCloseTo(1, 1));
  });
  it('tutte le settimane, crollo COVID compreso', () => {
    const l = longPanel(MARKET, ORIGINAL_VEC)!, s = shape(l.rets[0].map((_, k) => dot(ORIGINAL_VEC, l.rets.map((x) => x[k])))); expect([l.dates[0], l.rets[0].length]).toEqual([ref.long.start, ref.long.weeks]); near([s.worst, s.excess, s.skew], [ref.long.worst, ref.long.excess, ref.long.skew], 9);
  });
  it('storia, confronto con MSCI World e cadute', () => {
    const s = summary(r, 52, PUBLISHED.riskFreeHistorical / 100), v = versus(r, p.bench!, 52), h = ref.history, w = summary(p.bench!, 52, PUBLISHED.riskFreeHistorical / 100), q = historicalVar(r, 99);
    near([path.at(-1)!, s.annual, s.vol, s.sharpe, s.sortino, s.maxDD, s.var95.var, s.var95.cvar, q.var, q.cvar], [h.end, h.annual, h.vol, h.sharpe, h.sortino, h.maxDD, h.var95, h.cvar95, h.var99, h.cvar99], 9);
    near([v.beta, v.correlation, v.trackingError, v.information], [h.beta, h.correlation, h.trackingError, h.information], 9);
    near([w.annual, w.vol, w.sharpe, w.sortino, w.maxDD], [ref.world.annual, ref.world.vol, ref.world.sharpe, ref.world.sortino, ref.world.maxDD], 9);
    near(betas(p)!, ref.betas, 9);
    expect(episodes(path).slice(0, 5).map((e) => [p.dates[e.from], p.dates[e.low], e.to === null ? null : p.dates[e.to], +e.depth.toFixed(9)])).toEqual(h.episodes.map((e) => [e.from, e.low, e.to, +e.depth.toFixed(9)]));
  });
  it('Black-Litterman: prior, posterior, covarianza e pesi', () => {
    const b = ref.blackLitterman, s = blSetup(base, BL_DEFAULT);
    near(s.prior, b.prior, 9); near(s.mu, b.published, 9); expect(s.lambda).toBeCloseTo(b.aversion, 8);
    expect(Math.sqrt(dot(ORIGINAL_VEC, matVec(predictiveCov(base.cov, PUBLISHED_VIEWS), ORIGINAL_VEC)))).toBeCloseTo(b.uncertainVol, 9);
    const views = { ...PUBLISHED_VIEWS, gold: { q: 20, confidence: 80, on: true }, pqs: { q: 4, confidence: 0, on: true } };
    near(posterior(base.cov, s.prior, views, 0.1), b.changed, 9);
    for (const uncertain of [false, true]) {
      const x = blSetup(base, { ...BL_DEFAULT, views, tau: 0.1, uncertain }), o = optimise(blProblem(x.cov, x.mu, true), { type: 'riskAversion', value: x.lambda }, 1);
      if (uncertain) near(x.cov[0], b.uncertainFirstRow, 9);
      if (!o.ok) throw new Error(o.reason);
      near(o.best.w, uncertain ? b.uncertainWeights : b.changedWeights, 4);
    }
  });
  it('crisi reali', () => CRISES.forEach((c) => { const x = replay(MARKET!, c, ORIGINAL_VEC, 0.001, 26)!, y = ref.crises[c.id]; const o = ownFall(MARKET!, c, ORIGINAL_VEC)!; expect([x.start, x.end, o.start, o.end]).toEqual([y.start, y.end, y.ownStart, y.ownEnd]); expect(o.loss).toBeCloseTo(y.ownLoss, 9); near([x.bench, x.loss, x.hold, x.rebalanced, x.traded], [y.bench, y.loss, y.hold, y.rebalanced, y.traded], 9); }));
  it('correlazioni nei periodi calmi e turbolenti', () => {
    const g = regimes(p)!;
    for (const k of ['calm', 'turbulent'] as const) { expect(g[k].weeks).toBe(ref.regimes[k].weeks); near([meanCorrelation(g[k].corr), meanCorrelation(g[k].unchanged)], [ref.regimes[k].mean, ref.regimes[k].unchanged], 9); }
  });
  it('forma dei rendimenti', () => { const s = shape(p.rets[0].map((_, k) => dot(ORIGINAL_VEC, p.rets.map((x) => x[k])))); near([s.skew, s.excess, s.worst], [ref.shape.skew, ref.shape.excess, ref.shape.worst], 9); });
  it('put e anno protetto', () => {
    ref.put.forEach((x) => expect(putPrice(x.strike, x.vol, PUBLISHED.riskFree / 100)).toBeCloseTo(x.price, 7));
    ref.hedged.forEach((x) => { const y = yearThrough(a.ret, a.risk.vol, (z) => protectedReturn(z, x.cover, x.strike, x.vol, PUBLISHED.riskFree / 100)); expect(Math.abs(y.mean - x.mean)).toBeLessThan(2e-4); expect(Math.abs(y.cvar95 - x.cvar95)).toBeLessThan(1e-3); expect(Math.abs(y.cvar99 - x.cvar99)).toBeLessThan(2e-3); });
  });
  it('la media simulata coincide con la formula chiusa', () => {
    for (const [years, method, sims] of [['1', 't', 4000], ['1', 'normal', 4000], ['3', 't', 1500]] as const) {
      const s = simulateMany({ capital: 1, w: ORIGINAL_VEC, mu: base.mu, cov: base.cov, rets: null, method, df: 5, block: 8, recentre: true, years: Number(years), sims, monthly: 0, rebalance: 'quarterly', cost: 0, fee: 0, seed: 11 });
      const sd = Math.sqrt(s.sorted.reduce((q, x) => q + (x - s.mean) ** 2, 0) / sims);
      expect(Math.abs(s.mean - ref.simulatedMean[years])).toBeLessThan((3.5 * sd) / Math.sqrt(sims));
    }
  });
});
