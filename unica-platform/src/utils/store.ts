import { useSyncExternalStore } from 'react';
import type { PriceTable } from '../analytics/series';
import { MARKET, type Market } from '../data/market';
import { CAPITAL, HOLDINGS, ORIGINAL_WEIGHTS } from '../data/portfolio';
import { buildModel, IDS } from '../engine/model';
import { covarianceFrom, modelOf, panelOf, type CovMethod } from '../engine/market';
import { analyse, sameWeights, type Weights } from '../engine/portfolio';
import { FACTORS, SCENARIOS, type Factors, type Shock } from '../engine/stress';

/** What a saved scenario brings back. The later fields are optional: older files do not have them. */
export interface SavedScenario { id: string; name: string; savedAt: string; weights: Weights; capital: number; volOverrides: Record<string, number>; muOverrides: Record<string, number>; shock: Shock; shockName: string; factors?: Factors | null; slippage?: number; fee?: number; /** Slide controls, checked by the version that wrote them. */ controls?: unknown }
export interface State {
  weights: Weights;
  capital: number;
  volOverrides: Record<string, number>;
  muOverrides: Record<string, number>;
  shock: Shock;
  shockName: string;
  /** The eight risks behind a custom shock; null when the shock is one of the ready-made scenarios. */
  factors: Factors | null;
  scenarios: SavedScenario[];
  /** The full site's own price file, at any frequency. */
  table: PriceTable | null;
  /** The single-file version's price file: same shape as the built-in prices, so every section can use it. */
  file: Market | null;
  /** The user's file replaces the built-in prices. */
  useImported: boolean;
  /** Which covariance drives the risk engine: measured on the prices in use, or calibrated on the report. */
  basis: 'market' | 'report';
  cov: CovMethod;
  /** Cost of each trade, basis points per side, and yearly running cost in percent. Assumptions, not source data. */
  slippage: number;
  fee: number;
}

/** The single-file version keeps its own storage and starts on real prices. */
const single = typeof document !== 'undefined' && document.documentElement.dataset.app === 'giuria';
const KEY = single ? 'unica-giuria.v2' : 'unica-platform.v1', FILE_KEY = `${KEY}.prezzi`;
const start = (): Omit<State, 'scenarios' | 'table' | 'file' | 'useImported'> => ({ weights: { ...ORIGINAL_WEIGHTS }, capital: CAPITAL, volOverrides: {}, muOverrides: {}, shock: SCENARIOS[0].shock, shockName: SCENARIOS[0].name, factors: null, basis: single ? 'market' : 'report', cov: 'mix', slippage: 10, fee: 0 });
const initial = (): State => ({ ...start(), scenarios: [], table: null, file: null, useImported: false });

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const between = (x: unknown, lo: number, hi: number): x is number => isNum(x) && x >= lo && x <= hi;
const weightsOk = (w: unknown): w is Weights => !!w && typeof w === 'object' && IDS.every((id) => isNum((w as Weights)[id]) && (w as Weights)[id] >= 0);
const overrides = (o: unknown): Record<string, number> => Object.fromEntries(Object.entries((o ?? {}) as object).filter(([k, v]) => IDS.includes(k) && isNum(v)));
export const shockOk = (s: unknown): s is Shock => { const x = s as Shock; return !!x && isNum(x.eurusd) && !!x.buckets && HOLDINGS.every((h) => isNum(x.buckets[h.bucket])); };
export const factorsOk = (f: unknown): f is Factors => !!f && FACTORS.every((x) => isNum((f as Factors)[x.id]));
const marketOk = (m: unknown): m is Market => {
  const x = m as Market;
  return !!x && x.status === 'ok' && Array.isArray(x.dates) && !!x.series && !!x.meta && Array.isArray(x.log) && [x.asOf, x.source, x.fxSource].every((s) => typeof s === 'string')
    && IDS.every((id) => Array.isArray(x.series[id])) && Object.values(x.series).every((s) => s.length === x.dates.length && s.every((v) => v === null || (isNum(v) && v > 0)));
};

/** Event names saved before the site was in Italian. */
const FORMER: Record<string, string> = { 'Global equity shock': 'equity', 'Inflation shock': 'inflation', 'Interest-rate increase': 'rates', Recession: 'recession', 'Credit-spread widening': 'credit', 'Liquidity shock': 'liquidity', 'Geopolitical crisis': 'geopolitical', 'Technology correction': 'tech', 'Severe market dislocation': 'severe', 'Weaker US dollar': 'usd', 'Custom shock': '' };
const shockLabel = (s: string) => {
  const old = Object.keys(FORMER).find((k) => s.startsWith(k));
  return old === undefined ? s : (SCENARIOS.find((x) => x.id === FORMER[old])?.name ?? 'Shock personalizzato') + s.slice(old.length).replace(/, ([\d.]+)× size/, (_, k: string) => `, intensità ${k.replace('.', ',')}×`).replace('(edited)', '(modificato)');
};

const read = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };
/** Saved data is checked before use: a damaged entry falls back to the original portfolio. */
function load(): State {
  const base = initial();
  try {
    const s = read(KEY) as Partial<State> | null, own = single ? read(FILE_KEY) : null, file = marketOk(own) ? own : null;
    if (!s) return { ...base, file };
    return {
      weights: weightsOk(s.weights) ? s.weights : base.weights,
      capital: isNum(s.capital) && s.capital > 0 ? s.capital : base.capital,
      volOverrides: overrides(s.volOverrides), muOverrides: overrides(s.muOverrides),
      shock: shockOk(s.shock) ? s.shock : base.shock, shockName: shockOk(s.shock) && typeof s.shockName === 'string' ? shockLabel(s.shockName) : base.shockName, factors: shockOk(s.shock) && factorsOk(s.factors) ? s.factors : null,
      scenarios: Array.isArray(s.scenarios) ? s.scenarios.filter((x) => weightsOk(x?.weights) && isNum(x.capital) && shockOk(x.shock) && typeof x.name === 'string').map((x) => ({ ...x, volOverrides: overrides(x.volOverrides), muOverrides: overrides(x.muOverrides), shockName: shockLabel(String(x.shockName)), factors: factorsOk(x.factors) ? x.factors : null })) : [],
      table: s.table && Array.isArray(s.table.dates) && s.table.prices ? s.table : null,
      file, useImported: !!s.useImported && (single ? !!file : !!s.table),
      basis: s.basis === 'report' || s.basis === 'market' ? s.basis : base.basis, cov: s.cov === 'lw' || s.cov === 'sample' || s.cov === 'mix' ? s.cov : base.cov,
      slippage: between(s.slippage, 0, 500) ? s.slippage : base.slippage, fee: between(s.fee, 0, 10) ? s.fee : base.fee,
    };
  } catch { return base; }
}

let state = load();
let saveFailed = false;
const listeners = new Set<() => void>();
export const setState = (patch: Partial<State> | ((s: State) => Partial<State>)) => {
  const before = state;
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  try {
    // Prices are large and rarely change: kept apart, so moving a slider does not write them again.
    if (state.file !== before.file) { if (state.file) localStorage.setItem(FILE_KEY, JSON.stringify(state.file)); else localStorage.removeItem(FILE_KEY); }
    localStorage.setItem(KEY, JSON.stringify({ ...state, file: undefined }));
    saveFailed = false;
  } catch { saveFailed = true; }
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useStore = () => useSyncExternalStore(subscribe, () => state);
export const storageFailed = () => saveFailed;

export const setWeight = (id: string, w: number) => setState((s) => ({ weights: { ...s.weights, [id]: w } }));
export const setShock = (shock: Shock, shockName: string, factors: Factors | null = null) => setState({ shock, shockName, factors });
export const resetPortfolio = () => setState({ weights: { ...ORIGINAL_WEIGHTS }, capital: CAPITAL, volOverrides: {}, muOverrides: {} });
/** Everything back to the published portfolio and the starting assumptions. Saved scenarios and an imported file stay. Returns the way back. */
export const resetAll = () => {
  const before = Object.fromEntries(Object.keys(start()).map((k) => [k, state[k as keyof State]])) as Partial<State>;
  setState(start());
  return () => setState(before);
};
export const saveScenario = (name: string, controls?: unknown) => setState((s) => ({ scenarios: [...s.scenarios, { id: `s${Date.now().toString(36)}${s.scenarios.length}`, name, savedAt: new Date().toISOString(), weights: s.weights, capital: s.capital, volOverrides: s.volOverrides, muOverrides: s.muOverrides, shock: s.shock, shockName: s.shockName, factors: s.factors, slippage: s.slippage, fee: s.fee, controls }] }));
export const deleteScenario = (id: string) => setState((s) => ({ scenarios: s.scenarios.filter((x) => x.id !== id) }));
export const openScenario = (x: SavedScenario) => setState((s) => ({ weights: x.weights, capital: x.capital, volOverrides: x.volOverrides, muOverrides: x.muOverrides, shock: x.shock, shockName: x.shockName, factors: x.factors ?? null, slippage: between(x.slippage, 0, 500) ? x.slippage : s.slippage, fee: between(x.fee, 0, 10) ? x.fee : s.fee }));

/** Keeps the last result while its arguments stay the same: every screen then shares one calculation. */
function last<A extends unknown[], R>(f: (...a: A) => R) { let a: A | null = null, r: R; return (...b: A): R => { if (!a || b.some((x, i) => x !== a![i])) { r = f(...b); a = b; } return r; }; }
const tableModel = last(covarianceFrom);
const built = last((volOverrides: State['volOverrides'], muOverrides: State['muOverrides'], imported: Parameters<typeof buildModel>[0]['imported']) => buildModel({ volOverrides, muOverrides, imported }));
const now = last(analyse), then = last(analyse);
const derive = last((s: State) => {
  const own = single && s.useImported ? s.file : null, market = own ?? MARKET, panel = panelOf(market);
  const imported = !single && s.useImported && s.table ? tableModel(s.table) : s.basis === 'market' ? modelOf(panel, s.cov, own ? 'File importato' : 'Prezzi reali') : null;
  const { model, error } = built(s.volOverrides, s.muOverrides, imported);
  const reweighted = !sameWeights(s.weights, ORIGINAL_WEIGHTS), modified = reweighted || s.capital !== CAPITAL, edited = Object.keys(s.volOverrides).length + Object.keys(s.muOverrides).length > 0;
  return {
    ...s, /** Prices in use for history, crises, bootstrap and tails, whatever the risk basis. */ market, panel, /** The prices are the user's. */ own: !!own,
    imported, model, modelError: error, current: model ? now(s.weights, model) : null, original: model ? then(ORIGINAL_WEIGHTS, model) : null, /** The weights differ; `modified` also counts a different capital, which changes no percentage. */ reweighted, modified, edited, asPublished: !modified && !edited && !imported,
    /** Something other than the slide controls differs from the starting point. */
    changed: modified || edited || s.slippage !== 10 || s.fee !== 0 || s.basis !== start().basis || s.cov !== 'mix' || !!s.factors || s.shockName !== SCENARIOS[0].name,
  };
});
/** The model, the current portfolio and the original one, recalculated whenever an input changes. */
export const usePortfolio = () => derive(useStore());
export type Portfolio = ReturnType<typeof derive>;
/** The same, read once outside a component. */
export const readPortfolio = (): Portfolio => derive(state);
