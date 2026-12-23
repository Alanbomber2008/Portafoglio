import { useSyncExternalStore } from 'react';

/** One flat sequence. Each thesis is a single sentence of at most 18 words (checked by a test). */
export const SLIDES = [
  { id: 'struttura', title: 'Struttura del portafoglio', short: 'Struttura', thesis: 'Ventiquattro strumenti in cinque pilastri: nessuna singola azione supera il 6% del capitale.' },
  { id: 'rischio', title: 'Rendimento e rischio', short: 'Rischio', thesis: 'Economia reale e tecnologia portano quasi tutto il rischio; il rendimento passato gode del senno di poi.' },
  { id: 'matrice', title: 'Correlazioni', short: 'Correlazioni', thesis: 'La diversificazione vale quanto le correlazioni, e le correlazioni cambiano nel tempo.' },
  { id: 'bl', title: 'Black-Litterman', short: 'Black-Litterman', thesis: 'Ogni view sposta i rendimenti attesi solo quanto la fiducia che le assegni.' },
  { id: 'mc', title: 'Monte Carlo', short: 'Monte Carlo', thesis: 'Ventiquattro strumenti simulati insieme, con correlazioni e settimane estreme.' },
  { id: 'stress', title: 'Stress test', short: 'Stress', thesis: 'La stessa crisi, prima e dopo il ribilanciamento.' },
  { id: 'swan', title: 'Black Swan', short: 'Black Swan', thesis: 'Le perdite estreme non seguono la curva a campana: conta resistere, non prevederle.' },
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
