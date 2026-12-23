import { it, plurale } from '../utils/format';
import { HOLDINGS, PILLARS } from '../data/portfolio';
import type { AssetClass } from '../data/types';
import { classWeight, pillarWeight, type Analysis, type Weights } from '../engine/portfolio';

export const CLASSES: { id: AssetClass; label: string; color: string }[] = [
  { id: 'Equity', label: 'Azioni', color: '#2a4d80' }, { id: 'Bond', label: 'Obbligazioni', color: '#8fa3c0' }, { id: 'Commodity', label: 'Materie prime', color: '#c6a35a' },
];
export const CLASS_NAME = Object.fromEntries(CLASSES.map((c) => [c.id, c.label])) as Record<AssetClass, string>;
export const pillarSlices = (w: Weights) => PILLARS.map((p) => ({ id: p.id, name: p.name, value: pillarWeight(w, p.id), color: p.color }));
export const classSlices = (w: Weights) => CLASSES.map((c) => ({ id: c.id, name: c.label, value: classWeight(w, c.id), color: c.color }));
/** Share of portfolio risk per pillar, percent. */
export const pillarRisk = (a: Analysis) => PILLARS.map((p) => HOLDINGS.reduce((s, h, i) => s + (h.pillar === p.id ? a.risk.share[i] * 100 : 0), 0));

/** Pillar colours stepped for the dark sections. Checked for contrast and colour blindness on #00203f. */
export const ON_DARK: Record<string, string> = { real: '#5b9be6', defensive: '#b98a1e', ai: '#a77fe0', pqs: '#1fa883', income: '#e0704a' };
export const every = (years: number) => (years < 1 ? `${plurale(Math.max(1, Math.round(years * 12)), 'mese', 'mesi')}` : years < 1e4 ? `${plurale(Math.round(years), 'anno', 'anni')}` : years < 1e6 ? `${it(Math.round(years / 1000) * 1000)} anni` : years < 1e9 ? `${plurale(Math.round(years / 1e6), 'milione', 'milioni')} di anni` : 'oltre un miliardo di anni');
