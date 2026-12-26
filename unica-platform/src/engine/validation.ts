import { ANNUAL_RETURNS, CAPITAL, HOLDINGS, ORIGINAL_WEIGHTS, PILLARS, PUBLISHED, PUBLISHED_HYPOTHETICALS } from '../data/portfolio';
import { eur, num } from '../utils/format';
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
  const f = (x: number, d = 2) => num(x, d);

  add('Dati della fonte', 'I pesi originali sommano a 100%', near(totalWeight(ORIGINAL_WEIGHTS), 100, 1e-9), `${f(totalWeight(ORIGINAL_WEIGHTS))}%`);
  add('Dati della fonte', 'Ogni pilastro è pari alla somma dei suoi strumenti', PILLARS.every((p) => near(pillarWeight(ORIGINAL_WEIGHTS, p.id), p.weight, 1e-9)), '5 su 5 confrontati');
  const usd = sum(HOLDINGS.filter((h) => h.usd).map((h) => h.weight));
  add('Dati della fonte', 'L’esposizione al dollaro coincide con il report', near(usd, PUBLISHED.usdExposure, 1e-9), `${f(usd, 1)}% contro ${f(PUBLISHED.usdExposure, 1)}%`);
  const sh = (PUBLISHED.expectedReturn - PUBLISHED.riskFree) / PUBLISHED.expectedVol;
  add('Dati della fonte', 'L’indice di Sharpe pubblicato deriva da rendimento e volatilità', near(sh, PUBLISHED.sharpeExpected, 0.005), `${f(sh, 3)} contro ${f(PUBLISHED.sharpeExpected)}`);
  add('Dati della fonte', 'Ci sono sette rendimenti annuali, dal 2020 al 2026', ANNUAL_RETURNS.length === 7, `${ANNUAL_RETURNS.length} anni`);

  const base = buildModel({ volOverrides: {}, muOverrides: {} }).model;
  const o = base && analyse(ORIGINAL_WEIGHTS, base);
  add('Calibrazione', 'Il motore riproduce la volatilità pubblicata', !!o && near(o.risk.vol * 100, PUBLISHED.expectedVol, 1e-6), o ? `${f(o.risk.vol * 100, 4)}%` : 'nessun modello');
  add('Calibrazione', 'Il motore riproduce il rendimento pubblicato', !!o && near(o.ret * 100, PUBLISHED.expectedReturn, 1e-6), o ? `${f(o.ret * 100, 4)}%` : 'nessun modello');
  const worst = o ? Math.max(...PILLARS.map((p) => Math.abs(HOLDINGS.reduce((t, h, i) => t + (h.pillar === p.id ? o.risk.share[i] * 100 : 0), 0) - p.riskShare))) : NaN;
  add('Calibrazione', 'Le quote di rischio dei pilastri coincidono con il report', worst < 0.1, `scarto massimo ${f(worst)} punti`);
  const fx = runStress(ORIGINAL_WEIGHTS, SCENARIOS.find((x) => x.id === 'usd')!.shock).total * 100;
  const ref = PUBLISHED_HYPOTHETICALS.find((x) => x.id === 'usd')!.impact;
  add('Calibrazione', 'Lo scenario sul dollaro coincide con il report', near(fx, ref, 0.06), `${f(fx)}% contro ${f(ref, 1)}%`);

  const bad = HOLDINGS.filter((h) => !(s.weights[h.id] >= 0 && s.weights[h.id] <= 100));
  add('Portafoglio attuale', 'Ogni peso è tra 0% e 100%', !bad.length, bad.length ? bad.map((h) => h.name).join(', ') : '24 su 24');
  add('Portafoglio attuale', 'I pesi sommano a 100%', isReconciled(s.weights), `${f(totalWeight(s.weights))}%`);
  const money = sum(HOLDINGS.map((h) => (s.capital * s.weights[h.id]) / 100));
  add('Portafoglio attuale', 'Il denaro allocato è pari al capitale', s.capital > 0 && near(money, s.capital, s.capital * 1e-4), `${eur(money)} su ${eur(s.capital)}${s.capital === CAPITAL ? '' : ' (modificato)'}`);

  add('Modello di rischio', 'È caricato un modello di rischio utilizzabile', !!model, model?.label ?? 'nessuno');
  if (model) {
    add('Modello di rischio', 'Le correlazioni sono simmetriche e tra −1 e 1', model.corr.every((r, i) => near(r[i], 1, 1e-9) && r.every((v, j) => Math.abs(v) <= 1 + 1e-9 && near(v, model.corr[j][i], 1e-9))), '24 × 24');
    add('Modello di rischio', 'La matrice di covarianza è definita positiva', !!cholesky(model.cov), 'Fattorizzazione di Cholesky');
    const a = analyse(s.weights, model);
    if (a) {
      add('Modello di rischio', 'I contributi al rendimento sommano al rendimento del portafoglio', near(dot(a.w, model.mu), a.ret, 1e-12), `${f(a.ret * 100, 4)}%`);
      add('Modello di rischio', 'I contributi al rischio sommano alla volatilità totale', near(sum(a.risk.component), a.risk.vol, 1e-10), `${f(sum(a.risk.component) * 100, 4)}% e ${f(a.risk.vol * 100, 4)}%`);
      add('Modello di rischio', 'Il CVaR è almeno pari al VaR', a.cvar95 >= a.var95, `${f(a.cvar95 * 100, 1)}% e ${f(a.var95 * 100, 1)}%`);
    }
  }

  const shocksOk = BUCKETS.every((b) => s.shock.buckets[b.id] >= -100) && s.shock.eurusd > -100;
  add('Scenari', 'Nessuno shock porta un prezzo sotto zero', shocksOk, shocksOk ? `${BUCKETS.length} gruppi ed EUR/USD` : 'uno shock è sotto −100%');
  if (shocksOk && isReconciled(s.weights)) {
    const r = runStress(s.weights, s.shock);
    add('Scenari', 'I contributi sommano al risultato dello scenario', near(sum(r.rows.map((x) => x.contribution)), r.total, 1e-12), `${f(r.total * 100)}%`);
    add('Scenari', 'I pesi dopo lo shock sommano a 100%', r.total <= -1 || near(sum(r.rows.map((x) => x.after)), 100, 1e-6), `${f(sum(r.rows.map((x) => x.after)))}%`);
  }
  return out;
}
