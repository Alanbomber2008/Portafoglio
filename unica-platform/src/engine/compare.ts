import type { Market } from '../data/market';
import { HOLDINGS, ORIGINAL_WEIGHTS, PILLARS } from '../data/portfolio';
import type { Vec } from './linalg';
import { CRISES, replay } from './market';
import { buildModel, type ModelInputs } from './model';
import { analyse, checkLimits, type Analysis, type Check, type Weights } from './portfolio';
import { runStress, type Shock } from './stress';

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
