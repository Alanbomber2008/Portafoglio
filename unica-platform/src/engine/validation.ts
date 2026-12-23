import { ANNUAL_RETURNS, CAPITAL, HOLDINGS, ORIGINAL_WEIGHTS, PILLARS, PUBLISHED, PUBLISHED_HYPOTHETICALS } from '../data/portfolio';
import { cholesky, dot, sum } from './linalg';
import { buildModel, type RiskModel } from './model';
import { analyse, isReconciled, pillarWeight, totalWeight, type Weights } from './portfolio';
import { BUCKETS, runStress, SCENARIOS, type Shock } from './stress';

export interface Test { group: string; label: string; ok: boolean; detail: string }

/** Every reconciliation the platform relies on, run live against the current state. */
export function validate(s: { weights: Weights; capital: number; shock: Shock }, model: RiskModel | null): Test[] {
  const out: Test[] = [];
  const add = (group: string, label: string, ok: boolean, detail: string) => out.push({ group, label, ok, detail });
  const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
  const f = (x: number, d = 2) => x.toFixed(d).replace('-', '−');

  add('Source data', 'Original weights add up to 100%', near(totalWeight(ORIGINAL_WEIGHTS), 100, 1e-9), `${f(totalWeight(ORIGINAL_WEIGHTS))}%`);
  add('Source data', 'Every pillar equals the sum of its holdings', PILLARS.every((p) => near(pillarWeight(ORIGINAL_WEIGHTS, p.id), p.weight, 1e-9)), '5 of 5 compared');
  const usd = sum(HOLDINGS.filter((h) => h.usd).map((h) => h.weight));
  add('Source data', 'Dollar exposure matches the report', near(usd, PUBLISHED.usdExposure, 1e-9), `${f(usd, 1)}% against ${PUBLISHED.usdExposure}%`);
  const sh = (PUBLISHED.expectedReturn - PUBLISHED.riskFree) / PUBLISHED.expectedVol;
  add('Source data', 'Published Sharpe ratio follows from return and volatility', near(sh, PUBLISHED.sharpeExpected, 0.005), `${f(sh, 3)} against ${PUBLISHED.sharpeExpected}`);
  add('Source data', 'Seven yearly returns are present, 2020 to 2026', ANNUAL_RETURNS.length === 7, `${ANNUAL_RETURNS.length} years`);

  const base = buildModel({ volOverrides: {}, muOverrides: {} }).model;
  const o = base && analyse(ORIGINAL_WEIGHTS, base);
  add('Calibration', 'The engine reproduces the published volatility', !!o && near(o.risk.vol * 100, PUBLISHED.expectedVol, 1e-6), o ? `${f(o.risk.vol * 100, 4)}%` : 'no model');
  add('Calibration', 'The engine reproduces the published return', !!o && near(o.ret * 100, PUBLISHED.expectedReturn, 1e-6), o ? `${f(o.ret * 100, 4)}%` : 'no model');
  const worst = o ? Math.max(...PILLARS.map((p) => Math.abs(HOLDINGS.reduce((t, h, i) => t + (h.pillar === p.id ? o.risk.share[i] * 100 : 0), 0) - p.riskShare))) : NaN;
  add('Calibration', 'Pillar risk shares match the report', worst < 0.1, `largest gap ${f(worst)} points`);
  const fx = runStress(ORIGINAL_WEIGHTS, SCENARIOS.find((x) => x.id === 'usd')!.shock).total * 100;
  const ref = PUBLISHED_HYPOTHETICALS.find((x) => x.id === 'usd')!.impact;
  add('Calibration', 'The dollar scenario matches the report', near(fx, ref, 0.06), `${f(fx)}% against ${f(ref, 1)}%`);

  const bad = HOLDINGS.filter((h) => !(s.weights[h.id] >= 0 && s.weights[h.id] <= 100));
  add('Current portfolio', 'Every weight is between 0% and 100%', !bad.length, bad.length ? bad.map((h) => h.name).join(', ') : '24 of 24');
  add('Current portfolio', 'Weights add up to 100%', isReconciled(s.weights), `${f(totalWeight(s.weights))}%`);
  const money = sum(HOLDINGS.map((h) => (s.capital * s.weights[h.id]) / 100));
  add('Current portfolio', 'Allocated money equals the capital', s.capital > 0 && near(money, s.capital, s.capital * 1e-4), `€${Math.round(money).toLocaleString('en-GB')} of €${Math.round(s.capital).toLocaleString('en-GB')}${s.capital === CAPITAL ? '' : ' (modified)'}`);

  add('Risk model', 'A usable risk model is loaded', !!model, model?.label ?? 'none');
  if (model) {
    add('Risk model', 'Correlations are symmetric and between −1 and 1', model.corr.every((r, i) => near(r[i], 1, 1e-9) && r.every((v, j) => Math.abs(v) <= 1 + 1e-9 && near(v, model.corr[j][i], 1e-9))), '24 × 24');
    add('Risk model', 'The covariance matrix is positive definite', !!cholesky(model.cov), 'Cholesky factorisation');
    const a = analyse(s.weights, model);
    if (a) {
      add('Risk model', 'Return contributions add up to the portfolio return', near(dot(a.w, model.mu), a.ret, 1e-12), `${f(a.ret * 100, 4)}%`);
      add('Risk model', 'Risk contributions add up to total volatility', near(sum(a.risk.component), a.risk.vol, 1e-10), `${f(sum(a.risk.component) * 100, 4)}% and ${f(a.risk.vol * 100, 4)}%`);
      add('Risk model', 'CVaR is at least as large as VaR', a.cvar95 >= a.var95, `${f(a.cvar95 * 100, 1)}% and ${f(a.var95 * 100, 1)}%`);
    }
  }

  const shocksOk = BUCKETS.every((b) => s.shock.buckets[b.id] >= -100) && s.shock.eurusd > -100;
  add('Scenarios', 'No shock takes a price below zero', shocksOk, shocksOk ? `${BUCKETS.length} groups and EUR/USD` : 'a shock is below −100%');
  if (shocksOk && isReconciled(s.weights)) {
    const r = runStress(s.weights, s.shock);
    add('Scenarios', 'Contributions add up to the scenario result', near(sum(r.rows.map((x) => x.contribution)), r.total, 1e-12), `${f(r.total * 100)}%`);
    add('Scenarios', 'Weights after the shock add up to 100%', r.total <= -1 || near(sum(r.rows.map((x) => x.after)), 100, 1e-6), `${f(sum(r.rows.map((x) => x.after)))}%`);
  }
  return out;
}
