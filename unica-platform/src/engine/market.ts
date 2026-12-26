import { ewma, ledoitWolf, mean, stdev, toReturns, type PriceTable } from '../analytics/series';
import { MARKET, type Market } from '../data/market';
import { cholesky, corrFrom, eigenvalues, type Mat, type Vec } from './linalg';
import { IDS } from './model';

export const WEEKS = 52;
export type CovMethod = 'mix' | 'lw' | 'sample';
export const COV_NAME: Record<CovMethod, string> = { mix: '½ Ledoit-Wolf + ½ EWMA (0,97)', lw: 'Ledoit-Wolf', sample: 'Campionaria' };

/** Weeks in which every listed series has a price, from the first such week on. Weeks with a gap are left out. */
export function completeWeeks(m: Market, ids: string[]): number[] {
  if (ids.some((id) => !m.series[id])) return [];
  return m.dates.flatMap((_, k) => (ids.every((id) => m.series[id][k] !== null) ? [k] : []));
}

export interface Panel { dates: string[]; /** One row per holding, simple weekly returns. */ rets: Mat; bench: Vec | null }
/** Aligned returns of the 24 holdings (and the benchmark when it is there). */
export function panel(m: Market | null): Panel | null {
  if (!m) return null;
  const withBench = !!m.series.benchmark;
  const ks = completeWeeks(m, withBench ? [...IDS, 'benchmark'] : IDS);
  if (ks.length < 60) return null;
  const pick = (id: string) => toReturns(ks.map((k) => m.series[id][k] as number));
  return { dates: ks.map((k) => m.dates[k]), rets: IDS.map(pick), bench: withBench ? pick('benchmark') : null };
}
const panels = new WeakMap<Market, Panel | null>();
/** The same, worked out once per set of prices. */
export function panelOf(m: Market | null): Panel | null {
  if (!m) return null;
  if (!panels.has(m)) panels.set(m, panel(m));
  return panels.get(m)!;
}
const longs = new WeakMap<Market, WeakMap<Vec, Panel | null>>();
/**
 * All the weeks on file, also those before a small holding was listed (at most a tenth of the weights): until then it moves
 * like the average of the others, which is the same as leaving it out and scaling them up. Where nothing is missing, the usual panel.
 */
export function longPanel(m: Market | null, w: Vec): Panel | null {
  if (!m) return null;
  const known = longs.get(m) ?? new WeakMap<Vec, Panel | null>();
  longs.set(m, known);
  if (!known.has(w)) known.set(w, stretch(m, w));
  return known.get(w)!;
}
function stretch(m: Market, w: Vec): Panel | null {
  const short = panelOf(m);
  if (!short) return null;
  const first = IDS.map((id) => m.series[id].findIndex((x) => x !== null)), world = short.bench ? m.series.benchmark : null, total = w.reduce((s, x) => s + x, 0);
  const start = m.dates.findIndex((_, k) => (!world || world[k] !== null) && w.reduce((s, x, i) => s + (first[i] > k ? x : 0), 0) <= total / 10 && first.filter((f) => f > k).length <= 2);
  const late = IDS.map((_, i) => first[i] > start);
  if (start < 0 || !late.includes(true)) return short;
  const ks = m.dates.flatMap((_, k) => (k >= start && (!world || world[k] !== null) && IDS.every((id, i) => m.series[id][k] !== null || (late[i] && k < first[i])) ? [k] : []));
  const move = (s: (number | null)[], j: number) => s[ks[j + 1]]! / s[ks[j]]! - 1, n = ks.length - 1;
  const rets = IDS.map((id, i) => Array.from({ length: n }, (_, j) => (late[i] && ks[j] < first[i] ? NaN : move(m.series[id], j))));
  for (let j = 0; j < n; j++) {
    let sum = 0, kept = 0;
    rets.forEach((r, i) => { if (!Number.isNaN(r[j])) { sum += w[i] * r[j]; kept += w[i]; } });
    rets.forEach((r) => { if (Number.isNaN(r[j])) r[j] = kept > 0 ? sum / kept : 0; });
  }
  return { dates: ks.map((k) => m.dates[k]), rets, bench: world && Array.from({ length: n }, (_, j) => move(world, j)) };
}
/** How the holdings moved together in the quarter that opened with the crash of 2020: those already listed, 13 weekly returns from the week of the market's peak. */
export function crashQuarter(m: Market | null, w: Vec, weeks = 13): { mean: number; removed: number; /** Volatility of the portfolio in those weeks, a year. */ vol: number; weeks: number } | null {
  const at = m?.dates.indexOf(CRISIS_PEAK) ?? -1;
  if (!m || at < 1 || at + weeks > m.dates.length) return null;
  const rows = IDS.flatMap((id, i) => { const s = m.series[id].slice(at - 1, at + weeks); return s.length > weeks && s.every((x) => x !== null) ? [{ w: w[i], r: s.slice(1).map((x, k) => x! / s[k]! - 1) }] : []; });
  if (rows.length < 2) return null;
  const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length, off = rows.map(({ r }) => { const c = mean(r); return r.map((v) => v - c); }), sd = off.map((x) => Math.sqrt(mean(x.map((v) => v * v))));
  let sum = 0, n = 0;
  off.forEach((x, i) => off.forEach((y, j) => { if (j > i) { sum += mean(x.map((v, k) => v * y[k])) / (sd[i] * sd[j]); n++; } }));
  const all = Array.from({ length: weeks }, (_, k) => off.reduce((s, x, i) => s + rows[i].w * x[k], 0)), alone = rows.reduce((s, x, i) => s + x.w * sd[i], 0);
  return { mean: sum / n, removed: 1 - Math.sqrt(mean(all.map((v) => v * v))) / alone, vol: (Math.sqrt((all.reduce((s, v) => s + v * v, 0) / (weeks - 1)) * WEEKS) / rows.reduce((s, x) => s + x.w, 0)), weeks };
}
const CRISIS_PEAK = '2020-02-21';
/** The prices inside this file. Screens read the active ones from `usePortfolio()`, which may be the user's own. */
export const PANEL = panelOf(MARKET);

export function sampleCov(rets: Mat): Mat {
  const x = rets.map((r) => { const m = mean(r); return r.map((v) => v - m); }), n = x[0].length - 1;
  return x.map((a) => x.map((b) => a.reduce((s, v, k) => s + v * b[k], 0) / n));
}

/** Adds the smallest ridge that makes the matrix positive definite. Zero when it already is. */
export function ensurePD(cov: Mat): { cov: Mat; ridge: number } {
  if (cholesky(cov)) return { cov, ridge: 0 };
  const scale = cov.reduce((s, r, i) => s + r[i], 0) / cov.length;
  for (let e = 1e-10; e < 1; e *= 10) { const c = cov.map((r, i) => r.map((v, j) => v + (i === j ? e * scale : 0))); if (cholesky(c)) return { cov: c, ridge: e * scale }; }
  throw new Error('La covarianza non si può regolarizzare.');
}

/**
 * Ledoit-Wolf on standardised returns: it corrects the correlations and keeps each observed volatility.
 * On raw returns the target is the average variance, which would make a 1-3 year bond look two to three times as volatile as it is.
 */
export function shrinkCorrelation(rets: Mat): { cov: Mat; shrinkage: number } {
  const s = sampleCov(rets).map((r, i) => Math.sqrt(r[i]));
  const { cov, shrinkage } = ledoitWolf(rets.map((r, i) => r.map((x) => x / s[i])));
  const d = cov.map((r, i) => Math.sqrt(r[i]));
  return { shrinkage, cov: cov.map((r, i) => r.map((v, j) => (v / (d[i] * d[j])) * s[i] * s[j])) };
}

/** Annualised covariance of periodic returns, with the figures that say how far it can be trusted. */
export function estimate(rets: Mat, method: CovMethod, periodsPerYear = WEEKS) {
  const lw = method === 'sample' ? null : shrinkCorrelation(rets);
  const e = method === 'mix' ? ewma(rets) : null;
  const weekly = !lw ? sampleCov(rets) : !e ? lw.cov : lw.cov.map((r, i) => r.map((v, j) => (v + e[i][j]) / 2));
  const { cov, ridge } = ensurePD(weekly.map((r, i) => r.map((_, j) => ((weekly[i][j] + weekly[j][i]) / 2) * periodsPerYear)));
  // Conditioning is judged on the correlations: on the covariance it mostly reflects that bonds move less than shares.
  const corr = corrFrom(cov), ev = eigenvalues(corr);
  return { cov, corr, vols: cov.map((r, i) => Math.sqrt(r[i])), ridge, shrinkage: lw?.shrinkage ?? 0, minEigen: ev[0], condition: ev[ev.length - 1] / ev[0] };
}
export type Estimate = ReturnType<typeof estimate> & { label: string };
const models = new WeakMap<Panel, Map<CovMethod, Estimate>>();
/** The measured risk model of a panel, or null without prices: callers then use the report's calibration. */
export function modelOf(p: Panel | null, method: CovMethod, label = 'Prezzi reali'): Estimate | null {
  if (!p) return null;
  const known = models.get(p) ?? new Map<CovMethod, Estimate>();
  models.set(p, known);
  if (!known.has(method)) known.set(method, { ...estimate(p.rets, method), label: `${label}, ${COV_NAME[method]}` });
  return known.get(method)!;
}
export const marketModel = (method: CovMethod) => modelOf(PANEL, method);
/** The full site's own price file, at whatever frequency it has. Needs a column for every holding. */
export const covarianceFrom = (t: PriceTable) => (IDS.some((id) => !t.prices[id]) ? null : estimate(IDS.map((id) => toReturns(t.prices[id])), 'mix', t.periodsPerYear));

/** Slope of each holding's weekly return on the benchmark's. */
export function betas(p: Panel): Vec | null {
  if (!p.bench) return null;
  const b = p.bench, mb = mean(b), vb = b.reduce((s, x) => s + (x - mb) ** 2, 0);
  return p.rets.map((r) => { const m = mean(r); return r.reduce((s, x, k) => s + (x - m) * (b[k] - mb), 0) / vb; });
}

export type Rebalance = 'weekly' | 'quarterly' | 'never';
/** Value of 1 invested at `w`, week by week, net of trading cost (fraction of each euro traded) and yearly fee. */
export function backtest(rets: Mat, w: Vec, rebalance: Rebalance, cost = 0, fee = 0): Vec {
  const n = rets[0]?.length ?? 0, h = w.slice(), path = [1], keep = (1 - fee) ** (1 / WEEKS);
  let v = 1;
  for (let k = 0; k < n; k++) {
    v = 0;
    for (let i = 0; i < h.length; i++) { h[i] *= (1 + rets[i][k]) * keep; v += h[i]; }
    if (rebalance === 'weekly' || (rebalance === 'quarterly' && (k + 1) % 13 === 0)) {
      const traded = h.reduce((s, x, i) => s + Math.abs(x - w[i] * v), 0);
      v -= traded * cost;
      for (let i = 0; i < h.length; i++) h[i] = w[i] * v;
    }
    path.push(v);
  }
  return path;
}

/** Shape of observed returns against a bell curve. */
export function shape(x: Vec) {
  const m = mean(x), s = stdev(x), n = x.length;
  const at = (k: number) => x.reduce((t, v) => t + ((v - m) / s) ** k, 0) / n;
  const skew = at(3), excess = at(4) - 3;
  /** Degrees of freedom of the Student-t with this kurtosis, kept between 3 and 30. */
  return { mean: m, sd: s, skew, excess, nu: excess > 0 ? Math.min(30, Math.max(3, Math.round(4 + 6 / excess))) : 30, worst: Math.min(...x),
    /** Share of the fourth moment that comes from one single observation: near 0 for a bell curve, large with fat tails. */
    dominance: Math.max(...x.map((v) => (v - m) ** 4)) / x.reduce((t, v) => t + (v - m) ** 4, 0),
    beyond: (z: number) => x.filter((v) => (v - m) / s <= -z).length };
}

/** Real crises. Only the search window is chosen by hand: start and end are the benchmark's own peak and trough. */
export const CRISES = [
  { id: 'covid', name: 'Crollo COVID', from: '2020-01-31', to: '2020-05-29' },
  { id: 'rates', name: 'Inflazione e tassi', from: '2021-12-31', to: '2022-12-30' },
  { id: 'banks', name: 'Crisi delle banche', from: '2023-01-27', to: '2023-05-26' },
  { id: 'tariffs', name: 'Dazi USA', from: '2025-01-31', to: '2025-06-27' },
  { id: 'aicorr', name: 'Correzione dell’AI', from: '2026-10-02', to: '2026-12-18' },
] as const;

export interface Replay {
  start: string; end: string; until: string; weeksAfter: number;
  /** Holdings not listed yet, and the weight they carried. */
  absent: string[]; absentWeight: number;
  /** Price change per holding from peak to trough; null when not listed. */
  moves: (number | null)[];
  bench: number;
  loss: number;
  /** Result from the peak to the end of the follow-up, leaving the mix alone or rebalancing at the trough. */
  hold: number; rebalanced: number;
  traded: number;
  path: { date: string; hold: number; rebalanced: number; bench: number }[];
}
/** Runs today's weights through a real episode, then follows `after` weeks with and without rebalancing at the low. */
export function replay(m: Market, range: { from: string; to: string }, w: Vec, cost = 0, after = 26): Replay | null {
  const b = m.series.benchmark;
  if (!b) return null;
  const ks = m.dates.flatMap((d, k) => (d >= range.from && d <= range.to && b[k] !== null ? [k] : []));
  if (ks.length < 3) return null;
  let peak = ks[0], a = ks[0], z = ks[0], worst = 0;
  for (const k of ks) { if (b[k]! > b[peak]!) peak = k; const d = b[k]! / b[peak]! - 1; if (d < worst) { worst = d; a = peak; z = k; } }
  if (!(worst < 0)) return null;
  const stop = Math.min(m.dates.length - 1, z + after);
  const ok = IDS.map((id) => !!m.series[id] && m.series[id][a] !== null && m.series[id][z] !== null);
  const kept = w.reduce((s, x, i) => s + (ok[i] ? x : 0), 0);
  if (!(kept > 0)) return null;
  // Missing instruments are left out and the rest scaled up: their return is unknown, not zero.
  const v0 = w.map((x, i) => (ok[i] ? x / kept : 0));
  // A week with no trade keeps the last observed value of that holding.
  const last = IDS.map((id, i) => (ok[i] ? m.series[id][a]! : 1)), base = last.slice();
  const path: Replay['path'] = [];
  let units: Vec | null = null, traded = 0, hold = 1, reb = 1;
  for (let k = a; k <= stop; k++) {
    IDS.forEach((id, i) => { const p = m.series[id]?.[k]; if (ok[i] && p) last[i] = p; });
    const val = v0.map((x, i) => (x * last[i]) / base[i]);
    hold = val.reduce((s, x) => s + x, 0);
    reb = units ? units.reduce((s, u, i) => s + u * last[i], 0) : hold;
    path.push({ date: m.dates[k], hold, rebalanced: reb, bench: (b[k] ?? b[a]!) / b[a]! });
    if (k === z) { traded = val.reduce((s, x, i) => s + Math.abs(x - v0[i] * hold), 0) / hold; const net = hold * (1 - traded * cost); units = v0.map((x, i) => (x * net) / last[i]); }
  }
  return { start: m.dates[a], end: m.dates[z], until: m.dates[stop], weeksAfter: stop - z, absent: IDS.filter((_, i) => !ok[i] && w[i] > 0), absentWeight: 1 - kept / w.reduce((s, x) => s + x, 0), moves: IDS.map((id, i) => (ok[i] ? m.series[id][z]! / m.series[id][a]! - 1 : null)), bench: worst, loss: path[z - a].hold - 1, hold: hold - 1, rebalanced: reb - 1, traded, path };
}

/** The worst that today's weights could have done inside an episode, bought on one week and held to a later one: on the portfolio's own dates, not the market's. */
export function ownFall(m: Market, range: { from: string; to: string }, w: Vec): { start: string; end: string; loss: number } | null {
  const ks = m.dates.flatMap((d, k) => (d >= range.from && d <= range.to ? [k] : [])), S = IDS.map((id) => m.series[id]);
  let best: { start: string; end: string; loss: number } | null = null;
  for (const a of ks) for (const z of ks) {
    if (z <= a) continue;
    let v = 0, kept = 0;
    for (let i = 0; i < w.length; i++) { const p = S[i]?.[a], q = S[i]?.[z]; if (p && q) { v += (w[i] * q) / p; kept += w[i]; } }
    if (kept > 0.5 && v / kept - 1 < (best?.loss ?? 0)) best = { start: m.dates[a], end: m.dates[z], loss: v / kept - 1 };
  }
  return best;
}

/** The worst stretch of a few weeks in a row, with the weights kept at their targets. */
export function worstRun(P: Panel | null, w: Vec, weeks = 4): { loss: number; end: string } | null {
  if (!P || P.rets[0].length < weeks) return null;
  const g = P.rets[0].map((_, k) => 1 + w.reduce((s, x, i) => s + x * P.rets[i][k], 0));
  let best = { loss: Infinity, end: '' };
  for (let k = weeks; k <= g.length; k++) { const v = g.slice(k - weeks, k).reduce((s, x) => s * x, 1) - 1; if (v < best.loss) best = { loss: v, end: P.dates[k] }; }
  return best;
}

/** The same before/after comparison for an invented shock: prices fall by `moves`, then regain `back` of the loss. */
export function rebound(w: Vec, moves: Vec, back: number, cost = 0) {
  const after = w.map((x, i) => x * (1 + moves[i])), v = after.reduce((s, x) => s + x, 0);
  const traded = v > 0 ? after.reduce((s, x, i) => s + Math.abs(x - w[i] * v), 0) / v : 0;
  const up = moves.map((m) => (m > -1 ? (1 + m * (1 - back)) / (1 + m) : 1));
  return { loss: v - 1, traded, drift: after.map((x) => (v > 0 ? x / v : 0)), hold: after.reduce((s, x, i) => s + x * up[i], 0) - 1, rebalanced: v * (1 - traded * cost) * w.reduce((s, x, i) => s + x * up[i], 0) - 1 };
}

/** Correlation over a trailing window. */
export function rollingCorrelation(a: Vec, b: Vec, n = WEEKS): Vec {
  return a.slice(n - 1).map((_, k) => { const x = a.slice(k, k + n), y = b.slice(k, k + n), mx = mean(x), my = mean(y); return x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / ((n - 1) * stdev(x) * stdev(y)); });
}
