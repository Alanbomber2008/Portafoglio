import { useMemo, useSyncExternalStore } from 'react';
import { covarianceFrom, type PriceTable } from '../analytics/series';
import { CAPITAL, HOLDINGS, ORIGINAL_WEIGHTS } from '../data/portfolio';
import { buildModel, IDS, type RiskModel } from '../engine/model';
import { marketModel, type CovMethod } from '../engine/market';
import { analyse, sameWeights, type Weights } from '../engine/portfolio';
import { SCENARIOS, type Shock } from '../engine/stress';

export interface SavedScenario { id: string; name: string; savedAt: string; weights: Weights; capital: number; volOverrides: Record<string, number>; muOverrides: Record<string, number>; shock: Shock; shockName: string }
export interface State {
  weights: Weights;
  capital: number;
  volOverrides: Record<string, number>;
  muOverrides: Record<string, number>;
  shock: Shock;
  shockName: string;
  scenarios: SavedScenario[];
  table: PriceTable | null;
  useImported: boolean;
  /** Which covariance drives the risk engine: measured on real prices, or calibrated on the report. */
  basis: 'market' | 'report';
  cov: CovMethod;
  /** Cost of each trade, basis points per side, and yearly running cost in percent. Assumptions, not source data. */
  slippage: number;
  fee: number;
}

/** The single-file version keeps its own storage and starts on real prices. */
const single = typeof document !== 'undefined' && document.documentElement.dataset.app === 'giuria';
const KEY = single ? 'unica-giuria.v2' : 'unica-platform.v1';
const initial = (): State => ({ weights: { ...ORIGINAL_WEIGHTS }, capital: CAPITAL, volOverrides: {}, muOverrides: {}, shock: SCENARIOS[0].shock, shockName: SCENARIOS[0].name, scenarios: [], table: null, useImported: false, basis: single ? 'market' : 'report', cov: 'mix', slippage: 10, fee: 0 });

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const weightsOk = (w: unknown): w is Weights => !!w && typeof w === 'object' && IDS.every((id) => isNum((w as Weights)[id]) && (w as Weights)[id] >= 0);
const overrides = (o: unknown): Record<string, number> => Object.fromEntries(Object.entries((o ?? {}) as object).filter(([k, v]) => IDS.includes(k) && isNum(v)));
const shockOk = (s: unknown): s is Shock => { const x = s as Shock; return !!x && isNum(x.eurusd) && !!x.buckets && HOLDINGS.every((h) => isNum(x.buckets[h.bucket])); };

/** Event names saved before the site was in Italian. */
const FORMER: Record<string, string> = { 'Global equity shock': 'equity', 'Inflation shock': 'inflation', 'Interest-rate increase': 'rates', Recession: 'recession', 'Credit-spread widening': 'credit', 'Liquidity shock': 'liquidity', 'Geopolitical crisis': 'geopolitical', 'Technology correction': 'tech', 'Severe market dislocation': 'severe', 'Weaker US dollar': 'usd', 'Custom shock': '' };
const shockLabel = (s: string) => {
  const old = Object.keys(FORMER).find((k) => s.startsWith(k));
  return old === undefined ? s : (SCENARIOS.find((x) => x.id === FORMER[old])?.name ?? 'Shock personalizzato') + s.slice(old.length).replace(/, ([\d.]+)× size/, (_, k: string) => `, intensità ${k.replace('.', ',')}×`).replace('(edited)', '(modificato)');
};

/** Saved data is checked before use: a damaged entry falls back to the original portfolio. */
function load(): State {
  const base = initial();
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<State> | null;
    if (!s) return base;
    return {
      weights: weightsOk(s.weights) ? s.weights : base.weights,
      capital: isNum(s.capital) && s.capital > 0 ? s.capital : base.capital,
      volOverrides: overrides(s.volOverrides), muOverrides: overrides(s.muOverrides),
      shock: shockOk(s.shock) ? s.shock : base.shock, shockName: shockOk(s.shock) && typeof s.shockName === 'string' ? shockLabel(s.shockName) : base.shockName,
      scenarios: Array.isArray(s.scenarios) ? s.scenarios.filter((x) => weightsOk(x?.weights) && isNum(x.capital) && shockOk(x.shock) && typeof x.name === 'string').map((x) => ({ ...x, shockName: shockLabel(String(x.shockName)) })) : [],
      table: s.table && Array.isArray(s.table.dates) && s.table.prices ? s.table : null,
      useImported: !!s.useImported && !!s.table,
      basis: s.basis === 'report' || s.basis === 'market' ? s.basis : base.basis, cov: s.cov === 'lw' || s.cov === 'sample' || s.cov === 'mix' ? s.cov : base.cov,
      slippage: isNum(s.slippage) && s.slippage >= 0 && s.slippage <= 500 ? s.slippage : base.slippage, fee: isNum(s.fee) && s.fee >= 0 && s.fee <= 10 ? s.fee : base.fee,
    };
  } catch { return base; }
}

let state = load();
let saveFailed = false;
const listeners = new Set<() => void>();
export const setState = (patch: Partial<State> | ((s: State) => Partial<State>)) => {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  try { localStorage.setItem(KEY, JSON.stringify(state)); saveFailed = false; } catch { saveFailed = true; }
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useStore = () => useSyncExternalStore(subscribe, () => state);
export const storageFailed = () => saveFailed;

export const setWeight = (id: string, w: number) => setState((s) => ({ weights: { ...s.weights, [id]: w } }));
export const resetPortfolio = () => setState({ weights: { ...ORIGINAL_WEIGHTS }, capital: CAPITAL, volOverrides: {}, muOverrides: {} });
export const saveScenario = (name: string) => setState((s) => ({ scenarios: [...s.scenarios, { id: `s${Date.now().toString(36)}${s.scenarios.length}`, name, savedAt: new Date().toISOString(), weights: s.weights, capital: s.capital, volOverrides: s.volOverrides, muOverrides: s.muOverrides, shock: s.shock, shockName: s.shockName }] }));
export const deleteScenario = (id: string) => setState((s) => ({ scenarios: s.scenarios.filter((x) => x.id !== id) }));
export const openScenario = (x: SavedScenario) => setState({ weights: x.weights, capital: x.capital, volOverrides: x.volOverrides, muOverrides: x.muOverrides, shock: x.shock, shockName: x.shockName });

/** The model, the current portfolio and the original one, recalculated whenever an input changes. */
export function usePortfolio() {
  const s = useStore();
  const imported = useMemo(() => (s.useImported && s.table ? covarianceFrom(s.table) : s.basis === 'market' ? marketModel(s.cov) : null), [s.useImported, s.table, s.basis, s.cov]);
  const built = useMemo(() => buildModel({ volOverrides: s.volOverrides, muOverrides: s.muOverrides, imported }), [s.volOverrides, s.muOverrides, imported]);
  const model: RiskModel | null = built.model;
  const current = useMemo(() => (model ? analyse(s.weights, model) : null), [s.weights, model]);
  const original = useMemo(() => (model ? analyse(ORIGINAL_WEIGHTS, model) : null), [model]);
  const modified = !sameWeights(s.weights, ORIGINAL_WEIGHTS) || s.capital !== CAPITAL;
  const edited = Object.keys(s.volOverrides).length + Object.keys(s.muOverrides).length > 0;
  return { ...s, imported, model, modelError: built.error, current, original, modified, edited, asPublished: !modified && !edited && !imported };
}
export type Portfolio = ReturnType<typeof usePortfolio>;
