import type { ReactNode } from 'react';
import type { Analysis } from '../engine/portfolio';
import type { RiskModel } from '../engine/model';
import { totalWeight } from '../engine/portfolio';
import { num } from '../utils/format';
import type { Portfolio } from '../utils/store';
import { Notice } from './ui';

/** Renders results only when the weights reconcile and the risk model is usable; otherwise says what to fix. */
export function Gate({ p, children }: { p: Portfolio; children: (a: Analysis, m: RiskModel, original: Analysis) => ReactNode }) {
  if (!p.model) return <Notice tone="error" title="Risk cannot be calculated">{p.modelError} <a href="#/data">Review the assumptions</a>.</Notice>;
  if (!p.current || !p.original) return <Notice tone="error" title={`The weights add up to ${num(totalWeight(p.weights))}%, not 100%`}>Return and risk are hidden until they do. <a href="#/allocation">Fix the allocation</a>.</Notice>;
  return <>{children(p.current, p.model, p.original)}</>;
}
