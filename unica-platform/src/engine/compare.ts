import type { Market } from '../data/market';
import { HOLDINGS, ORIGINAL_WEIGHTS, PILLARS } from '../data/portfolio';
import { frac } from '../utils/format';
import type { Vec } from './linalg';
import { CRISES, replay } from './market';
import { buildModel, type ModelInputs } from './model';
import { analyse, checkLimits, type Analysis, type Check, type Weights } from './portfolio';
import { runStress, type Shock } from './stress';
import { shortName } from './swan';

/** The parts of a configuration that change its figures. */
export interface Setup { weights: Weights; capital: number; volOverrides: Record<string, number>; muOverrides: Record<string, number> }
/** What every column shares: same risk basis, same prices, same shock. Differences then come from the portfolios only. */
export interface Ground { imported: ModelInputs['imported']; market: Market | null; shock: Shock; /** Fraction of each euro traded. */ cost: number }
export interface Measured {
  a: Analysis; capital: number;
  /** One row per pillar, decimal shares. */
  pillars: { id: string; capital: number; risk: number }[];
  /** Return under the active shock, and in the fall of 2020 at real prices (null when the prices do not cover it). */
  shock: number; covid: number | null;
  limits: Check[];
  /** One way: half of purchases plus sales needed to get there from the original. */
  turnover: number;
}

/** Adds up a row of 24 figures over the holdings that match. */
export const over = (v: Vec, test: (h: (typeof HOLDINGS)[number]) => boolean) => HOLDINGS.reduce((s, h, i) => s + (test(h) ? v[i] : 0), 0);

/** One contribution to a result, and what it is made of. */
export interface Step { id: string; name: string; color: string; value: number; /** Shown before the figure, such as the price change behind it. */ note?: string; items?: Step[] }
/** Loss by pillar, each with its holdings, deepest first. `moves` is null for a holding that did not trade yet. */
export function lossSteps(w: number[], moves: (number | null)[]): Step[] {
  const part = w.map((x, i) => x * (moves[i] ?? 0));
  return PILLARS.map((x) => {
    const items = HOLDINGS.flatMap((h, i) => (h.pillar === x.id && w[i] > 0 && moves[i] !== null ? [{ id: h.id, name: shortName(h.id), color: x.color, value: part[i], note: frac(moves[i], 0, true) }] : [])).sort((a, b) => a.value - b.value);
    return { id: x.id as string, name: x.name, color: x.color, value: items.reduce((s, q) => s + q.value, 0), items };
  }).sort((a, b) => a.value - b.value);
}

export function measure(s: Setup, g: Ground): Measured | { error: string } {
  const { model, error } = buildModel({ volOverrides: s.volOverrides, muOverrides: s.muOverrides, imported: g.imported });
  if (!model) return { error };
  const a = analyse(s.weights, model);
  if (!a) return { error: 'I pesi non sommano a 100%.' };
  return {
    a, capital: s.capital, limits: checkLimits(s.weights, a.risk.vol),
    pillars: PILLARS.map((p) => ({ id: p.id, capital: over(a.w, (h) => h.pillar === p.id), risk: over(a.risk.share, (h) => h.pillar === p.id) })),
    shock: runStress(s.weights, g.shock).total, covid: g.market ? replay(g.market, CRISES[0], a.w, g.cost)?.loss ?? null : null,
    turnover: HOLDINGS.reduce((t, h) => t + Math.abs(s.weights[h.id] - ORIGINAL_WEIGHTS[h.id]), 0) / 200,
  };
}
/** The same crisis with the market in place of the chosen shares, and with those shares alone: how much was due to defences, how much to a choice of shares made today. */
export function plainer(r: { moves: (number | null)[]; bench: number }, w: number[]) {
  let blend = 0, shares = 0, held = 0;
  HOLDINGS.forEach((h, i) => { const x = r.moves[i]; if (h.assetClass !== 'Equity') blend += w[i] * (x ?? 0); else { blend += w[i] * r.bench; if (x !== null) { shares += w[i] * x; held += w[i]; } } });
  return { blend, shares: held ? shares / held : null };
}
