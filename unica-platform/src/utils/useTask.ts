import { useCallback, useEffect, useRef, useState } from 'react';
import { attempt, divide, perform, type Reply, type Task } from '../simulations/perform';
import TaskWorker from '../simulations/tasks.worker?worker&inline';

/** Some previews and in-app browsers forbid workers. Found out once, then remembered. */
let background = true;
/** False once the browser has refused a worker: long extra calculations then wait for a click instead of slowing the page. */
export const inBackground = () => background;
const PATIENCE = 1500;
/** Workers on one calculation: one processor is left to the page. */
const CREW = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
/** Workers with nothing to do, shared by all calculations so that the next one starts at once. */
const idle: Worker[] = [];
const rest = (w: Worker) => { w.onmessage = w.onerror = null; if (idle.length < CREW) idle.push(w); else w.terminate(); };

/**
 * Runs one long calculation in pieces: side by side in the background where the browser allows it, one after the other
 * in the page where it does not. Starting another cancels the one in progress. `done` is the task that the result or
 * error belongs to, `progress` the percentage of pieces already back.
 */
export function useTask<R>() {
  const cancel = useRef<() => void>(() => {});
  const [st, set] = useState<{ busy: boolean; progress: number; result: R | null; error: string | null; done: Task | null }>({ busy: false, progress: 0, result: null, error: null, done: null });
  // Also runs when a slide is hidden: the interrupted task must not stay "in progress".
  const stop = useCallback(() => { cancel.current(); cancel.current = () => {}; set((s) => (s.busy ? { ...s, busy: false } : s)); }, []);
  useEffect(() => stop, [stop]);
  const run = useCallback((task: Task) => {
    stop();
    set((s) => ({ ...s, busy: true, progress: 0, error: null }));
    const { parts, join, last } = divide(task), crew = new Set<Worker>();
    let got: unknown[] = [], next = 0, left = parts.length, timer = 0;
    const leave = () => { clearTimeout(timer); crew.forEach((w) => w.terminate()); crew.clear(); };
    cancel.current = leave;
    const finish = (r: Reply) => { leave(); cancel.current = () => {}; set({ busy: false, progress: 0, result: r.ok ? (r.result as R) : null, error: r.ok ? null : r.error, done: task }); };
    // Files one piece. True while others are missing. The worker that brings the last one also joins them all.
    const keep = (k: number, r: Reply, w?: Worker) => {
      if (r.ok) got[k] = r.result;
      if (r.ok && left === 1 && w && last) { left = 0; crew.add(w); w.onmessage = (e: MessageEvent<Reply>) => { crew.delete(w); finish(e.data); rest(w); }; try { w.postMessage(last(got)); } catch { give(); } return null; }
      if (!r.ok || !--left) { finish(r.ok ? attempt(() => join(got)) : r); return false; }
      const progress = Math.floor(100 * (1 - left / parts.length));
      set((s) => (s.progress === progress ? s : { ...s, progress }));
      return true;
    };
    const here = () => {
      leave(); got = []; next = 0; left = parts.length;
      // The pauses let the page show how far it is and answer to clicks.
      const step = () => { const k = next++; if (keep(k, perform(parts[k]))) timer = window.setTimeout(step); };
      timer = window.setTimeout(step, 30);
    };
    const give = () => { background = false; here(); };
    const feed = (w: Worker) => {
      crew.delete(w);
      if (next >= parts.length) return rest(w);
      const k = next++;
      crew.add(w);
      w.onmessage = (e: MessageEvent<Reply>) => { crew.delete(w); const more = keep(k, e.data, w); if (more) feed(w); else if (more === false) rest(w); };
      w.onerror = (e) => { e.preventDefault?.(); give(); };
      w.postMessage(parts[k]);
    };
    // A new worker says that it is ready before it gets anything to do.
    const hire = (then?: () => void) => { const w = new TaskWorker(); crew.add(w); w.onmessage = () => { feed(w); then?.(); }; w.onerror = (e) => { e.preventDefault?.(); give(); }; };
    const want = Math.min(CREW, parts.length), more = () => { while (crew.size < want && next < parts.length) hire(); };
    try {
      const warm = idle.splice(0, want);
      warm.forEach(feed);
      if (warm.length) more(); else { timer = window.setTimeout(give, PATIENCE); hire(() => { clearTimeout(timer); more(); }); }
    } catch { give(); }
  }, [stop]);
  const clear = useCallback(() => { stop(); set({ busy: false, progress: 0, result: null, error: null, done: null }); }, [stop]);
  return { ...st, run, clear };
}
