import { useCallback, useEffect, useRef, useState } from 'react';
import { perform, type Reply, type Task } from '../simulations/perform';
import TaskWorker from '../simulations/tasks.worker?worker&inline';

/** Some previews and in-app browsers forbid workers. Found out once, then remembered. */
let background = true;
/** False once the browser has refused a worker: long extra calculations then wait for a click instead of freezing the page. */
export const inBackground = () => background;
const PATIENCE = 1500;

/**
 * Runs one long calculation, in the background where the browser allows it and in the page where it does not.
 * Starting another cancels the one in progress; a worker that has finished is kept for the next one, so sliders
 * do not pay its start-up each time. `done` is the task that the result or error belongs to.
 */
export function useTask<R>() {
  const idle = useRef<Worker | null>(null);
  const cancel = useRef<() => void>(() => {});
  const [st, set] = useState<{ busy: boolean; result: R | null; error: string | null; done: Task | null }>({ busy: false, result: null, error: null, done: null });
  // Also runs when a slide is hidden: the interrupted task must not stay "in progress".
  const stop = useCallback(() => { cancel.current(); cancel.current = () => {}; set((s) => (s.busy ? { ...s, busy: false } : s)); }, []);
  useEffect(() => () => { stop(); idle.current?.terminate(); idle.current = null; }, [stop]);
  const run = useCallback((task: Task) => {
    stop();
    set((s) => ({ ...s, busy: true, error: null }));
    const finish = (r: Reply) => { cancel.current = () => {}; set({ busy: false, result: r.ok ? (r.result as R) : null, error: r.ok ? null : r.error, done: task }); };
    const here = () => {
      cancel.current();
      // A short pause lets the page show that it is working.
      const t = setTimeout(() => finish(perform(task)), 30);
      cancel.current = () => clearTimeout(t);
    };
    if (!background) return here();
    const give = () => { background = false; here(); };
    try {
      const warm = idle.current, w = warm ?? new TaskWorker();
      idle.current = null;
      const t = warm ? 0 : window.setTimeout(give, PATIENCE);
      cancel.current = () => { clearTimeout(t); w.onmessage = w.onerror = null; w.terminate(); };
      w.onmessage = (e: MessageEvent<'ready' | Reply>) => { clearTimeout(t); if (e.data !== 'ready') { w.onmessage = w.onerror = null; idle.current = w; finish(e.data); } };
      w.onerror = (e) => { e.preventDefault?.(); give(); };
      w.postMessage(task);
    } catch { give(); }
  }, [stop]);
  const clear = useCallback(() => { stop(); set({ busy: false, result: null, error: null, done: null }); }, [stop]);
  return { ...st, run, clear };
}
