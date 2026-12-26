import type { ReactNode } from 'react';
import type { Analysis } from '../engine/portfolio';
import type { RiskModel } from '../engine/model';
import { totalWeight } from '../engine/portfolio';
import { num } from '../utils/format';
import type { Portfolio } from '../utils/store';
import { Notice } from './ui';

/** Renders results only when the weights reconcile and the risk model is usable; otherwise says what to fix. */
export function Gate({ p, children }: { p: Portfolio; children: (a: Analysis, m: RiskModel, original: Analysis) => ReactNode }) {
  if (!p.model) return <Notice tone="error" title="Il rischio non si può calcolare">{p.modelError} <a href="#/data">Rivedi le ipotesi</a>.</Notice>;
  if (!p.current || !p.original) return <Notice tone="error" title={`I pesi sommano a ${num(totalWeight(p.weights))}%, non a 100%`}>Rendimento e rischio restano nascosti finché il totale non torna. <a href="#/allocation">Correggi l’allocazione</a>.</Notice>;
  return <>{children(p.current, p.model, p.original)}</>;
}
