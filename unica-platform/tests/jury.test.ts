import { expect, it } from 'vitest';
import { href, parse, SLIDES, step } from '../src/jury/routes';

it('ogni slide ha una sola frase di tesi, di 18 parole al massimo', () => {
  for (const s of SLIDES) {
    expect(s.thesis.split(/\s+/).length, s.id).toBeLessThanOrEqual(18);
    expect(s.thesis.match(/[.!?](\s|$)/g), s.id).toHaveLength(1);
  }
});
it('l’indirizzo riporta alla stessa slide, vista e modalità', () => {
  for (const s of SLIDES) for (const show of [true, false]) expect(parse(href(s.id, show, 'flusso'))).toEqual({ id: s.id, sub: 'flusso', show });
});
it('accetta i vecchi indirizzi e ignora quelli sconosciuti', () => {
  expect(parse('#/black-litterman').id).toBe('bl');
  expect(parse('#/holdings/gold')).toEqual({ id: 'struttura', sub: 'gold', show: false });
  expect(parse('#/stress').id).toBe('stress');
  expect(parse('#boh').id).toBe('struttura');
});
it('ai due estremi non si esce dalla sequenza', () => {
  expect(step('struttura', -1)).toBe('struttura');
  expect(step('swan', 1)).toBe('swan');
  expect(step('struttura', 1)).toBe('rischio');
});
