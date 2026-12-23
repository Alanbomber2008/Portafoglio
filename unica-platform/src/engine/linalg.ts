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
