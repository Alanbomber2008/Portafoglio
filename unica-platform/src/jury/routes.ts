import { useSyncExternalStore } from 'react';

/** One flat sequence. Each thesis is a single sentence of at most 18 words (checked by a test). */
export const SLIDES = [
  { id: 'struttura', title: 'Struttura del portafoglio', short: 'Struttura', thesis: 'Ventiquattro strumenti in cinque pilastri, per crescere tenendo la volatilità sotto il 16%.' },
  { id: 'rischio', title: 'Rendimento e rischio', short: 'Rischio', thesis: 'Lo storico è ottimistico, perché gli strumenti sono scelti oggi; il rendimento atteso è una stima separata.' },
  { id: 'matrice', title: 'Correlazioni', short: 'Correlazioni', thesis: 'Più gli strumenti si muovono insieme, meno la diversificazione protegge.' },
  { id: 'bl', title: 'Black-Litterman', short: 'Black-Litterman', thesis: 'I pesi nascono dai rendimenti attesi, corretti dalle opinioni del team (view) in proporzione alla fiducia.' },
  { id: 'mc', title: 'Monte Carlo', short: 'Monte Carlo', thesis: 'Dove può arrivare il capitale se le ipotesi sono giuste: stime condizionate, non previsioni.' },
  { id: 'stress', title: 'Stress test', short: 'Stress', thesis: 'Quanto si perde in una crisi, da dove viene la perdita e se ribilanciare aiuta.' },
  { id: 'swan', title: 'Black Swan', short: 'Black Swan', thesis: 'Un cigno nero è un evento raro, estremo e imprevisto: conta resistergli, non prevederlo.' },
] as const;
export type SlideId = (typeof SLIDES)[number]['id'];

/** Older addresses, and those used by charts shared with the full site. */
const ALIAS: Record<string, SlideId> = { 'black-litterman': 'bl', 'monte-carlo': 'mc', 'black-swan': 'swan', holdings: 'struttura', pillars: 'struttura', allocation: 'struttura', risk: 'rischio', correlation: 'matrice', performance: 'rischio', data: 'struttura' };
export interface Place { id: SlideId; sub: string; show: boolean; /** The printable dossier, in place of the slides. */ doc: boolean }
/** `#bl`, `#swan/flusso`, `#mc?presenta` */
export function parse(hash: string): Place {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [first, second = ''] = path.split('/');
  const doc = first === 'dossier', [head, sub] = doc ? [second, ''] : [first, second];
  const id = SLIDES.find((s) => s.id === head)?.id ?? ALIAS[head] ?? 'struttura';
  return { id, sub, show: query === 'presenta', doc };
}
export const href = (id: SlideId, show: boolean, sub = '') => `#${id}${sub ? '/' + sub : ''}${show ? '?presenta' : ''}`;
/** Remembers the slide it was opened from; with `print` it prints itself once ready. */
export const dossier = (from: SlideId, print = false) => `#dossier/${from}${print ? '?stampa' : ''}`;
export const step = (id: SlideId, by: number): SlideId => SLIDES[Math.min(SLIDES.length - 1, Math.max(0, SLIDES.findIndex((s) => s.id === id) + by))].id;

const read = () => window.location.hash;
const subscribe = (f: () => void) => { window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); };
export const usePlace = () => parse(useSyncExternalStore(subscribe, read));
