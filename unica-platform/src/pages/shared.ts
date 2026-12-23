import { HOLDINGS, PILLARS } from '../data/portfolio';
import type { AssetClass } from '../data/types';
import { classWeight, pillarWeight, type Analysis, type Weights } from '../engine/portfolio';

export const CLASSES: { id: AssetClass; label: string; color: string }[] = [
  { id: 'Equity', label: 'Equities', color: '#2a4d80' }, { id: 'Bond', label: 'Bonds', color: '#8fa3c0' }, { id: 'Commodity', label: 'Commodities', color: '#c6a35a' },
];
export const pillarSlices = (w: Weights) => PILLARS.map((p) => ({ id: p.id, name: p.name, value: pillarWeight(w, p.id), color: p.color }));
export const classSlices = (w: Weights) => CLASSES.map((c) => ({ id: c.id, name: c.label, value: classWeight(w, c.id), color: c.color }));
/** Share of portfolio risk per pillar, percent. */
export const pillarRisk = (a: Analysis) => PILLARS.map((p) => HOLDINGS.reduce((s, h, i) => s + (h.pillar === p.id ? a.risk.share[i] * 100 : 0), 0));
