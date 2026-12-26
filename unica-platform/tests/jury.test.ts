import { expect, it } from 'vitest';
import { roundTicks } from '../src/charts/ticks';
import { BL_DEFAULT, blProblem, blSetup, blUntouched, roundWeights } from '../src/engine/blRun';
import { buildModel, ORIGINAL_VEC } from '../src/engine/model';
import { optimise } from '../src/optimization/optimizer';
import { weeklyMean } from '../src/simulations/multivariate';
import { itText } from '../src/utils/format';
import { dossier, href, parse, SLIDES, step } from '../src/jury/routes';

it('ogni slide ha una sola frase di tesi, di 18 parole al massimo', () => {
  for (const s of SLIDES) {
    expect(s.thesis.split(/\s+/).length, s.id).toBeLessThanOrEqual(18);
    expect(s.thesis.match(/[.!?](\s|$)/g), s.id).toHaveLength(1);
  }
});
it('l’indirizzo riporta alla stessa slide, vista e modalità', () => {
  for (const s of SLIDES) for (const show of [true, false]) expect(parse(href(s.id, show, 'flusso'))).toEqual({ id: s.id, sub: 'flusso', show, doc: false });
});
it('accetta i vecchi indirizzi e ignora quelli sconosciuti', () => {
  expect(parse('#/black-litterman').id).toBe('bl');
  expect(parse('#/holdings/gold')).toEqual({ id: 'struttura', sub: 'gold', show: false, doc: false });
  expect(parse('#dossier')).toMatchObject({ id: 'struttura', doc: true });
  expect(parse('#/stress').id).toBe('stress');
  expect(parse('#boh').id).toBe('struttura');
});
it('ai due estremi non si esce dalla sequenza', () => {
  expect(step('struttura', -1)).toBe('struttura');
  expect(step('swan', 1)).toBe('swan');
  expect(step('struttura', 1)).toBe('rischio');
});

it('il dossier ricorda la slide da cui è stato aperto', () => {
  for (const s of SLIDES) for (const print of [true, false]) expect(parse(dossier(s.id, print))).toEqual({ id: s.id, sub: '', show: false, doc: true });
});
it('gli assi hanno tacche tonde che coprono i dati', () => {
  expect(roundTicks([95, 475])).toEqual([0, 100, 200, 300, 400, 500]);
  expect(roundTicks([-18.8, 0])).toEqual([-20, -15, -10, -5, 0]);
  expect(roundTicks([0.32, 0.73])).toEqual([0.2, 0.4, 0.6, 0.8]);
  // Low charts hold fewer labels.
  expect(roundTicks([92, 101])).toEqual([90, 95, 100, 105]); expect(roundTicks([0.34, 0.72], 3)).toEqual([0.2, 0.4, 0.6, 0.8]); expect(roundTicks([0.34, 0.72], 2)).toEqual([0, 0.5, 1]);
  for (const v of [[], [null], [5, 5], [0], [1e-9, 2e-9], [-6.7, -0.8]]) { const t = roundTicks(v); expect(t.length).toBeGreaterThan(1); expect(t.length).toBeLessThan(8); for (const x of v) if (x !== null && v.length) { expect(t[0]).toBeLessThanOrEqual(x); expect(t[t.length - 1]).toBeGreaterThanOrEqual(x); } }
});
it('la media settimanale composta per un anno dà il rendimento annuo', () => {
  for (const mu of [-0.5, 0, 0.083, 0.4]) expect((1 + weeklyMean(mu)) ** 52 - 1).toBeCloseTo(mu, 12);
});
it('il registro si legge in italiano', () => {
  expect(itText('variazione settimanale del -36.3% al 2023-06-23')).toBe('variazione settimanale del −36,3% al 23 giu 2023');
});
it('con i parametri iniziali Black-Litterman ritrova i pesi del report', () => {
  const base = buildModel({ volOverrides: {}, muOverrides: {}, imported: null }).model!, s = blSetup(base, BL_DEFAULT);
  expect(blUntouched(BL_DEFAULT)).toBe(true);
  expect(blUntouched({ ...BL_DEFAULT, tau: 0.1 })).toBe(false);
  const r = optimise(blProblem(s.cov, s.mu, true), { type: 'riskAversion', value: s.lambda }, 1);
  if (!r.ok) throw new Error(r.reason);
  r.best.w.forEach((x, i) => expect(x).toBeCloseTo(ORIGINAL_VEC[i], 4));
  expect(Object.values(roundWeights(r.best.w)).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 9);
});
