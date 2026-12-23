import { SOURCE_CORRELATION } from '../data/correlation';
import { HOLDINGS, ORIGINAL_WEIGHTS, PILLARS, PUBLISHED } from '../data/portfolio';
import type { Kind } from '../data/types';
import { cholesky, covFrom, matVec, type Mat, type Vec } from './linalg';
import { decompose } from './risk';

export const IDS = HOLDINGS.map((h) => h.id);
export const toVec = (w: Record<string, number>): Vec => IDS.map((id) => (w[id] ?? 0) / 100);
export const ORIGINAL_VEC = toVec(ORIGINAL_WEIGHTS);

export interface RiskModel {
  /** Annualised, decimal, in the order of IDS. */
  vols: Vec;
  corr: Mat;
  cov: Mat;
  mu: Vec;
  basis: 'calibrated' | 'imported';
  /** Holdings whose volatility / return the user replaced. */
  userVol: string[];
  userMu: string[];
  kind: Kind;
  label: string;
}

/** Calibration groups: the five pillars, with Thales alone because its own risk share is published. */
const groupOf = (i: number) => (HOLDINGS[i].id === 'thales' ? 'thales' : HOLDINGS[i].pillar);

/**
 * Finds one volatility per group so that, with the published correlations and weights, the portfolio
 * reproduces the published 15.0% volatility and every published risk share. Six unknowns, six targets.
 * This is not a measurement of any single instrument.
 */
export function calibrateVols(): Vec {
  const targets: Record<string, number> = Object.fromEntries(PILLARS.map((p) => [p.id, p.riskShare]));
  const total = PILLARS.reduce((s, p) => s + p.riskShare, 0);
  for (const k of Object.keys(targets)) targets[k] /= total;
  targets.thales = PUBLISHED.thalesRiskShare / 100;
  targets.pqs -= targets.thales;

  const vol: Record<string, number> = Object.fromEntries(Object.keys(targets).map((k) => [k, 0.2]));
  const goal = PUBLISHED.expectedVol / 100;
  for (let it = 0; it < 4000; it++) {
    const vols = IDS.map((_, i) => vol[groupOf(i)]);
    const r = decompose(ORIGINAL_VEC, covFrom(SOURCE_CORRELATION, vols));
    const got: Record<string, number> = {};
    r.share.forEach((s, i) => (got[groupOf(i)] = (got[groupOf(i)] ?? 0) + s));
    let err = Math.abs(r.vol - goal);
    for (const k of Object.keys(vol)) {
      err = Math.max(err, Math.abs(got[k] - targets[k]));
      vol[k] *= (targets[k] / got[k]) ** 0.3 * (goal / r.vol);
    }
    if (err < 1e-10) break;
  }
  return IDS.map((_, i) => vol[groupOf(i)]);
}

export const CALIBRATED_VOLS = calibrateVols();

/**
 * Reverse optimisation: the expected returns under which the original portfolio is the best trade-off,
 * scaled so the original returns the published 8.3%. μ = rf + (R − rf) · Σw₀ ÷ (w₀ᵀΣw₀)
 */
export function impliedReturns(cov: Mat): Vec {
  const sw = matVec(cov, ORIGINAL_VEC);
  const variance = ORIGINAL_VEC.reduce((s, w, i) => s + w * sw[i], 0);
  const rf = PUBLISHED.riskFree / 100;
  return sw.map((x) => rf + ((PUBLISHED.expectedReturn / 100 - rf) * x) / variance);
}

export interface ModelInputs {
  volOverrides: Record<string, number>;
  muOverrides: Record<string, number>;
  imported?: { cov: Mat; corr: Mat; vols: Vec; label?: string } | null;
}

/** Builds the model in use, or returns the reason it cannot be used. */
export function buildModel(inp: ModelInputs): { model: RiskModel; error: null } | { model: null; error: string } {
  const base = inp.imported ? inp.imported.vols : CALIBRATED_VOLS;
  const corr = inp.imported ? inp.imported.corr : SOURCE_CORRELATION;
  const userVol = IDS.filter((id) => inp.volOverrides[id] !== undefined);
  const userMu = IDS.filter((id) => inp.muOverrides[id] !== undefined);
  const vols = IDS.map((id, i) => (inp.volOverrides[id] !== undefined ? inp.volOverrides[id] / 100 : base[i]));
  if (vols.some((v) => !(v > 0 && v < 5))) return { model: null, error: 'Ogni volatilità deve essere sopra 0% e sotto 500%.' };
  const cov = covFrom(corr, vols);
  if (!cholesky(cov)) return { model: null, error: 'La matrice di covarianza non è definita positiva, quindi il rischio non si può calcolare in modo affidabile. Con prezzi importati, di solito significa che le osservazioni sono troppo poche.' };
  // Implied returns always come from the un-overridden covariance, so editing a volatility does not silently move returns.
  const implied = impliedReturns(covFrom(corr, base));
  const mu = IDS.map((id, i) => (inp.muOverrides[id] !== undefined ? inp.muOverrides[id] / 100 : implied[i]));
  if (mu.some((m) => !Number.isFinite(m) || Math.abs(m) > 2)) return { model: null, error: 'Ogni rendimento atteso deve essere tra −200% e 200%.' };
  const edited = userVol.length + userMu.length > 0;
  return {
    error: null,
    model: {
      vols, corr, cov, mu, userVol, userMu,
      basis: inp.imported ? 'imported' : 'calibrated',
      kind: edited ? 'assumed' : 'estimated',
      label: (inp.imported ? inp.imported.label ?? 'Il tuo file di prezzi' : 'Calibrato sul report') + (edited ? ', con le tue modifiche' : ''),
    },
  };
}
