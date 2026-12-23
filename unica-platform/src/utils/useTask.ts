import { useCallback, useEffect, useRef, useState } from 'react';
import type { Task } from '../simulations/tasks.worker';

/** Runs one long calculation off the main thread. Starting another cancels the one in progress. */
export function useTask<R>() {
  const worker = useRef<Worker | null>(null);
  const [st, set] = useState<{ busy: boolean; result: R | null; error: string | null }>({ busy: false, result: null, error: null });
  const stop = useCallback(() => { worker.current?.terminate(); worker.current = null; }, []);
  useEffect(() => stop, [stop]);
  const run = useCallback((task: Task) => {
    stop();
    set((s) => ({ ...s, busy: true, error: null }));
    const w = new Worker(new URL('../simulations/tasks.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e) => { set(e.data.ok ? { busy: false, result: e.data.result, error: null } : { busy: false, result: null, error: e.data.error }); stop(); };
    w.onerror = () => { set({ busy: false, result: null, error: 'The calculation could not start in this browser.' }); stop(); };
    w.postMessage(task);
  }, [stop]);
  const clear = useCallback(() => { stop(); set({ busy: false, result: null, error: null }); }, [stop]);
  return { ...st, run, clear };
}
