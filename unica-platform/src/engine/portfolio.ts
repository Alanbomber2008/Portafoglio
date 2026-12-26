import { pct } from '../utils/format';
import { HOLDINGS, LIMITS, PUBLISHED } from '../data/portfolio';
import type { AssetClass, Holding, PillarId } from '../data/types';
import { dot, sum, type Vec } from './linalg';
import { toVec, type RiskModel } from './model';
import { decompose, diversificationRatio, hhi, type RiskResult } from './risk';
import { yearLoss } from './year';

export type Weights = Record<string, number>;
/** Weights are percent; this is the tolerance for “adds up to 100%”. */
export const TOLERANCE = 0.005;

export const totalWeight = (w: Weights) => sum(HOLDINGS.map((h) => w[h.id] ?? 0));
export const isReconciled = (w: Weights) => Math.abs(totalWeight(w) - 100) <= TOLERANCE;
/** Picks out part of the portfolio: a pillar, an asset class, one holding. */
export type Group = (h: Holding) => boolean;
export const groupWeight = (w: Weights, g: Group) => sum(HOLDINGS.filter(g).map((h) => w[h.id] ?? 0));
export const pillarWeight = (w: Weights, p: PillarId) => groupWeight(w, (h) => h.pillar === p);
export const classWeight = (w: Weights, c: AssetClass) => groupWeight(w, (h) => h.assetClass === c);
export const sameWeights = (a: Weights, b: Weights) => HOLDINGS.every((h) => Math.abs((a[h.id] ?? 0) - (b[h.id] ?? 0)) < 1e-9);

/** Scales every weight so the total is 100%. Null when there is nothing to scale. */
export function normalise(w: Weights): Weights | null {
  const t = totalWeight(w);
  if (!(t > 0)) return null;
  return Object.fromEntries(HOLDINGS.map((h) => [h.id, ((w[h.id] ?? 0) * 100) / t]));
}

/** Changes the total of a group, scaling its holdings in proportion. From zero they come back in their original proportions. */
export function scaleGroup(w: Weights, g: Group, target: number): Weights {
  const members = HOLDINGS.filter(g), now = groupWeight(w, g), base = sum(members.map((h) => h.weight)), next = { ...w };
  for (const m of members) next[m.id] = now > 1e-9 ? (w[m.id] * target) / now : (m.weight * target) / base;
  return next;
}
export const scalePillar = (w: Weights, p: PillarId, target: number) => scaleGroup(w, (h) => h.pillar === p, target);

export interface Analysis {
  w: Vec;
  total: number;
  reconciled: boolean;
  ret: number;
  risk: RiskResult;
  sharpe: number;
  var95: number;
  cvar95: number;
  hhi: number;
  effective: number;
  top5: number;
  largest: { id: string; weight: number };
  diversification: number;
}

/** Everything that follows from weights plus a risk model. Null unless the weights add up to 100%. */
export function analyse(weights: Weights, m: RiskModel): Analysis | null {
  if (!isReconciled(weights) || HOLDINGS.some((h) => !((weights[h.id] ?? 0) >= 0))) return null;
  const w = toVec(weights);
  const risk = decompose(w, m.cov);
  const ret = dot(w, m.mu);
  // Worked out by whoever reads it, once: a year of independent weeks is too long a sum to redo at every step of a slider.
  let known: ReturnType<typeof yearLoss> | null = null;
  const tail = () => (known ??= yearLoss(ret, risk.vol, 95, 't5'));
  const sorted = HOLDINGS.map((h) => ({ id: h.id, weight: weights[h.id] ?? 0 })).sort((a, b) => b.weight - a.weight);
  const conc = hhi(w);
  return {
    w, risk, ret, total: totalWeight(weights), reconciled: true,
    sharpe: (ret - PUBLISHED.riskFree / 100) / risk.vol,
    get var95() { return tail().var; }, get cvar95() { return tail().cvar; },
    hhi: conc, effective: 1 / conc,
    top5: sum(sorted.slice(0, 5).map((x) => x.weight)),
    largest: sorted[0],
    diversification: diversificationRatio(w, m.vols, risk.vol),
  };
}

export interface Check { id: string; label: string; ok: boolean; detail: string; /** Percent. `lo` is null for a plain ceiling. */ value: number | null; lo: number | null; hi: number; /** Distance from the nearest limit, percentage points; negative when it is broken. */ room: number | null }
const f = pct;

/** The mandate limits, applied to any set of weights. */
export function checkLimits(w: Weights, vol: number | null): Check[] {
  const band = (c: AssetClass, label: string): Check => {
    const x = classWeight(w, c);
    const [lo, hi] = LIMITS[c];
    return { id: c, label: `${label} ${lo}–${hi}%`, ok: x >= lo - TOLERANCE && x <= hi + TOLERANCE, detail: f(x), value: x, lo, hi, room: Math.min(x - lo, hi - x) };
  };
  const stock = HOLDINGS.filter((h) => h.assetClass === 'Equity').reduce((a, h) => ((w[h.id] ?? 0) > (w[a.id] ?? 0) ? h : a));
  const theme = Math.max(pillarWeight(w, 'ai'), pillarWeight(w, 'pqs'));
  const upTo = (id: string, label: string, x: number | null, hi: number, detail: string): Check => ({ id, label: `${label} fino al ${hi}%`, ok: x !== null && x <= hi + TOLERANCE, detail, value: x, lo: null, hi, room: x === null ? null : hi - x });
  const top = w[stock.id] ?? 0;
  return [
    upTo('vol', 'Volatilità', vol === null ? null : vol * 100, LIMITS.vol, vol === null ? 'Non calcolabile' : f(vol * 100)),
    upTo('stock', 'Singola azione', top, LIMITS.stock, `${stock.name} ${f(top)}`),
    upTo('theme', 'AI o Post-Quantum', theme, LIMITS.theme, `Massimo ${f(theme)}`),
    band('Equity', 'Azioni'), band('Bond', 'Obbligazioni'), band('Commodity', 'Materie prime'),
  ];
}
