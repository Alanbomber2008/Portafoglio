export type Vec = number[];
export type Mat = number[][];

export const dot = (a: Vec, b: Vec) => a.reduce((s, x, i) => s + x * b[i], 0);
export const matVec = (m: Mat, v: Vec): Vec => m.map((r) => dot(r, v));
/** wᵀ M w */
export const quad = (m: Mat, w: Vec) => dot(w, matVec(m, w));
export const sum = (v: Vec) => v.reduce((a, b) => a + b, 0);

/** Lower Cholesky factor, or null when the matrix is not positive definite. */
export function cholesky(a: Mat): Mat | null {
  const n = a.length;
  const l: Mat = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++)
    for (let j = 0; j <= i; j++) {
      let s = a[i][j];
      for (let k = 0; k < j; k++) s -= l[i][k] * l[j][k];
      if (i === j) {
        if (!(s > 1e-14)) return null;
        l[i][i] = Math.sqrt(s);
      } else l[i][j] = s / l[j][j];
    }
  return l;
}

export function cholSolve(l: Mat, b: Vec): Vec {
  const n = l.length;
  const y = b.slice();
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) y[i] -= l[i][k] * y[k];
    y[i] /= l[i][i];
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) y[i] -= l[k][i] * y[k];
    y[i] /= l[i][i];
  }
  return y;
}

export const covFrom = (corr: Mat, vols: Vec): Mat => corr.map((r, i) => r.map((c, j) => c * vols[i] * vols[j]));
export const corrFrom = (cov: Mat): Mat => cov.map((r, i) => r.map((c, j) => c / Math.sqrt(cov[i][i] * cov[j][j])));

/** Eigenvalues of a symmetric matrix, ascending, by cyclic Jacobi rotations. */
export function eigenvalues(m: Mat): Vec {
  const a = m.map((r) => r.slice()), n = a.length;
  const scale = Math.max(...a.map((r, i) => Math.abs(r[i])), 1e-300);
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      off = Math.max(off, Math.abs(a[p][q]));
      if (Math.abs(a[p][q]) < 1e-15 * scale) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = (th < 0 ? -1 : 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
      for (let k = 0; k < n; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
    }
    if (off < 1e-13 * scale) break;
  }
  return a.map((r, i) => r[i]).sort((x, y) => x - y);
}
