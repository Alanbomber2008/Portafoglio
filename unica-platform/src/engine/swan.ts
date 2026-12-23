import { HOLDINGS, PILLARS } from '../data/portfolio';
import type { PillarId } from '../data/types';
import { pillarWeight, scalePillar, type Weights } from './portfolio';
import { tailProbability } from './risk';
import { SCENARIOS, type Shock } from './stress';

/** Multiplies a shock. No price can fall by more than 100%. */
export const scaleShock = (s: Shock, k: number): Shock => ({
  buckets: Object.fromEntries(Object.entries(s.buckets).map(([b, v]) => [b, Math.max(-100, +(v * k).toFixed(4))])) as Shock['buckets'],
  eurusd: Math.max(-60, +(s.eurusd * k).toFixed(4)),
});
export const swanName = (name: string, k: number) => (k === 1 ? name : `${name}, intensità ${String(k).replace('.', ',')}×`);
/** Reads back which preset a shock came from, and its size. Edited shocks have no preset. */
export function readSwan(shockName: string) {
  const m = /^(.*?)(?:, intensità ([\d,]+)×)?$/.exec(shockName);
  const preset = SCENARIOS.find((s) => s.name === m?.[1]) ?? null;
  return { preset, size: preset && m?.[2] ? Number(m[2].replace(',', '.')) : 1 };
}

/** Gain needed to get back to the starting value after a loss, both decimal. */
export const recovery = (loss: number) => (loss >= 1 ? Infinity : loss / (1 - loss));

/** Sets one pillar's share and scales the other four so the total stays at 100%. */
export function rebalancePillar(w: Weights, id: PillarId, target: number): Weights {
  const others = PILLARS.filter((p) => p.id !== id);
  const rest = others.reduce((s, p) => s + pillarWeight(w, p.id), 0);
  const base = others.reduce((s, p) => s + p.weight, 0);
  let next = scalePillar(w, id, target);
  for (const p of others) next = scalePillar(next, p.id, rest > 1e-9 ? (pillarWeight(w, p.id) * (100 - target)) / rest : (p.weight * (100 - target)) / base);
  return next;
}

/** Growth of 1 over the years that are kept. */
export const compound = (years: { value: number }[]) => years.reduce((g, y) => g * (1 + y.value / 100), 1);

/** One-year Black–Scholes put on 1 unit of the portfolio. All arguments decimal. */
export function putPrice(strike: number, vol: number, rate: number) {
  const d1 = (Math.log(1 / strike) + rate + (vol * vol) / 2) / vol;
  return strike * Math.exp(-rate) * tailProbability(-(d1 - vol), 'normal') - tailProbability(-d1, 'normal');
}
/** Portfolio return once a premium has been paid for `cover` puts per unit of capital. */
export function protectedReturn(r: number, cover: number, strike: number, vol: number, rate: number) {
  return (1 - cover * putPrice(strike, vol, rate)) * (1 + r) + cover * Math.max(0, strike - (1 + r)) - 1;
}

export const shortName = (id: string) => HOLDINGS.find((h) => h.id === id)!.name.replace(' (iShares)', '').replace(' (Invesco)', '').replace(' (ADR)', '').replace('EUR Inflation-Linked Govt', 'EUR Inflazione').replace('EUR Govt Bond', 'EUR Govt').replace(' Networks', '').replace(' Hathaway B', '').replace(' Electric', '');
