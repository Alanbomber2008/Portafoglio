import { HOLDINGS } from '../data/portfolio';
import type { Bucket } from '../data/types';
import { cholesky, cholSolve, type Mat } from './linalg';
import type { Weights } from './portfolio';

export const BUCKETS: { id: Bucket; label: string }[] = [
  { id: 'financials', label: 'Banche e assicurazioni' }, { id: 'utilities', label: 'Servizi di pubblica utilità' }, { id: 'electrification', label: 'Elettrificazione' },
  { id: 'defence', label: 'Difesa' }, { id: 'energy', label: 'Petrolio e gas' }, { id: 'healthcare', label: 'Sanità' }, { id: 'diversified', label: 'Berkshire' },
  { id: 'megacap', label: 'Piattaforme AI' }, { id: 'semis', label: 'Semiconduttori' }, { id: 'cyber', label: 'Cybersicurezza' },
  { id: 'gold', label: 'Oro' }, { id: 'silver', label: 'Argento' }, { id: 'copper', label: 'Rame' },
  { id: 'govt', label: 'Titoli di Stato brevi' }, { id: 'linkers', label: 'Obbligazioni indicizzate' },
];

/** Percent price move per bucket, plus the change in EUR/USD (positive means a weaker dollar). */
export interface Shock { buckets: Record<Bucket, number>; eurusd: number }
export interface StressScenario { id: string; name: string; story: string; shock: Shock; published?: string }

const order = BUCKETS.map((b) => b.id);
const mk = (v: number[], eurusd = 0): Shock => ({ buckets: Object.fromEntries(order.map((b, i) => [b, v[i]])) as Record<Bucket, number>, eurusd });
export const ZERO_SHOCK = mk(order.map(() => 0));

/**
 * Starting points for what-if analysis. The magnitudes are round, illustrative assumptions made for this
 * platform. They are not forecasts, not estimates from data, and not from the original deck.
 */
export const SCENARIOS: StressScenario[] = [
  //                                                                                                     fin  util elec def  oil  hlth brk  mega semi cyb  gold silv copp govt link
  { id: 'equity', name: 'Shock azionario globale', story: 'Le azioni scendono insieme; oro e obbligazioni brevi reggono.', shock: mk([-25, -15, -25, -15, -20, -12, -15, -25, -30, -28, 3, -10, -18, 1, 0]), published: 'aibubble' },
  { id: 'inflation', name: 'Shock di inflazione', story: 'I prezzi accelerano; energia e metalli salgono, la crescita a lunga duration soffre.', shock: mk([-5, -10, -10, -3, 12, -5, -4, -15, -15, -18, 8, 6, 8, -2, 2]), published: 'stag' },
  { id: 'rates', name: 'Rialzo dei tassi', story: 'I tassi salgono di circa 150 punti base.', shock: mk([2, -10, -8, -5, -3, -5, -3, -12, -14, -18, -6, -8, -5, -3, -10]), published: 'stag' },
  { id: 'recession', name: 'Recessione', story: 'Gli utili calano nei settori ciclici; petrolio e rame scendono.', shock: mk([-35, -18, -32, -15, -28, -12, -20, -28, -35, -30, 5, -15, -25, 2, 1]), published: 'recession' },
  { id: 'credit', name: 'Allargamento degli spread', story: 'Il costo del credito balza; banche e assicurazioni guidano la caduta.', shock: mk([-28, -12, -14, -8, -12, -6, -12, -12, -15, -16, 2, -6, -10, 1, -1]) },
  { id: 'liquidity', name: 'Shock di liquidità', story: 'Gli investitori vendono ciò che possono, oro compreso.', shock: mk([-22, -16, -20, -16, -20, -12, -14, -18, -22, -24, -8, -18, -16, -0.5, -4]) },
  { id: 'geopolitical', name: 'Crisi geopolitica', story: 'Energia, difesa e oro salgono; tutto il resto si indebolisce.', shock: mk([-15, -8, -12, 12, 15, -5, -6, -12, -22, 2, 12, 8, -5, 1, 1]) },
  { id: 'tech', name: 'Correzione tecnologica', story: 'AI e software cambiano prezzo mentre il resto del mercato arretra.', shock: mk([-6, -2, -12, -4, -4, -2, -4, -28, -35, -35, 2, -3, -6, 0.5, 0]), published: 'aibubble' },
  { id: 'severe', name: 'Grave crisi dei mercati', story: 'Perdite ovunque nello stesso momento: la diversificazione smette di aiutare.', shock: mk([-50, -35, -48, -35, -42, -28, -35, -45, -52, -50, -5, -30, -35, -1, -8]) },
  { id: 'usd', name: 'Dollaro più debole', story: 'EUR/USD sale del 10% e nient’altro si muove.', shock: mk(order.map(() => 0), 10), published: 'usd' },
];

export interface StressResult {
  /** Portfolio return, decimal. */
  total: number;
  rows: { id: string; move: number; contribution: number; before: number; after: number }[];
}

export function instrumentMoves(shock: Shock): Record<string, number> {
  const fx = 1 / (1 + shock.eurusd / 100);
  return Object.fromEntries(HOLDINGS.map((h) => [h.id, Math.max(-1, (1 + shock.buckets[h.bucket] / 100) * (h.usd ? fx : 1) - 1)]));
}

/** Applies price moves to the weights and works out what the allocation drifts to. */
export function applyMoves(w: Weights, moves: Record<string, number>): StressResult {
  const parts = HOLDINGS.map((h) => ({ id: h.id, move: moves[h.id] ?? 0, before: w[h.id] ?? 0 }));
  const total = parts.reduce((s, p) => s + (p.before / 100) * p.move, 0);
  return { total, rows: parts.map((p) => ({ ...p, contribution: (p.before / 100) * p.move, after: total > -1 ? (p.before * (1 + p.move)) / (1 + total) : 0 })) };
}
export const runStress = (w: Weights, shock: Shock) => applyMoves(w, instrumentMoves(shock));

/** Expected move of every other holding given shocks to some: Σ_ua Σ_aa⁻¹ s. Linear, so it understates crises. */
export function propagate(cov: Mat, shocks: Map<number, number>): number[] | null {
  const idx = [...shocks.keys()];
  if (!idx.length) return null;
  const l = cholesky(idx.map((i) => idx.map((j) => cov[i][j])));
  if (!l) return null;
  const x = cholSolve(l, idx.map((i) => shocks.get(i)!));
  return cov.map((row, i) => shocks.get(i) ?? Math.max(-1, idx.reduce((s, j, k) => s + row[j] * x[k], 0)));
}
