import { cholesky, cholSolve, dot, matVec, quad, type Mat, type Vec } from '../engine/linalg';

export interface Row { a: Vec; lo: number; hi: number }
export interface Problem { cov: Mat; mu: Vec; rf: number; lo: Vec; hi: Vec; groups: Row[] }
export type Objective =
  | { type: 'minVol' }
  | { type: 'maxSharpe' }
  | { type: 'targetReturn'; value: number }
  | { type: 'volCap'; value: number }
  | { type: 'riskAversion'; value: number };
export interface Point { w: Vec; ret: number; vol: number }
export type Outcome = { ok: true; best: Point; frontier: Point[] } | { ok: false; reason: string };

/**
 * minimise ½xᵀPx − qᵀx  subject to  lo ≤ Ax ≤ hi, by operator splitting (ADMM).
 * Returns null when no point satisfies the constraints.
 */
function solveQP(P: Mat, q: Vec, rowsIn: Row[]): Vec | null {
  const n = q.length;
  const rows = rowsIn.map((r) => {
    const k = 1 / Math.sqrt(dot(r.a, r.a) || 1);
    return { a: r.a.map((x) => x * k), lo: r.lo * k, hi: r.hi * k };
  });
  if (rows.some((r) => r.lo > r.hi + 1e-12)) return null;
  const m = rows.length;
  const sigma = 1e-7;
  let base = 1;
  let x: Vec = new Array(n).fill(1 / n);
  let z = rows.map((r) => dot(r.a, x));
  let y: Vec = new Array(m).fill(0);
  const rho = () => rows.map((r) => (r.hi - r.lo < 1e-9 ? base * 1000 : base));
  let rh = rho();
  const factor = () => cholesky(P.map((row, i) => row.map((p, j) => p + (i === j ? sigma : 0) + rows.reduce((s, r, k) => s + rh[k] * r.a[i] * r.a[j], 0))));
  let L = factor();
  for (let it = 1; it <= 12000; it++) {
    if (!L) return null;
    const rhs = q.map((qi, i) => qi + sigma * x[i] + rows.reduce((s, r, k) => s + r.a[i] * (rh[k] * z[k] - y[k]), 0));
    x = cholSolve(L, rhs);
    const ax = rows.map((r) => dot(r.a, x));
    const zNew = ax.map((v, k) => Math.min(rows[k].hi, Math.max(rows[k].lo, v + y[k] / rh[k])));
    y = y.map((v, k) => v + rh[k] * (ax[k] - zNew[k]));
    z = zNew;
    if (it % 25) continue;
    const prim = Math.max(...ax.map((v, k) => Math.abs(v - z[k])));
    const px = matVec(P, x);
    const dual = Math.max(...px.map((p, i) => Math.abs(p - q[i] + rows.reduce((s, r, k) => s + r.a[i] * y[k], 0))));
    if (prim < 1e-7 && dual < 1e-6) return x;
    if (it % 200 === 0) {
      // Rebalance the penalty when one residual lags the other.
      const ratio = Math.sqrt(prim / 1e-7 / Math.max(dual / 1e-6, 1e-12));
      if (ratio > 5 || ratio < 0.2) {
        base = Math.min(1e5, Math.max(1e-5, base * Math.min(100, Math.max(0.01, ratio))));
        rh = rho();
        L = factor();
      }
    }
  }
  const worst = Math.max(...rows.map((r) => { const v = dot(r.a, x); return Math.max(r.lo - v, v - r.hi); }));
  return worst < 1e-4 ? x : null;
}

export function optimise(p: Problem, objective: Objective, points = 24): Outcome {
  const n = p.mu.length;
  if (!cholesky(p.cov)) return { ok: false, reason: 'The covariance matrix is not usable, so no portfolio is shown.' };
  if (p.mu.some((x) => !Number.isFinite(x))) return { ok: false, reason: 'Some expected returns are missing, so no portfolio is shown.' };
  if (p.lo.some((l, i) => !(l >= 0) || !(p.hi[i] >= l))) return { ok: false, reason: 'A minimum weight is above its maximum. Adjust the holding limits.' };

  const scale = 1 / Math.max(...p.cov.map((r, i) => r[i]));
  const P = p.cov.map((r) => r.map((x) => x * scale));
  const unit = (i: number) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0));
  const rows: Row[] = [{ a: new Array(n).fill(1), lo: 1, hi: 1 }, ...p.lo.map((lo, i) => ({ a: unit(i), lo, hi: p.hi[i] })), ...p.groups];
  const zero = new Array(n).fill(0);
  const clean = (x: Vec): Vec => {
    const c = x.map((v, i) => Math.min(p.hi[i], Math.max(p.lo[i], Math.abs(v) < 1e-6 ? 0 : v)));
    const s = c.reduce((a, b) => a + b, 0);
    return c.map((v) => v / s);
  };
  const point = (x: Vec): Point => { const w = clean(x); return { w, ret: dot(w, p.mu), vol: Math.sqrt(quad(p.cov, w)) }; };
  const infeasible = { ok: false as const, reason: 'No portfolio satisfies all of these limits together. Loosen one of them and run again.' };

  const minX = solveQP(P, zero, rows);
  if (!minX) return infeasible;
  const lowest = point(minX);
  // A nearly linear problem finds the highest reachable return.
  const topX = solveQP(P.map((r) => r.map((v) => v * 1e-3)), p.mu.map((m) => m * 10), rows);
  const highest = topX ? point(topX) : lowest;
  const atReturn = (target: number): Point | null => {
    const x = solveQP(P, zero, [...rows, { a: p.mu, lo: target, hi: 10 }]);
    return x && point(x);
  };

  const frontier: Point[] = [lowest];
  const span = highest.ret - lowest.ret;
  if (span > 1e-5) {
    for (let k = 1; k < points; k++) { const q = atReturn(lowest.ret + (span * 0.999 * k) / (points - 1)); if (q) frontier.push(q); }
  }
  const done = (best: Point | null): Outcome => (best ? { ok: true, best, frontier } : infeasible);
  const sharpe = (q: Point) => (q.ret - p.rf) / q.vol;

  switch (objective.type) {
    case 'minVol': return done(lowest);
    case 'targetReturn':
      if (objective.value > highest.ret + 1e-6) return { ok: false, reason: `The highest return these limits allow is ${(highest.ret * 100).toFixed(1)}%. Lower the target or loosen a limit.` };
      return done(objective.value <= lowest.ret ? lowest : atReturn(objective.value));
    case 'riskAversion': {
      const x = solveQP(P, p.mu.map((m) => (m * scale) / objective.value), rows);
      return done(x && point(x));
    }
    case 'volCap': {
      if (lowest.vol > objective.value + 1e-6) return { ok: false, reason: `The lowest volatility these limits allow is ${(lowest.vol * 100).toFixed(1)}%. Raise the ceiling or loosen a limit.` };
      if (highest.vol <= objective.value) return done(highest);
      let lo = lowest.ret, hi = highest.ret, best = lowest;
      for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; const q = atReturn(mid); if (q && q.vol <= objective.value) { best = q; lo = mid; } else hi = mid; }
      return done(best);
    }
    case 'maxSharpe': {
      if (highest.ret <= p.rf) return { ok: false, reason: 'No allowed portfolio is expected to beat the risk-free rate, so a maximum Sharpe ratio has no meaning here.' };
      let k = frontier.reduce((b, q, i) => (sharpe(q) > sharpe(frontier[b]) ? i : b), 0);
      let lo = frontier[Math.max(0, k - 1)].ret, hi = frontier[Math.min(frontier.length - 1, k + 1)].ret, best = frontier[k];
      for (k = 0; k < 14; k++) {
        const a = atReturn(lo + (hi - lo) * 0.382), b = atReturn(lo + (hi - lo) * 0.618);
        if (!a || !b) break;
        if (sharpe(a) > sharpe(b)) hi = b.ret; else lo = a.ret;
        for (const q of [a, b]) if (sharpe(q) > sharpe(best)) best = q;
      }
      return done(best);
    }
  }
}
