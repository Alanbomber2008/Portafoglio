import { optimise, type Objective, type Problem } from '../optimization/optimizer';
import { simulate, type McInput } from './montecarlo';
import { simulateMany, type MvInput } from './multivariate';

export type Task = { kind: 'mv'; input: MvInput } | { kind: 'mvs'; inputs: MvInput[] } | { kind: 'mc'; input: McInput } | { kind: 'opt'; problem: Problem; objective: Objective; points?: number };
export type Reply = { ok: true; result: unknown } | { ok: false; error: string };

/** The same calculation, whether it runs in the background or, where that is forbidden, in the page. */
export function perform(t: Task): Reply {
  try {
    return { ok: true, result: t.kind === 'mv' ? simulateMany(t.input) : t.kind === 'mvs' ? t.inputs.map(simulateMany) : t.kind === 'mc' ? simulate(t.input) : optimise(t.problem, t.objective, t.points) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Il calcolo non è riuscito.' };
  }
}
