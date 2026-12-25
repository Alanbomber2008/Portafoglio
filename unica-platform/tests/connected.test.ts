/** The parts that tie the sections together: comparison, contributions, weight editing, saved configurations. */
import { describe, expect, it } from 'vitest';
import { MARKET } from '../src/data/market';
import { CAPITAL, HOLDINGS, LIMITS, ORIGINAL_WEIGHTS, PILLARS } from '../src/data/portfolio';
import { PUBLISHED_VIEWS } from '../src/engine/bl';
import { lossSteps, measure, type Ground, type Setup } from '../src/engine/compare';
import { covFrom, dot } from '../src/engine/linalg';
import { CRISES, marketModel, replay } from '../src/engine/market';
import { buildModel, IDS, ORIGINAL_VEC, toVec } from '../src/engine/model';
import { analyse, classWeight, groupWeight, pillarWeight, scaleGroup, type Group } from '../src/engine/portfolio';
import { decompose, shockAt, stressCorrelation, volAt } from '../src/engine/risk';
import { instrumentMoves, NO_FACTORS, runStress, SCENARIOS } from '../src/engine/stress';
import { hedge, rebalanceGroup, rebalanceHolding, rebalancePillar } from '../src/engine/swan';
import { alerts, checkControls, CONTROLS, openAll, ownPrices, restoreAll, saveAll, setControls, weeksOf, type KeptShock } from '../src/jury/shared';
import { day, month } from '../src/utils/format';
import { readPortfolio as seen, setState, setWeight, type SavedScenario } from '../src/utils/store';

const total = (w: Record<string, number>) => Object.values(w).reduce((s, x) => s + x, 0);

describe('confronto tra configurazioni', () => {
  const ground: Ground = { imported: marketModel('mix'), market: MARKET, shock: SCENARIOS[0].shock, cost: 0.001 }, original: Setup = { weights: ORIGINAL_WEIGHTS, capital: CAPITAL, volOverrides: {}, muOverrides: {} };
  const of = (s: Partial<Setup>) => { const m = measure({ ...original, ...s }, ground); if ('error' in m) throw new Error(m.error); return m; };
  it('riporta le stesse cifre delle singole sezioni', () => {
    const m = of({}), a = analyse(ORIGINAL_WEIGHTS, buildModel({ volOverrides: {}, muOverrides: {}, imported: ground.imported }).model!)!;
    expect(m.a.risk.vol).toBe(a.risk.vol); expect(m.turnover).toBe(0); expect(m.limits.every((c) => c.ok)).toBe(true);
    expect(m.shock).toBeCloseTo(runStress(ORIGINAL_WEIGHTS, SCENARIOS[0].shock).total, 12); expect(m.covid).toBe(MARKET ? replay(MARKET, CRISES[0], ORIGINAL_VEC, 0.001)!.loss : null);
    expect(m.pillars.reduce((s, p) => s + p.risk, 0)).toBeCloseTo(1, 12); expect(m.pillars.reduce((s, p) => s + p.capital, 0)).toBeCloseTo(1, 12);
  });
  it('un’altra configurazione cambia i propri numeri; il capitale non cambia nessuna percentuale', () => {
    const w = rebalanceHolding(ORIGINAL_WEIGHTS, 'gold', 18), m = of({ weights: w });
    expect(m.turnover).toBeCloseTo(0.1, 12); expect(m.a.risk.vol).not.toBeCloseTo(of({}).a.risk.vol, 4); expect(m.limits.find((c) => c.id === 'Commodity')!.ok).toBe(false);
    const rich = of({ capital: 5e6 }); expect([rich.a.ret, rich.a.risk.vol, rich.shock, rich.covid]).toEqual([of({}).a.ret, of({}).a.risk.vol, of({}).shock, of({}).covid]);
  });
  it('dice perché non può calcolare, invece di mostrare un numero', () => {
    expect(measure({ ...original, weights: { ...ORIGINAL_WEIGHTS, gold: 0 } }, ground)).toEqual({ error: expect.stringMatching(/100%/) });
    expect(measure({ ...original, volOverrides: { gold: -5 } }, ground)).toHaveProperty('error');
  });
});

describe('da dove viene la perdita', () => {
  it('strumenti, pilastri e totale tornano, dal peggiore in giù', () => {
    for (const s of SCENARIOS) {
      const mv = instrumentMoves(s.shock), steps = lossSteps(ORIGINAL_VEC, HOLDINGS.map((h) => mv[h.id]));
      expect(steps).toHaveLength(PILLARS.length); expect(steps.reduce((t, x) => t + x.value, 0)).toBeCloseTo(runStress(ORIGINAL_WEIGHTS, s.shock).total, 12);
      steps.forEach((x, i) => { expect(x.items!.reduce((t, y) => t + y.value, 0)).toBeCloseTo(x.value, 12); if (i) expect(x.value).toBeGreaterThanOrEqual(steps[i - 1].value); });
    }
  });
  it.runIf(MARKET)('nelle crisi reali torna anche senza lo strumento non ancora quotato', () => {
    for (const c of CRISES) { const r = replay(MARKET!, c, ORIGINAL_VEC, 0.001)!, steps = lossSteps(ORIGINAL_VEC.map((x) => x / (1 - r.absentWeight)), r.moves); expect(steps.reduce((t, x) => t + x.value, 0)).toBeCloseTo(r.loss, 12); r.absent.forEach((id) => expect(steps.flatMap((x) => x.items!).some((y) => y.id === id)).toBe(false)); }
  });
});

describe('modifica dei pesi', () => {
  it('un peso cambia, gli altri mantengono le proporzioni e il totale resta 100%', () => {
    const w = rebalanceHolding(ORIGINAL_WEIGHTS, 'enel', 20);
    expect(total(w)).toBeCloseTo(100, 10); expect(w.enel).toBe(20); expect(w.gold / w.allianz).toBeCloseTo(8 / 6, 12); expect(Object.keys(w).sort()).toEqual([...IDS].sort());
    const all = rebalanceHolding(w, 'enel', 100); expect(total(all)).toBeCloseTo(100, 10); expect(all.gold).toBe(0);
    // Back from everything in one instrument: the proportions of the report are the only ones left to use.
    const back = rebalanceHolding(all, 'enel', 6); expect(back.gold).toBeCloseTo(8, 10); expect(total(back)).toBeCloseTo(100, 10);
  });
  it('un pilastro o una classe cambia per intero: dentro e fuori le proporzioni restano', () => {
    const groups: [string, Group, (w: Record<string, number>) => number][] = [...PILLARS.map((p): [string, Group, (w: Record<string, number>) => number] => [p.id, (h) => h.pillar === p.id, (w) => pillarWeight(w, p.id)]), ...(['Equity', 'Bond', 'Commodity'] as const).map((c): [string, Group, (w: Record<string, number>) => number] => [c, (h) => h.assetClass === c, (w) => classWeight(w, c)])];
    for (const [name, g, now] of groups) for (const target of [0, 7.5, 40, 100]) {
      const w = rebalanceGroup(ORIGINAL_WEIGHTS, g, target); expect(now(w), name).toBeCloseTo(target, 10); expect(total(w), name).toBeCloseTo(100, 10); expect(Math.min(...Object.values(w)), name).toBeGreaterThanOrEqual(0);
      for (const side of [HOLDINGS.filter(g), HOLDINGS.filter((h) => !g(h))]) for (const h of side) expect(w[h.id] * side[0].weight, `${name} ${h.id}`).toBeCloseTo(w[side[0].id] * h.weight, 8);
      // Emptied or filled to the brim, it finds its way back to the weights of the report.
      const back = rebalanceGroup(w, g, now(ORIGINAL_WEIGHTS)); for (const h of HOLDINGS) expect(back[h.id], `${name} ${h.id}`).toBeCloseTo(h.weight, 8);
    }
    expect(rebalancePillar(ORIGINAL_WEIGHTS, 'ai', 25)).toEqual(rebalanceGroup(ORIGINAL_WEIGHTS, (h) => h.pillar === 'ai', 25));
  });
  it('senza compensazione cambia solo il gruppo', () => {
    const g: Group = (h) => h.assetClass === 'Bond', w = scaleGroup(ORIGINAL_WEIGHTS, g, 25); expect(groupWeight(w, g)).toBeCloseTo(25, 10); expect(total(w)).toBeCloseTo(110, 10);
    HOLDINGS.filter((h) => !g(h)).forEach((h) => expect(w[h.id]).toBe(h.weight));
  });
});

describe('shock di correlazione', () => {
  const m = buildModel({ volOverrides: {}, muOverrides: {}, imported: marketModel('mix') }).model!, v0 = decompose(ORIGINAL_VEC, m.cov).vol;
  it('la soglia trovata è quella a cui la matrice intera raggiunge il limite', () => {
    const k = shockAt(ORIGINAL_VEC, m.vols, v0, LIMITS.vol / 100)!; expect(k).toBeGreaterThan(0); expect(volAt(ORIGINAL_VEC, m.vols, v0, k)).toBeCloseTo(LIMITS.vol / 100, 12);
    expect(decompose(ORIGINAL_VEC, covFrom(stressCorrelation(m.corr, k), m.vols)).vol).toBeCloseTo(LIMITS.vol / 100, 12);
  });
  it('mai superata, o già superata', () => {
    expect(shockAt(ORIGINAL_VEC, m.vols, v0, dot(ORIGINAL_VEC, m.vols) + 0.01)).toBeNull(); expect(shockAt(ORIGINAL_VEC, m.vols, v0, v0 - 0.01)).toBe(0);
    const one = IDS.map((_, i) => (i ? 0 : 1)); expect(shockAt(one, m.vols, m.vols[0], m.vols[0] + 0.1)).toBeNull();
  });
});

describe('esperimento con la put', () => {
  it('sulla soglia di convenienza put e nessuna put rendono uguale; sotto paga, sopra costa', () => {
    for (const x of [{ cover: 100, strike: 80, iv: 22, rate: 2.5 }, { cover: 50, strike: 95, iv: 40, rate: 0 }, { cover: 300, strike: 60, iv: 60, rate: 6 }]) {
      const h = hedge(x, 0.083, 0.141); expect(h.f(h.even)).toBeCloseTo(h.even, 12); expect(h.f(h.even - 0.05)).toBeGreaterThan(h.even - 0.05); expect(h.f(h.even + 0.05)).toBeLessThan(h.even + 0.05); expect(h.cost).toBeGreaterThan(0);
    }
  });
  it('senza copertura non cambia nulla', () => { const h = hedge({ cover: 0, strike: 80, iv: 22, rate: 2.5 }, 0.083, 0.141); expect(h.cost).toBe(0); (['mean', 'var95', 'cvar95'] as const).forEach((k) => expect(h.with[k]).toBeCloseTo(h.without[k], 12)); expect(h.f(-0.4)).toBeCloseTo(-0.4, 12); });
});

describe('periodo scelto', () => {
  const d = Array.from({ length: 60 }, (_, k) => new Date(Date.UTC(2024, 0, 5 + 7 * k)).toISOString().slice(0, 10));
  it('le date scelte diventano settimane esistenti, mai meno di un trimestre', () => {
    expect(weeksOf(d, null)).toEqual([0, 59]); expect(weeksOf(d, [d[10], d[40]])).toEqual([10, 40]); expect(weeksOf(d, ['1999-01-01', '2099-01-01'])).toEqual([0, 59]);
    for (const p of [[d[58], d[59]], [d[0], d[1]], ['2099-01-01', '2099-02-01'], [d[30], d[31]], ['1990-01-01', '1990-02-01']] as [string, string][]) { const [a, b] = weeksOf(d, p); expect(b - a, p.join()).toBe(13); expect(a).toBeGreaterThanOrEqual(0); expect(b).toBeLessThanOrEqual(59); }
  });
});

describe('scelte salvate', () => {
  it('un valore rovinato torna a quello di partenza, gli altri restano', () => {
    const c = checkControls({ shock: 40, tau: 'x', mc: { years: 5, sims: 1e9 }, cover: 9999, regime: 'calm', views: { gold: {} }, pair: [3, 99], strike: 90 });
    expect(c).toEqual({ ...CONTROLS, shock: 40, regime: 'calm', strike: 90 }); for (const x of [null, 3, 'x', []]) expect(checkControls(x)).toEqual(CONTROLS);
  });
  it('l’ultimo shock di ogni tipo si ritrova solo se è intero e al suo posto', () => {
    const scenario: KeptShock = { shock: SCENARIOS[1].shock, name: SCENARIOS[1].name, factors: null }, mix: KeptShock = { shock: SCENARIOS[2].shock, name: 'Il mio', factors: { ...NO_FACTORS, equity: -20 } };
    expect(checkControls({ lastScenario: scenario, lastMix: mix })).toMatchObject({ lastScenario: scenario, lastMix: mix });
    // Swapped, half written, or with a holding group missing: none of them may reach the loss calculation.
    for (const bad of [{ lastScenario: mix, lastMix: scenario }, { lastScenario: { ...scenario, name: 3 }, lastMix: { ...mix, factors: { equity: -20 } } }, { lastScenario: { ...scenario, shock: { eurusd: 0, buckets: {} } }, lastMix: { ...mix, shock: null } }, { lastScenario: 'x', lastMix: [] }])
      expect(checkControls(bad)).toMatchObject({ lastScenario: null, lastMix: null });
  });
  it('salva, ripristina, annulla e carica: tutto torna com’era, in ogni sezione', () => {
    const views = { ...PUBLISHED_VIEWS, gold: { ...PUBLISHED_VIEWS.gold, confidence: 80 } };
    setWeight('gold', 12); setWeight('silver', 0); setWeight('copper', 0); setState({ slippage: 25, capital: 2e6 }); setControls({ target: 50, views });
    const before = seen(); expect(total(before.weights)).toBe(100); expect(before.reweighted && before.modified && before.changed).toBe(true); expect(before.current!.risk.vol).not.toBe(before.original!.risk.vol);
    saveAll('Più oro'); const saved = seen().scenarios.at(-1)! as SavedScenario; expect(saved).toMatchObject({ name: 'Più oro', capital: 2e6, slippage: 25, controls: { target: 50 } });
    const undo = restoreAll(), clean = seen(); expect(clean).toMatchObject({ modified: false, reweighted: false, changed: false, slippage: 10 }); expect(clean.scenarios).toHaveLength(1); expect(toVec(clean.weights)).toEqual(ORIGINAL_VEC);
    undo(); expect(seen().weights).toEqual(before.weights); expect(seen().slippage).toBe(25);
    restoreAll(); openAll(saved); expect(seen().weights).toEqual(before.weights); expect(seen().capital).toBe(2e6); saveAll('di nuovo'); expect((seen().scenarios.at(-1)!.controls as typeof CONTROLS)).toMatchObject({ target: 50, views });
    restoreAll(); setState({ capital: 1000 }); expect(seen()).toMatchObject({ modified: true, reweighted: false }); restoreAll();
  });
});

describe('avvisi e date', () => {
  it('chi usa i propri prezzi lo legge ovunque contano; chi usa quelli del sito non legge nulla', () => {
    const p = seen(), own = { ...p, own: true }; expect(p.market!.asOf).toBe('2026-12-18');
    expect(ownPrices(p)).toEqual([]); expect(ownPrices(own)).toEqual(['Prezzi dal tuo file, al 18 dic 2026: non sono quelli del sito.']); expect(alerts(own)[0]).toBe(ownPrices(own)[0]);
    expect(ownPrices({ ...own, market: null })).toEqual([]);
  });
  it('una chiusura settimanale porta la stessa data in ogni fuso; una data rovinata non diventa “Invalid Date”', () => {
    expect([day('2026-12-18'), month('2026-12-18'), day('2020-01-01'), month('2020-01-01')]).toEqual(['18 dic 2026', 'dic 2026', '1 gen 2020', 'gen 2020']);
    expect([day('rovinata'), month('')]).toEqual(['–', '–']);
  });
});
