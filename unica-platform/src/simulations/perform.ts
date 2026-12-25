import { optimise, type Objective, type Problem } from '../optimization/optimizer';
import { simulate, type McInput } from './montecarlo';
import { gather, runPaths, simulateMany, validateMv, type MvInput, type Stretch } from './multivariate';

export type Task = { kind: 'mv'; input: MvInput } | { kind: 'mvs'; inputs: MvInput[] } | { kind: 'paths'; input: MvInput; from: number; to: number } | { kind: 'mc'; input: McInput } | { kind: 'opt'; problem: Problem; objective: Objective; points?: number } | { kind: 'opts'; list: { problem: Problem; aversion: number }[] } | { kind: 'gather'; inputs: MvInput[]; sets: Stretch[][]; one: boolean };
export type Reply = { ok: true; result: unknown } | { ok: false; error: string };

export function attempt(f: () => unknown): Reply {
  try { return { ok: true, result: f() }; } catch (err) { return { ok: false, error: err instanceof Error ? err.message : 'Il calcolo non è riuscito.' }; }
}
/** The same calculation, whether it runs in the background or, where that is forbidden, in the page. */
export const perform = (t: Task): Reply => attempt(() => {
  switch (t.kind) {
    case 'mv': return simulateMany(t.input);
    case 'mvs': return t.inputs.map(simulateMany);
    case 'paths': return runPaths(t.input, t.from, t.to);
    case 'gather': { const all = t.inputs.map((x, k) => gather(x, t.sets[k])); return t.one ? all[0] : all; }
    case 'mc': return simulate(t.input);
    case 'opt': return optimise(t.problem, t.objective, t.points);
    case 'opts': return t.list.map((x) => optimise(x.problem, { type: 'riskAversion', value: x.aversion }, 1));
  }
});

/** Weeks simulated in one piece, over all its paths: about a quarter of a second of work. */
const PIECE = 130_000;
const cut = (input: MvInput): Task[] => {
  // An input that is not valid stays whole: performing it returns the reason.
  if (validateMv(input)) return [{ kind: 'mv', input }];
  const size = 2 * Math.max(50, Math.round(PIECE / (input.years * 104)));
  return Array.from({ length: Math.ceil(input.sims / size) }, (_, k) => ({ kind: 'paths', input, from: k * size, to: Math.min(input.sims, (k + 1) * size) }));
};
/** A long calculation in pieces that can run side by side, and how to join their results. The outcome does not depend on the division. `last` is the joining as a task: sorting every week of thousands of paths would hold the page still. */
export function divide(t: Task): { parts: Task[]; join: (results: unknown[]) => unknown; last?: (results: unknown[]) => Task } {
  const whole = (last: (r: unknown[]) => Task) => ({ last, join: (r: unknown[]) => { const x = perform(last(r)); if (!x.ok) throw new Error(x.error); return x.result; } });
  switch (t.kind) {
    case 'mv': { const parts = cut(t.input); return parts[0].kind === 'mv' ? { parts, join: (r) => r[0] } : { parts, ...whole((r) => ({ kind: 'gather', inputs: [t.input], sets: [r as Stretch[]], one: true })) }; }
    case 'mvs': { const sets = t.inputs.map(cut); let at = 0; const from = sets.map((s) => (at += s.length) - s.length); return { parts: sets.flat(), ...whole((r) => ({ kind: 'gather', inputs: t.inputs, sets: sets.map((s, k) => r.slice(from[k], from[k] + s.length) as Stretch[]), one: false })) }; }
    case 'opts': return { parts: t.list.map((x) => ({ kind: 'opt', problem: x.problem, objective: { type: 'riskAversion', value: x.aversion }, points: 1 })), join: (r) => r };
    default: return { parts: [t], join: (r) => r[0] };
  }
}
