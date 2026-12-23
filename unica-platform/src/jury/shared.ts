import { useCallback, useSyncExternalStore } from 'react';
import { PUBLISHED } from '../data/portfolio';
import { PUBLISHED_VIEWS, type ViewSet } from '../engine/bl';
import { MARKET } from '../data/market';
import { PANEL } from '../engine/market';
import type { McMethod, MvInput } from '../simulations/multivariate';
import type { Portfolio } from '../utils/store';

/** Controls that a slide and the PDF dossier must agree on: the dossier prints whatever is set here. */
const initial = {
  views: PUBLISHED_VIEWS as ViewSet,
  prior: 'report' as 'report' | 'equal',
  tau: PUBLISHED.tau as number,
  aversion: null as number | null,
  mandate: true,
  mcMethod: 't' as McMethod,
  mc: { years: 3, sims: 5000, monthly: 0, df: 5, block: 8, seed: 42 },
  recentre: true,
  mcReb: 'quarterly' as 'quarterly' | 'never',
  stressKind: (MARKET ? 'real' : 'what') as 'real' | 'what',
  crisis: 'covid' as string,
  weeks: 26,
  back: 50,
  shock: 0,
  pair: [0, 1] as [number, number],
  z: 3,
  cover: 100,
  strike: 80,
  iv: 22,
};
export type Controls = typeof initial;
let state: Controls = initial;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

/** Like useState, but the value outlives the slide and is visible to the dossier. */
export function useControl<K extends keyof Controls>(key: K): [Controls[K], (v: Controls[K] | ((old: Controls[K]) => Controls[K])) => void] {
  const value = useSyncExternalStore(subscribe, () => state[key]);
  const set = useCallback((v: Controls[K] | ((old: Controls[K]) => Controls[K])) => {
    state = { ...state, [key]: typeof v === 'function' ? (v as (old: Controls[K]) => Controls[K])(state[key]) : v };
    listeners.forEach((f) => f());
  }, [key]);
  return [value, set];
}
/** The simulation described by the controls. `over` changes some of them for a comparison. */
export function mcInput(p: Portfolio, c: Pick<Controls, 'mc' | 'mcMethod' | 'recentre' | 'mcReb'>, over: Partial<MvInput> = {}): MvInput | null {
  if (!p.current || !p.model) return null;
  const method = over.method ?? c.mcMethod;
  return { capital: p.capital, w: p.current.w, mu: p.model.mu, cov: p.model.cov, rets: method === 'bootstrap' ? PANEL?.rets ?? null : null, method, ...c.mc, recentre: c.recentre, rebalance: c.mcReb, cost: p.slippage / 1e4, fee: p.fee / 100, ...over };
}
export const useControls = () => useSyncExternalStore(subscribe, () => state);
