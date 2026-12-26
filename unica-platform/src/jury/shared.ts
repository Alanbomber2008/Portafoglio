import { useCallback, useSyncExternalStore } from 'react';
import { HOLDINGS, PUBLISHED, VIEWS } from '../data/portfolio';
import type { Kind } from '../data/types';
import { PUBLISHED_VIEWS, type ViewSet } from '../engine/bl';
import { COV_NAME, CRISES, estimate, longPanel, type Panel, type Rebalance } from '../engine/market';
import type { Regime } from '../engine/regimes';
import { decompose } from '../engine/risk';
import type { Factors, Shock } from '../engine/stress';
import type { McMethod, MvInput } from '../simulations/multivariate';
import { day, it, pct } from '../utils/format';
import { factorsOk, openScenario, resetAll, saveScenario, shockOk, type Portfolio, type SavedScenario } from '../utils/store';

/** A shock as it was set up, to come back to. */
export interface KeptShock { shock: Shock; name: string; factors: Factors | null }

/** Every choice made in a slide. One place, so slides, comparison and PDF dossier always agree. */
const initial = {
  /** First and last date of the history to analyse; null means all of it. */
  period: null as [string, string] | null,
  rebalance: 'quarterly' as Rebalance,
  shock: 0,
  regime: 'all' as 'all' | Regime,
  order: 'pillar' as 'pillar' | 'similar',
  pair: [0, 1] as [number, number],
  views: PUBLISHED_VIEWS as ViewSet,
  prior: 'report' as 'report' | 'equal',
  tau: PUBLISHED.tau as number,
  aversion: null as number | null,
  mandate: true,
  uncertain: false,
  mcMethod: 't' as McMethod,
  mc: { years: 3, sims: 5000, monthly: 0, df: 5, block: 8, seed: 42 },
  recentre: true,
  mcReb: 'quarterly' as 'quarterly' | 'never',
  /** Goal, as growth in percent of the money paid in. */
  target: 20,
  stressKind: 'real' as 'real' | 'what',
  crisis: 'covid' as string,
  /** There is one shock at a time: these are the last of each kind, for when the reader goes back to it. */
  lastScenario: null as KeptShock | null,
  lastMix: null as KeptShock | null,
  weeks: 26,
  back: 50,
  z: 3,
  cover: 100,
  strike: 80,
  iv: 22,
  rate: PUBLISHED.riskFree as number,
};
export type Controls = typeof initial;
export const CONTROLS: Readonly<Controls> = initial;
/** Ways of looking at the same results: they are not changes to the analysis. */
const LOOK: (keyof Controls)[] = ['period', 'order', 'pair', 'stressKind', 'crisis', 'lastScenario', 'lastMix', 'z', 'regime'];

const oneOf = <T,>(...v: T[]) => (x: unknown) => v.includes(x as T);
const within = (lo: number, hi: number, whole = false) => (x: unknown) => typeof x === 'number' && x >= lo && x <= hi && (!whole || Number.isInteger(x));
const isDate = (x: unknown) => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x);
const flag = (x: unknown) => typeof x === 'boolean';
const kept = (mix: boolean) => (x: unknown) => { const k = x as KeptShock | null; return k === null || (!!k && shockOk(k.shock) && typeof k.name === 'string' && (mix ? factorsOk(k.factors) : k.factors === null)); };
const VALID: { [K in keyof Controls]: (x: unknown) => boolean } = {
  period: (x) => x === null || (Array.isArray(x) && x.length === 2 && x.every(isDate) && x[0] < x[1]),
  rebalance: oneOf('weekly', 'quarterly', 'never'), shock: within(0, 100), regime: oneOf('all', 'calm', 'turbulent'), order: oneOf('pillar', 'similar'),
  pair: (x) => Array.isArray(x) && x.length === 2 && x.every(within(0, HOLDINGS.length - 1, true)),
  views: (x) => !!x && VIEWS.every((v) => { const y = (x as ViewSet)[v.id]; return !!y && within(-100, 100)(y.q) && within(0, 100)(y.confidence) && flag(y.on); }),
  prior: oneOf('report', 'equal'), tau: within(0.001, 1), aversion: (x) => x === null || within(0.2, 100)(x), mandate: flag, uncertain: flag,
  mcMethod: oneOf('t', 'normal', 'bootstrap'),
  mc: (x) => { const y = x as Controls['mc']; return !!y && within(0.25, 10)(y.years) && within(100, 20000, true)(y.sims) && within(-1e8, 1e8)(y.monthly) && within(3, 30, true)(y.df) && within(1, 26, true)(y.block) && within(0, 4294967295, true)(y.seed); },
  recentre: flag, mcReb: oneOf('quarterly', 'never'), target: within(-90, 1000), stressKind: oneOf('real', 'what'), crisis: oneOf<string>(...CRISES.map((c) => c.id)), lastScenario: kept(false), lastMix: kept(true), weeks: within(4, 104, true), back: within(0, 100),
  z: within(1, 7), cover: within(0, 300), strike: within(60, 100), iv: within(10, 60), rate: within(-1, 10),
};
/** Keeps only what is valid; anything missing or damaged takes its starting value. */
export const checkControls = (x: unknown): Controls => ({ ...initial, ...Object.fromEntries((Object.keys(initial) as (keyof Controls)[]).filter((k) => x && typeof x === 'object' && k in x && VALID[k]((x as Controls)[k])).map((k) => [k, (x as Controls)[k]])) });

const KEY = 'unica-giuria.v2.controlli';
let state: Controls = (() => { try { return checkControls(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return initial; } })();
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
function put(next: Controls) {
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* the store already warns that nothing is saved */ }
  listeners.forEach((f) => f());
}
/** Like useState, but the value outlives the slide and is visible everywhere else. */
export function useControl<K extends keyof Controls>(key: K): [Controls[K], (v: Controls[K] | ((old: Controls[K]) => Controls[K])) => void] {
  const value = useSyncExternalStore(subscribe, () => state[key]);
  const set = useCallback((v: Controls[K] | ((old: Controls[K]) => Controls[K])) => put({ ...state, [key]: typeof v === 'function' ? (v as (old: Controls[K]) => Controls[K])(state[key]) : v }), [key]);
  return [value, set];
}
/** Remembers the shock in use before another takes its place. */
export function useLastShocks(p: Portfolio) {
  const [scenario, setScenario] = useControl('lastScenario'), [mix, setMix] = useControl('lastMix');
  return { scenario, mix, keep: () => (p.factors ? setMix : setScenario)({ shock: p.shock, name: p.shockName, factors: p.factors }) };
}
export const useControls = () => useSyncExternalStore(subscribe, () => state);
export const setControls = (patch: Partial<Controls>) => put({ ...state, ...patch });

const altered = (c: Controls) => (Object.keys(initial) as (keyof Controls)[]).some((k) => !LOOK.includes(k) && JSON.stringify(c[k]) !== JSON.stringify(initial[k]));
/** True when anything differs from the published portfolio and the starting assumptions. */
export const useChanged = (p: Portfolio) => altered(useControls()) || p.changed;
/** Back to the starting point; the result undoes it. */
export const restoreAll = () => { const before = state, undo = resetAll(); put(initial); return () => { undo(); put(before); }; };
export const saveAll = (name: string) => saveScenario(name, state);
export const openAll = (x: SavedScenario) => { openScenario(x); if (x.controls) put(checkControls(x.controls)); };

/** The simulation described by the controls. `over` changes some of them for a comparison. */
export function mcInput(p: Portfolio, c: Pick<Controls, 'mc' | 'mcMethod' | 'recentre' | 'mcReb'>, over: Partial<MvInput> = {}): MvInput | null {
  if (!p.current || !p.model) return null;
  const method = over.method ?? c.mcMethod;
  return { capital: p.capital, w: p.current.w, mu: p.model.mu, cov: p.model.cov, rets: method === 'bootstrap' ? longPanel(p.market, p.current.w)?.rets ?? null : null, method, ...c.mc, recentre: c.recentre, rebalance: c.mcReb, cost: p.slippage / 1e4, fee: p.fee / 100, ...over };
}

/** Positions of the chosen period along the weekly dates. Never under a quarter: fewer weeks say nothing about risk. */
export function weeksOf(dates: string[], period: Controls['period'], least = 13): [number, number] {
  const last = dates.length - 1;
  if (!period) return [0, last];
  let a = dates.findIndex((d) => d >= period[0]), b = last;
  if (a < 0) a = last;
  while (b > 0 && dates[b] > period[1]) b--;
  if (b - a < least) { b = Math.min(last, a + least); a = Math.max(0, b - least); }
  return [a, b];
}
/** The comparison series: MSCI World in this file, whatever the user put in the “benchmark” column of an imported one. */
export const benchName = (p: Portfolio) => (p.own ? 'Confronto' : 'MSCI World');

/** Where the numbers of a slide come from, in the same words everywhere. */
export const source = {
  prices: (p: Portfolio): [Kind, string] => (p.panel && p.market ? ['historical', `Prezzi settimanali in euro, ${day(p.panel.dates[0])} – ${day(p.panel.dates.at(-1)!)}, ${it(p.panel.rets[0].length)} settimane. ${p.own ? p.market.source : 'Yahoo Finance, cambio BCE'}.`] : ['unavailable', 'Prezzi reali non presenti in questo file: storia, crisi e bootstrap restano spenti.']),
  /** The same with the weeks before the last listing, for the questions about extremes: they hold the crash of 2020. */
  weeks: (p: Portfolio): [Kind, string] => { const P = p.current && longPanel(p.market, p.current.w); return P && p.panel && P !== p.panel ? ['historical', `Prezzi settimanali in euro, ${day(P.dates[0])} – ${day(P.dates.at(-1)!)}, ${it(P.rets[0].length)} settimane: comprendono il crollo COVID, ma non Siemens Energy prima della sua quotazione.`] : source.prices(p); },
  /** Crises reach further back than the window shared by all holdings. */
  crises: (p: Portfolio): [Kind, string] => (p.market ? ['historical', `Prezzi settimanali in euro dal ${day(p.market.dates[0])} al ${day(p.market.dates.at(-1)!)}. ${p.own ? p.market.source : 'Yahoo Finance, cambio BCE'}.`] : ['unavailable', 'Prezzi reali non presenti in questo file.']),
  risk: (p: Portfolio): [Kind, string] => ['estimated', p.basis === 'market' && p.imported ? `Volatilità e correlazioni misurate ${p.own ? 'sul tuo file' : 'sui prezzi'}, ${COV_NAME[p.cov]}.` : 'Volatilità e correlazioni calibrate sul report.'],
  expected: (p: Portfolio): [Kind, string] => ['assumed', p.model?.userMu.length ? `Rendimenti attesi modificati da te per ${p.model.userMu.length} strumenti.` : `Rendimenti attesi impliciti nell’${pct(PUBLISHED.expectedReturn)} del report, non ricavati dal passato.`],
};
/** The same in one line, for a closed panel. */
export const origin = {
  model: (p: Portfolio) => (p.basis === 'market' && p.imported && p.market ? `Rischio misurato ${p.own ? 'sul tuo file' : 'sui prezzi reali'} al ${day(p.market.asOf)}, rendimenti attesi ${p.model?.userMu.length ? 'modificati da te' : 'del report'}.` : `Rischio calibrato sul report, rendimenti attesi ${p.model?.userMu.length ? 'modificati da te' : 'del report'}.`),
  prices: (p: Portfolio) => (p.market ? `Prezzi settimanali ${p.own ? 'del tuo file' : 'reali'} al ${day(p.market.asOf)}${p.own ? '' : ', da Yahoo Finance e BCE'}.` : 'Prezzi reali non presenti in questo file.'),
};
/** Said wherever prices count: these are not the ones that everybody else sees. */
export const ownPrices = (p: Portfolio) => (p.own && p.market ? [`Prezzi dal tuo file, al ${day(p.market.asOf)}: non sono quelli del sito.`] : []);
/** What changes the reading of the figures right now: mixed bases, gaps, edited inputs. */
export function alerts(p: Portfolio): string[] {
  const out = ownPrices(p);
  if (p.basis === 'report' && p.panel) out.push('Due basi diverse: il rischio atteso è calibrato sul report, la storia viene dai prezzi.');
  if (p.model?.userVol.length) out.push(`Volatilità modificata da te per ${p.model.userVol.length} strumenti.`);
  if (p.market && p.panel) {
    const holes = p.market.dates.filter((d) => d >= p.panel!.dates[0]).length - p.panel.dates.length;
    if (holes > 0) out.push(`Settimane incomplete escluse, mai riempite: ${holes}.`);
    if (!p.panel.bench) out.push('Manca la serie di confronto: beta, crisi reali e tracking error non sono calcolabili.');
  }
  return out;
}
/** The week of the lowest prices of 2020: a history that starts later has not seen that crash. */
export const COVID_LOW = '2020-03-27';
/** All the weeks on file when they hold the crash of 2020 and the usual ones do not. */
export function withCovid(p: Portfolio): Panel | null { const P = p.current && longPanel(p.market, p.current.w); return P && P !== p.panel && P.dates[0] < COVID_LOW ? P : null; }
/** The expected volatility, had that crash been counted. */
export function covidVol(p: Portfolio): number | null { const P = withCovid(p); return P && p.current && p.basis === 'market' ? decompose(p.current.w, estimate(P.rets, p.cov).cov).vol : null; }
/** Standing limits of the prices in use, kept with the sources. */
export function limits(p: Portfolio): string[] {
  const m = p.market, from = p.panel?.dates[0];
  const late = m && from ? HOLDINGS.filter((h) => m.meta[h.id]?.first >= from && m.meta[h.id]?.first > m.dates[0]) : [];
  return late.length ? [`La finestra comune parte dalla quotazione di ${late.map((h) => h.name).slice(0, 3).join(', ')}${from! > COVID_LOW ? ', dopo il crollo COVID' : ''}.`] : [];
}
export const cautions = (p: Portfolio) => [...alerts(p), ...limits(p)];
