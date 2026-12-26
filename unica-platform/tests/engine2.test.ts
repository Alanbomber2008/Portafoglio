import { describe, expect, it } from 'vitest';
import { episodes, readPrices, summary, toReturns, versus } from '../src/analytics/series';
import { MARKET, type Market } from '../src/data/market';
import { HOLDINGS, ORIGINAL_WEIGHTS, PUBLISHED } from '../src/data/portfolio';
import { posterior, predictiveCov, PUBLISHED_VIEWS, VIEW_ROWS } from '../src/engine/bl';
import { atConfidence, BL_DEFAULT, blProblem, blSetup, SWEEP, sweepProblems } from '../src/engine/blRun';
import { friday, toMarket } from '../src/engine/dataset';
import { dot, matVec, type Mat } from '../src/engine/linalg';
import { backtest, estimate, modelOf, panelOf, replay } from '../src/engine/market';
import { buildModel, IDS, ORIGINAL_VEC } from '../src/engine/model';
import { checkLimits } from '../src/engine/portfolio';
import { pairs, regimes, similarityOrder } from '../src/engine/regimes';
import { decompose, stressCorrelation } from '../src/engine/risk';
import { bucketBetas, factorShock, FLAT_BETAS, instrumentMoves, NO_FACTORS, SCENARIOS } from '../src/engine/stress';
import { protectedReturn, putPrice, withoutExtremes } from '../src/engine/swan';
import { outcome, yearLoss, yearThrough } from '../src/engine/year';
import { optimise } from '../src/optimization/optimizer';
import { sampler } from '../src/simulations/montecarlo';
import { reaching, samplingError } from '../src/simulations/multivariate';

const model = buildModel({ volOverrides: {}, muOverrides: {} }).model!;
const g = sampler(5, 'normal');
/** Invented prices for tests only: 90 daily weeks for the 24 instruments and the benchmark. */
const rows = (weeks: number, step = 7) => { const px = [...IDS, 'benchmark'].map(() => 100); return Array.from({ length: weeks }, (_, k) => { const f = g() * 0.02; px.forEach((_, i) => { px[i] *= 1 + f + g() * 0.01; }); return [new Date(Date.UTC(2022, 0, 5 + step * k)).toISOString().slice(0, 10), ...px.map((x) => x.toFixed(4))]; }); };
const csv = (r: string[][], head = ['date', ...IDS, 'benchmark']) => [head, ...r].map((x) => x.join(',')).join('\n');
const ok = (x: ReturnType<typeof toMarket>) => { if ('error' in x) throw new Error(x.error); return x; };

describe('storia', () => {
  it('cadute: inizio, minimo e recupero; l’ultima può essere aperta', () => {
    expect(episodes([1, 1.1, 0.99, 0.88, 1, 1.1, 1.2, 1.14, 1.3, 1.17])).toEqual([{ from: 1, low: 3, to: 5, depth: expect.closeTo(-0.2, 12) }, { from: 8, low: 9, to: null, depth: expect.closeTo(-0.1, 12) }, { from: 6, low: 7, to: 8, depth: expect.closeTo(-0.05, 12) }]);
    expect(episodes([1, 2, 3])).toEqual([]); expect(episodes([1])).toEqual([]);
    const p = [1]; for (let k = 0; k < 400; k++) p.push(p[k] * (1 + g() * 0.03));
    let peak = 0, worst = 0; for (const x of p) { peak = Math.max(peak, x); worst = Math.min(worst, x / peak - 1); }
    expect(episodes(p)[0].depth).toBeCloseTo(worst, 12);
  });
  it('Sharpe e information ratio usano la stessa media: contro un benchmark privo di rischio coincidono', () => {
    const r = Array.from({ length: 300 }, () => 0.002 + g() * 0.02), rf = 0.015;
    expect(summary(r, 52, rf).sharpe).toBeCloseTo(versus(r, r.map(() => rf / 52), 52).information, 10);
  });
  it('la commissione annua si paga anche nella simulazione storica', () => {
    const flat = IDS.map(() => Array.from({ length: 104 }, () => 0));
    expect(backtest(flat, ORIGINAL_VEC, 'quarterly', 0, 0.01)[104]).toBeCloseTo(0.99 ** 2, 12);
    expect(backtest(flat, ORIGINAL_VEC, 'quarterly', 0.01, 0)[104]).toBeCloseTo(1, 12);
  });
  it('togliere le settimane migliori riduce il guadagno, togliere le peggiori lo aumenta', () => {
    const x = withoutExtremes([0.1, -0.2, 0.05], 2);
    [1.1 * 0.8 * 1.05, 0.8 * 1.05, 0.8].forEach((v, i) => expect(x.best[i]).toBeCloseTo(v, 12)); [1.1 * 0.8 * 1.05, 1.1 * 1.05, 1.1].forEach((v, i) => expect(x.worst[i]).toBeCloseTo(v, 12));
  });
});

describe('limiti del mandato', () => it('margine positivo dentro, negativo fuori', () => {
  const by = (w: Record<string, number>, vol: number) => Object.fromEntries(checkLimits(w, vol).map((c) => [c.id, c]));
  const a = by(ORIGINAL_WEIGHTS, 0.141);
  expect(a.vol.room).toBeCloseTo(1.9, 9); expect(a.stock.room).toBeCloseTo(0, 9); expect(a.Bond.room).toBeCloseTo(0, 9); expect(a.Equity).toMatchObject({ value: 73, lo: 65, hi: 75, ok: true });
  const b = by({ ...ORIGINAL_WEIGHTS, enel: 9, gold: 5 }, 0.17);
  expect(b.vol).toMatchObject({ ok: false, room: expect.closeTo(-1, 9) }); expect(b.stock).toMatchObject({ ok: false, room: expect.closeTo(-3, 9) }); expect(b.Equity.ok).toBe(false);
}));

describe('correlazioni', () => {
  it('lo shock ha forma chiusa: σ² = (1 − k)σ² + k(Σwσ)²', () => {
    const s0 = decompose(ORIGINAL_VEC, model.cov).vol, all = dot(ORIGINAL_VEC, model.vols);
    for (const k of [0, 0.09, 0.5, 1]) expect(decompose(ORIGINAL_VEC, stressCorrelation(model.corr, k).map((r, i) => r.map((c, j) => c * model.vols[i] * model.vols[j]))).vol ** 2).toBeCloseTo((1 - k) * s0 ** 2 + k * all ** 2, 12);
  });
  it('l’ordine per somiglianza è una permutazione e avvicina i gruppi', () => {
    const block: Mat = Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, (_, j) => (i === j ? 1 : i % 2 === j % 2 ? 0.8 : 0.1))), o = similarityOrder(block);
    expect([...o].sort()).toEqual([0, 1, 2, 3, 4, 5]); expect(new Set(o.slice(0, 3).map((x) => x % 2)).size).toBe(1);
    expect(pairs(block)[0].v).toBe(0.8); expect(pairs(block)).toHaveLength(15);
  });
  it('se nulla cambia davvero, i periodi turbolenti mostrano la correlazione attesa e non di più', () => {
    // One market factor whose size alternates between calm and turbulent stretches; the links never change.
    const T = 6000, size = Array.from({ length: T }, (_, t) => (Math.floor(t / 100) % 4 === 3 ? 2 : 1)), b = size.map((s) => s * g() * 0.02), rets = IDS.map((_, i) => b.map((x) => x * (0.5 + i / 24) + g() * 0.02));
    const r = regimes({ dates: [], rets, bench: b })!, m = (c: Mat) => pairs(c).reduce((s, x) => s + x.v, 0) / 276;
    expect(m(r.turbulent.corr)).toBeGreaterThan(m(r.calm.corr) + 0.1);
    expect(m(r.turbulent.corr)).toBeCloseTo(m(r.turbulent.unchanged), 1); expect(Math.abs(m(r.turbulent.corr) - m(r.turbulent.unchanged))).toBeLessThan(0.03);
    expect(regimes({ dates: [], rets: rets.map((x) => x.slice(0, 80)), bench: b.slice(0, 80) })).toBeNull();
  });
});

describe('Black-Litterman', () => {
  it('Σ + M: senza view resta (1 + τ)Σ, con una view certa la sua incertezza sparisce', () => {
    predictiveCov(model.cov, {}, 0.1)[3].forEach((v, j) => expect(v).toBeCloseTo(1.1 * model.cov[3][j], 12));
    const sure = predictiveCov(model.cov, { gold: { q: 10, confidence: 100, on: true } }), p = VIEW_ROWS.gold, v = (c: Mat) => dot(p, matVec(c, p));
    expect(v(sure) / v(model.cov)).toBeCloseTo(1, 3);
  });
  it('l’ottimo rispetta le condizioni di Karush-Kuhn-Tucker', () => {
    const s = blSetup(model, { ...BL_DEFAULT, mandate: false, views: { ...PUBLISHED_VIEWS, gold: { q: 14, confidence: 60, on: true } } }), r = optimise(blProblem(s.cov, s.mu, false), { type: 'riskAversion', value: s.lambda }, 1);
    if (!r.ok) throw new Error(r.reason);
    const w = r.best.w, grad = matVec(s.cov, w).map((x, i) => s.mu[i] - s.lambda * x), held = grad.filter((_, i) => w[i] > 1e-4), nu = held.reduce((a, b) => a + b, 0) / held.length;
    held.forEach((x) => expect(x).toBeCloseTo(nu, 4)); grad.forEach((x, i) => { if (w[i] <= 1e-4) expect(x).toBeLessThan(nu + 1e-4); });
    expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 8);
  });
  it('un solo problema dà lo stesso risultato dell’intera frontiera', () => {
    const s = blSetup(model, { ...BL_DEFAULT, tau: 0.1 }), p = blProblem(s.cov, s.mu, true), one = optimise(p, { type: 'riskAversion', value: s.lambda }, 1), all = optimise(p, { type: 'riskAversion', value: s.lambda }, 3);
    if (!one.ok || !all.ok) throw new Error('non risolto');
    one.best.w.forEach((x, i) => expect(x).toBeCloseTo(all.best.w[i], 9));
  });
  it('sensibilità: fiducia piena uguale al caso di partenza, fiducia nulla uguale al prior', () => {
    const list = sweepProblems(model, BL_DEFAULT, 'all'); expect(list).toHaveLength(SWEEP.length);
    const s = blSetup(model, BL_DEFAULT);
    list[10].problem.mu.forEach((x, i) => expect(x).toBeCloseTo(s.mu[i], 12)); list[0].problem.mu.forEach((x, i) => expect(x).toBeCloseTo(s.prior[i], 12));
    expect(atConfidence(PUBLISHED_VIEWS, 'gold', 70).gold.confidence).toBe(70); expect(atConfidence(PUBLISHED_VIEWS, 'gold', 70).ai).toEqual(PUBLISHED_VIEWS.ai);
    expect(posterior(model.cov, s.prior, atConfidence(PUBLISHED_VIEWS, 'all', 0))).toEqual(s.prior);
  });
});

describe('Monte Carlo', () => it('obiettivo ed errore campionario', () => {
  const r = { sorted: Float64Array.from([1, 2, 2, 3, 4]) };
  expect([0, 1, 2, 2.5, 4, 5].map((x) => +reaching(r, x).toFixed(9))).toEqual([1, 1, 0.8, 0.4, 0.2, 0]);
  // Wilson at p = 20%, n = 5,000: ±1.108 points.
  expect(samplingError(0.2, 5000)).toBeCloseTo(0.01108, 4); expect(samplingError(0, 5000)).toBeGreaterThan(0); expect(samplingError(0.2, 20000)).toBeCloseTo(samplingError(0.2, 5000) / 2, 4);
}));

describe('shock su misura', () => {
  const beta = bucketBetas(HOLDINGS.map((_, i) => i / 10));
  it('un solo fattore ritrova lo scenario corrispondente', () => {
    for (const [f, id] of [[{ rates: 150 }, 'rates'], [{ inflation: 1 }, 'inflation'], [{ credit: 1 }, 'credit'], [{ liquidity: 1 }, 'liquidity'], [{ tech: 1 }, 'tech'], [{ geo: 1 }, 'geopolitical']] as const) {
      const s = factorShock({ ...NO_FACTORS, ...f }, beta), want = SCENARIOS.find((x) => x.id === id)!.shock;
      for (const [k, v] of Object.entries(want.buckets)) expect(s.buckets[k as 'gold']).toBeCloseTo(v, 3);
    }
    expect(factorShock({ ...NO_FACTORS, eurusd: 10 }, beta)).toEqual({ ...SCENARIOS.find((x) => x.id === 'usd')!.shock });
  });
  it('le azioni si muovono secondo il beta e nessuna perdita supera il totale', () => {
    const s = factorShock({ ...NO_FACTORS, equity: -20 }, beta);
    expect(s.buckets.gold).toBeCloseTo(-20 * beta.gold, 3); expect(s.buckets.megacap).toBeCloseTo(-20 * ((6 * 1.4 + 4.5 * 1.5) / 10.5), 3);
    const worst = factorShock({ equity: -60, rates: 400, inflation: 2, credit: 2, liquidity: 2, tech: 2, geo: 2, eurusd: 30 }, beta);
    Object.values(worst.buckets).forEach((v) => expect(v).toBeGreaterThanOrEqual(-100)); Object.values(instrumentMoves(worst)).forEach((v) => expect(v).toBeGreaterThanOrEqual(-1));
    expect(FLAT_BETAS.gold).toBe(0); expect(FLAT_BETAS.cyber).toBe(1);
  });
});

describe('protezione', () => {
  const rf = PUBLISHED.riskFree / 100;
  it('parità put-call', () => { for (const [k, v] of [[0.8, 0.22], [1, 0.3], [1.1, 0.15]]) { let call = 0; const n = 40000; for (let i = 0; i < n; i++) { const z = -8 + (16 * (i + 0.5)) / n, s = Math.exp(rf - v * v / 2 + v * z); call += Math.max(0, s - k) * Math.exp(-z * z / 2) * (16 / n); } expect(putPrice(k, v, rf) - (call / Math.sqrt(2 * Math.PI)) * Math.exp(-rf)).toBeCloseTo(k * Math.exp(-rf) - 1, 6); } });
  it('senza copertura l’anno è quello di partenza; con la copertura la coda si trasforma tutta', () => {
    const y = yearThrough(0.083, 0.141, (r) => r); expect(y.mean).toBeCloseTo(0.083, 4); expect(y.cvar95).toBeCloseTo(-yearLoss(0.083, 0.141, 95, 't5').cvar, 4);
    const m = 1.083 ** (1 / 52), sd = 1.083 * Math.sqrt((1 + 0.141 ** 2 / 52 / m ** 2) ** 52 - 1), long = yearThrough(0.083, 0.141, (r) => r, 'crisis'); expect(long.cvar95).toBeCloseTo(0.083 - sd * 2.890129 * Math.sqrt(0.6), 2);
    const f = (r: number) => protectedReturn(r, 1, 0.8, 0.22, rf), h = yearThrough(0.083, 0.141, f);
    // Average of the transformed years, not the transform of the average year.
    expect(h.cvar95).toBeGreaterThan(f(y.cvar95) + 0.01); expect(h.mean).toBeGreaterThan(f(y.mean));
  });
});

describe('come può finire un anno', () => {
  it('più grave è la perdita, più contano le code: campana, settimane con code grasse, crisi che dura', () => {
    const p = (['normal', 't5', 'crisis'] as const).map((k) => outcome(0.083, 0.141, k).below(-0.3)); expect(p[1]).toBeGreaterThan(p[0]); expect(p[2]).toBeGreaterThan(3 * p[1]);
  });
  it('con settimane normali torna la lognormale, su ogni orizzonte', () => { for (const y of [1 / 12, 1, 3]) for (const c of [95, 99] as const) expect(yearLoss(0, 0.1, c, 'normal', y).var).toBeCloseTo(1 - Math.exp(-0.005 * y - (c === 95 ? 1.644854 : 2.326348) * 0.1 * Math.sqrt(y)), 3); });
  it('le tre forme hanno la stessa media e la stessa deviazione standard: cambia solo la forma', () => {
    for (const y of [1 / 12, 1]) for (const k of ['normal', 't5', 'crisis'] as const) { const q = outcome(0.083, 0.141, k, y).quantiles, mean = q.reduce((s, x) => s + x, 0) / q.length, sd = Math.sqrt(q.reduce((s, x) => s + (x - mean) ** 2, 0) / q.length), w = 1.083 ** (1 / 52);
      expect(mean).toBeCloseTo(1.083 ** y - 1, 3); expect(sd).toBeCloseTo(1.083 ** y * Math.sqrt((1 + 0.141 ** 2 / 52 / w ** 2) ** (52 * y) - 1), 2); }
  });
  it('coincide con la simulazione settimana per settimana', () => {
    const z = sampler(7, 't5'), n = 40000, m = 1.083 ** (1 / 52) - 1, ends = Float64Array.from({ length: n }, () => { let v = 1; for (let k = 0; k < 52; k++) v *= 1 + m + (0.141 / Math.sqrt(52)) * z(); return v - 1; }).sort();
    expect(yearLoss(0.083, 0.141, 95, 't5').var).toBeCloseTo(-ends[n / 20], 2); expect(yearLoss(0.083, 0.141, 95, 't5').cvar).toBeCloseTo(-ends.subarray(0, n / 20).reduce((s, x) => s + x, 0) / (n / 20), 2);
  });
  it('non si può perdere più di tutto', () => { for (const k of ['normal', 't5', 'crisis'] as const) expect(Math.min(...yearThrough(0, 1.5, (r) => r, k) ? outcome(0, 1.5, k).quantiles : [])).toBeGreaterThanOrEqual(-1); });
});

describe('prezzi importati', () => {
  it('le settimane finiscono di venerdì, come nell’ingestione', () => expect(['2026-12-18', '2026-12-19', '2026-12-24'].map(friday)).toEqual(['2026-12-18', '2026-12-25', '2026-12-25']));
  it('prezzi giornalieri: tiene l’ultimo della settimana e ne stima il rischio', () => {
    const daily = rows(600, 1), { market, notes } = ok(toMarket(csv(daily), 'mio.csv', '2026-01-01')), p = panelOf(market)!;
    expect(market.dates.every((d) => new Date(d).getUTCDay() === 5)).toBe(true); expect(market.asOf).toBe(market.dates.at(-1)); expect(notes[0]).toMatch(/settimane complete/);
    const k = market.dates.indexOf('2022-01-14'); expect(market.series.gold[k]).toBeCloseTo(Number(daily.find((r) => r[0] === '2022-01-14')![1 + IDS.indexOf('gold')]), 6);
    expect(modelOf(p, 'mix')!.vols).toHaveLength(24); expect(modelOf(p, 'mix')).toBe(modelOf(p, 'mix'));
    expect(replay(market, { from: '2022-01-01', to: '2023-12-31' }, ORIGINAL_VEC)).not.toBeNull();
  });
  it('un buco resta un buco, dichiarato, e la settimana non entra nel calcolo', () => {
    const r = rows(90); r[40][3] = ''; r[41][5] = 'n.d.';
    const { market, notes } = ok(toMarket(csv(r), 'x.csv', '2026-01-01'));
    expect(market.series[IDS[2]].filter((x) => x === null)).toHaveLength(1); expect(panelOf(market)!.dates).toHaveLength(88); expect(notes.join(' ')).toMatch(/Celle ignorate.*1/); expect(notes.join(' ')).toMatch(/incomplete saltate: 2/);
    expect(market.log.filter((l) => /senza prezzo/.test(l.msg))).toHaveLength(2);
  });
  it('rifiuta, spiegando perché, ciò che darebbe numeri fuorvianti', () => {
    const e = (t: string) => { const x = toMarket(t, 'x', '2026-01-01'); return 'error' in x ? x.error : ''; };
    expect(e(csv(rows(90).map((r) => r.slice(0, 20)), ['date', ...IDS.slice(0, 19)]))).toMatch(/Mancano 5 colonne/); expect(e(csv(rows(30)))).toMatch(/almeno 60/); expect(e(csv(rows(80, 30)))).toMatch(/giornalieri o settimanali|almeno 60/);
    expect(e('date;gold\n2026-01-01;1')).toMatch(/Almeno due/); expect(e('date,gold,gold\n2026-01-01,1,2')).toMatch(/due volte/); expect(e('')).toMatch(/righe/);
    const two = rows(70); two[5][0] = two[4][0]; expect(e(csv(two))).toMatch(/due volte/);
    expect(readPrices('date,gold,silver\n2026-01-01,-3,0')).toMatchObject({ invalid: 2, rows: [{ v: [null, null] }] });
  });
  it('senza benchmark il rischio si calcola, crisi e beta no', () => {
    const { market, notes } = ok(toMarket(csv(rows(80).map((r) => r.slice(0, 25)), ['date', ...IDS]), 'x', '2026-01-01'));
    expect(panelOf(market)!.bench).toBeNull(); expect(notes.join(' ')).toMatch(/benchmark/); expect(replay(market, { from: '2022-01-01', to: '2023-12-31' }, ORIGINAL_VEC)).toBeNull(); expect(regimes(panelOf(market)!)).toBeNull();
  });
  it('un’obbligazione tranquilla resta tranquilla', () => {
    // The mistake corrected here: shrinking raw returns pulled every variance towards the average one.
    const r = IDS.map((_, i) => Array.from({ length: 200 }, () => g() * (i ? 0.04 : 0.002))), e = estimate(r, 'lw');
    expect(e.vols[0]).toBeCloseTo(0.002 * Math.sqrt(52), 2); expect(e.vols[0]).toBeLessThan(0.02);
  });
});

it('i prezzi incorporati passano gli stessi controlli di un file importato', () => {
  const m = MARKET as Market, ids = [...IDS, 'benchmark'], again = ok(toMarket(csv(m.dates.map((d, k) => [d, ...ids.map((id) => (m.series[id][k] === null ? '' : String(m.series[id][k])))]), ['date', ...ids]), 'x', '2026-12-23')).market;
  expect(again.dates).toEqual(m.dates); expect(again.series).toEqual(Object.fromEntries(ids.map((id) => [id, m.series[id]])));
  expect(toReturns(panelOf(again)!.rets[0])).toEqual(toReturns(panelOf(m)!.rets[0]));
});
