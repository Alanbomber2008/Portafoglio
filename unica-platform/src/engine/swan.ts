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

/** The same for one holding: the other 23 keep their proportions and give or take the difference. */
export function rebalanceHolding(w: Weights, id: string, target: number): Weights {
  const others = HOLDINGS.filter((h) => h.id !== id), rest = others.reduce((s, h) => s + (w[h.id] ?? 0), 0), base = others.reduce((s, h) => s + h.weight, 0);
  return { ...Object.fromEntries(others.map((h) => [h.id, ((rest > 1e-9 ? w[h.id] ?? 0 : h.weight) * (100 - target)) / (rest > 1e-9 ? rest : base)])), [id]: target };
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

/** Evenly spaced quantiles of a Student-t with 5 degrees of freedom and unit variance. Worked out on first use. */
let grid: Float64Array | null = null;
function t5Grid(n = 4000): Float64Array {
  if (grid) return grid;
  grid = new Float64Array(n);
  for (let k = 0; k < n / 2; k++) {
    const p = (k + 0.5) / n;
    let lo = -60, hi = 0;
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (tailProbability(m, 't5') < p) lo = m; else hi = m; }
    grid[k] = lo; grid[n - 1 - k] = -lo;
  }
  return grid;
}
/**
 * Mean, VaR and CVaR of a year whose return goes through `f`, such as a put. The loss of the average bad year is not
 * the average of the losses: the whole distribution has to be transformed and ranked again. No year loses more than all.
 */
export function yearThrough(mu: number, vol: number, f: (r: number) => number) {
  const y = t5Grid().map((z) => f(Math.max(-1, mu + vol * z))).sort(), tail = y.length / 20;
  return { mean: y.reduce((s, x) => s + x, 0) / y.length, var95: y[tail], cvar95: y.subarray(0, tail).reduce((s, x) => s + x, 0) / tail };
}

/** The put experiment as the page describes it: everything in percent. */
export interface Put { cover: number; strike: number; iv: number; rate: number }
/** The put experiment in one place. Below `even` it pays; above, its premium is lost. */
export function hedge(x: Put, ret: number, vol: number) {
  const c = x.cover / 100, k = x.strike / 100, iv = x.iv / 100, rf = x.rate / 100, one = putPrice(k, iv, rf), f = (r: number) => protectedReturn(r, c, k, iv, rf);
  return { cost: c * one, f, even: k / (1 + one) - 1, with: yearThrough(ret, vol, f), without: yearThrough(ret, vol, (r) => r) };
}

/** Growth of 1 when the best (or the worst) weeks are left out, one more each time. */
export function withoutExtremes(rets: number[], upTo: number) {
  const s = [...rets].sort((a, b) => a - b), all = s.reduce((g, r) => g * (1 + r), 1);
  const drop = (list: number[]) => { let g = all; return [all, ...list.slice(0, upTo).map((r) => (g /= 1 + r))]; };
  return { best: drop([...s].reverse()), worst: drop(s) };
}

export const shortName = (id: string) => HOLDINGS.find((h) => h.id === id)!.name.replace(' (iShares)', '').replace(' (Invesco)', '').replace(' (ADR)', '').replace('EUR Inflation-Linked Govt', 'EUR Inflazione').replace('EUR Govt Bond', 'EUR Govt').replace(' Networks', '').replace(' Hathaway B', '').replace(' Electric', '');
