import { optimise, type Objective, type Problem } from '../optimization/optimizer';
import { simulate, type McInput } from './montecarlo';
import { simulateMany, type MvInput } from './multivariate';

export type Task = { kind: 'mv'; input: MvInput } | { kind: 'mvs'; inputs: MvInput[] } | { kind: 'mc'; input: McInput } | { kind: 'opt'; problem: Problem; objective: Objective; points?: number } | { kind: 'opts'; list: { problem: Problem; aversion: number }[] };
export type Reply = { ok: true; result: unknown } | { ok: false; error: string };

/** The same calculation, whether it runs in the background or, where that is forbidden, in the page. */
export function perform(t: Task): Reply {
  try {
    switch (t.kind) {
      case 'mv': return { ok: true, result: simulateMany(t.input) };
      case 'mvs': return { ok: true, result: t.inputs.map(simulateMany) };
      case 'mc': return { ok: true, result: simulate(t.input) };
      case 'opt': return { ok: true, result: optimise(t.problem, t.objective, t.points) };
      case 'opts': return { ok: true, result: t.list.map((x) => optimise(x.problem, { type: 'riskAversion', value: x.aversion }, 1)) };
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Il calcolo non è riuscito.' };
  }
}
