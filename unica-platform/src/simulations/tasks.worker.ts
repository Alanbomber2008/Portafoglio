import { optimise, type Objective, type Problem } from '../optimization/optimizer';
import { simulate, type McInput } from './montecarlo';
import { simulateMany, type MvInput } from './multivariate';

export type Task = { kind: 'mv'; input: MvInput } | { kind: 'mc'; input: McInput } | { kind: 'opt'; problem: Problem; objective: Objective };

self.onmessage = (e: MessageEvent<Task>) => {
  try {
    const t = e.data;
    self.postMessage({ ok: true, result: t.kind === 'mv' ? simulateMany(t.input) : t.kind === 'mc' ? simulate(t.input) : optimise(t.problem, t.objective) });
  } catch (err) {
    self.postMessage({ ok: false, error: err instanceof Error ? err.message : 'Il calcolo non è riuscito.' });
  }
};
