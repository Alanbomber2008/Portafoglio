import { IDS } from '../engine/model';
import type { Mat, Vec } from '../engine/linalg';
import { quantile } from '../simulations/montecarlo';

/** A user-supplied price table. Dates are ISO; prices[k] is aligned with dates. Never interpolated. */
export interface PriceTable { name: string; dates: string[]; prices: Record<string, number[]>; benchmark: number[] | null; periodsPerYear: number }

export const BENCHMARK = 'benchmark';
export const csvTemplate = () => ['date', ...IDS, BENCHMARK].join(';') + '\n';

/** Columns of a CSV as written: a missing or invalid price is null, never a guess. */
export interface RawPrices { ids: string[]; rows: { d: string; v: (number | null)[] }[]; /** Cells that hold something other than a positive number. */ invalid: number }
export function readPrices(text: string): RawPrices | { error: string } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { error: 'Il file non contiene righe di dati.' };
  const sep = lines[0].includes(';') ? ';' : ',';
  const cells = (l: string) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
  const head = cells(lines[0]).map((c) => c.toLowerCase());
  if (head[0] !== 'date') return { error: 'La prima colonna deve chiamarsi “date”.' };
  const known = head.map((c, i) => ({ c, i })).filter(({ c }) => c === BENCHMARK || IDS.includes(c));
  if (new Set(known.map((k) => k.c)).size !== known.length) return { error: 'Un nome di colonna compare due volte.' };
  if (known.filter((k) => k.c !== BENCHMARK).length < 2) return { error: 'Almeno due colonne devono avere i nomi degli strumenti usati nel modello.' };
  let invalid = 0;
  // With semicolons, a comma is the decimal separator.
  const num = (s: string | undefined) => { if (!s) return null; const x = Number(sep === ';' ? s.replace(',', '.') : s); if (x > 0 && Number.isFinite(x)) return x; invalid++; return null; };
  const rows: RawPrices['rows'] = [];
  for (const l of lines.slice(1)) {
    const c = cells(l);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c[0]) || Number.isNaN(Date.parse(c[0]))) return { error: `“${c[0].slice(0, 20)}” non è una data nel formato 2026-12-31.` };
    rows.push({ d: c[0], v: known.map(({ i }) => num(c[i])) });
  }
  rows.sort((a, b) => (a.d < b.d ? -1 : 1));
  if (rows.some((r, i) => i && r.d === rows[i - 1].d)) return { error: 'Una data compare due volte.' };
  return { ids: known.map((k) => k.c), rows, invalid };
}

/** Reads `date,<holding id>,…,benchmark`. Rows with any missing price are dropped, not filled. */
export function parsePrices(text: string, name: string): { table: PriceTable; notes: string[] } | { error: string } {
  const raw = readPrices(text);
  if ('error' in raw) return raw;
  const rows = raw.rows.filter((r) => r.v.every((x) => x !== null)) as { d: string; v: number[] }[], dropped = raw.rows.length - rows.length;
  if (rows.length < 13) return { error: `Solo ${rows.length} righe complete. Ne servono almeno 13.` };
  const gaps = rows.slice(1).map((r, i) => (Date.parse(r.d) - Date.parse(rows[i].d)) / 864e5).sort((a, b) => a - b);
  const gap = quantile(gaps, 0.5);
  const periodsPerYear = gap <= 4 ? 252 : gap <= 10 ? 52 : gap <= 45 ? 12 : gap <= 120 ? 4 : 1;
  const prices: Record<string, number[]> = {};
  let benchmark: number[] | null = null;
  raw.ids.forEach((c, k) => { const col = rows.map((r) => r.v[k]); if (c === BENCHMARK) benchmark = col; else prices[c] = col; });
  const notes: string[] = [];
  if (dropped) notes.push(`Righe escluse perché con un prezzo mancante o non valido: ${dropped}.`);
  const missing = IDS.filter((id) => !prices[id]);
  if (missing.length) notes.push(`Strumenti senza colonna: ${missing.length} su ${IDS.length}. Il modello di rischio del portafoglio resta quindi sulla base attuale.`);
  return { table: { name, dates: rows.map((r) => r.d), prices, benchmark, periodsPerYear }, notes };
}

export const toReturns = (p: number[]): Vec => p.slice(1).map((x, i) => x / p[i] - 1);
export const mean = (v: Vec) => v.reduce((a, b) => a + b, 0) / v.length;
export const stdev = (v: Vec) => { const m = mean(v); return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)); };

export function drawdowns(ret: Vec): { path: Vec; max: number } {
  let v = 1, peak = 1;
  const path = [0, ...ret.map((r) => { v *= 1 + r; peak = Math.max(peak, v); return v / peak - 1; })];
  return { path, max: Math.min(...path) };
}

export interface Episode { /** Positions along the path: last peak, lowest point, first return to the peak (null while still below). */ from: number; low: number; to: number | null; /** Signed. */ depth: number }
/** Every fall below a previous peak, deepest first. A peak is matched again only when the value reaches it. */
export function episodes(path: Vec): Episode[] {
  const out: Episode[] = [];
  let peak = 0, low = 0;
  for (let k = 1; k <= path.length; k++) {
    if (k === path.length || path[k] >= path[peak]) {
      if (low > peak) out.push({ from: peak, low, to: k < path.length ? k : null, depth: path[low] / path[peak] - 1 });
      peak = low = k;
    } else if (path[k] < path[low] || low === peak) low = k;
  }
  return out.sort((a, b) => a.depth - b.depth);
}

/** Loss at the given confidence from observed returns, as positive fractions. */
export function historicalVar(ret: Vec, conf: number) {
  const s = [...ret].sort((a, b) => a - b);
  const q = quantile(s, 1 - conf / 100);
  const tail = s.filter((x) => x <= q);
  return { var: Math.max(0, -q), cvar: Math.max(0, -mean(tail)) };
}

const demean = (rets: Mat): Mat => rets.map((r) => { const m = mean(r); return r.map((x) => x - m); });

/** Ledoit–Wolf (2004) shrinkage towards a scaled identity. `rets` is one row per asset. */
export function ledoitWolf(rets: Mat): { cov: Mat; shrinkage: number } {
  const x = demean(rets);
  const p = x.length, n = x[0].length;
  const s = x.map((a) => x.map((b) => a.reduce((t, v, k) => t + v * b[k], 0) / n));
  const mu = s.reduce((t, r, i) => t + r[i], 0) / p;
  let d2 = 0;
  for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) d2 += (s[i][j] - (i === j ? mu : 0)) ** 2;
  let b2 = 0;
  for (let k = 0; k < n; k++) for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) b2 += (x[i][k] * x[j][k] - s[i][j]) ** 2;
  b2 = Math.min(b2 / (n * n), d2);
  const g = d2 > 0 ? b2 / d2 : 0;
  return { shrinkage: g, cov: s.map((r, i) => r.map((v, j) => (1 - g) * v + (i === j ? g * mu : 0))) };
}

export function ewma(rets: Mat, lambda = 0.97): Mat {
  const x = demean(rets);
  const n = x[0].length;
  const wts = Array.from({ length: n }, (_, k) => lambda ** (n - 1 - k));
  const t = wts.reduce((a, b) => a + b, 0);
  return x.map((a) => x.map((b) => a.reduce((s, v, k) => s + wts[k] * v * b[k], 0) / t));
}

/** Portfolio returns with weights reset every period. Null when a held instrument has no prices. */
export function portfolioReturns(t: PriceTable, w: Record<string, number>): Vec | null {
  const held = IDS.filter((id) => (w[id] ?? 0) > 0);
  if (!held.length || held.some((id) => !t.prices[id])) return null;
  const rets = held.map((id) => toReturns(t.prices[id]));
  return rets[0].map((_, k) => held.reduce((s, id, i) => s + (w[id] / 100) * rets[i][k], 0));
}

/**
 * `annual` is the compound yearly return, the one an investor earns. Sharpe and Sortino use the average return
 * times the periods in a year, as in Sharpe (1994) and like the information ratio below: mixing the two would
 * make ratios of the same portfolio incomparable.
 */
export function summary(ret: Vec, ppy: number, rf: number) {
  const growth = ret.reduce((v, r) => v * (1 + r), 1);
  const years = ret.length / ppy;
  const annual = growth ** (1 / years) - 1, excess = mean(ret) * ppy - rf;
  const vol = stdev(ret) * Math.sqrt(ppy);
  const down = Math.sqrt(ret.reduce((s, r) => s + Math.min(0, r - rf / ppy) ** 2, 0) / ret.length) * Math.sqrt(ppy);
  const dd = drawdowns(ret);
  return { cumulative: growth - 1, annual, vol, sharpe: vol ? excess / vol : NaN, sortino: down ? excess / down : NaN, calmar: dd.max ? annual / -dd.max : NaN, maxDD: dd.max, years, var95: historicalVar(ret, 95), var99: historicalVar(ret, 99) };
}

export function versus(ret: Vec, bench: Vec, ppy: number) {
  const a = mean(ret), b = mean(bench);
  const cov = ret.reduce((s, r, i) => s + (r - a) * (bench[i] - b), 0) / (ret.length - 1);
  const active = ret.map((r, i) => r - bench[i]);
  const te = stdev(active) * Math.sqrt(ppy);
  return { beta: cov / stdev(bench) ** 2, correlation: cov / (stdev(ret) * stdev(bench)), trackingError: te, information: te ? (mean(active) * ppy) / te : NaN };
}

/** Compounded return per calendar month; only for months inside the data. */
export function monthly(dates: string[], ret: Vec): { month: string; value: number }[] {
  const m = new Map<string, number>();
  ret.forEach((r, i) => { const k = dates[i + 1].slice(0, 7); m.set(k, (m.get(k) ?? 1) * (1 + r)); });
  return [...m].map(([month, v]) => ({ month, value: v - 1 }));
}

/** Annualised return and volatility over a trailing window. */
export function rolling(dates: string[], ret: Vec, window: number, ppy: number) {
  return ret.slice(window - 1).map((_, k) => {
    const s = ret.slice(k, k + window);
    return { date: dates[k + window], ret: s.reduce((v, r) => v * (1 + r), 1) ** (ppy / window) - 1, vol: stdev(s) * Math.sqrt(ppy) };
  });
}
