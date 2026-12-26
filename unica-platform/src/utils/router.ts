import { useSyncExternalStore } from 'react';

/** Hash routes, so the build works on any static host with no server rules. */
const read = () => window.location.hash.replace(/^#\/?/, '').split('?')[0];
const subscribe = (f: () => void) => { window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); };
export const useRoute = () => useSyncExternalStore(subscribe, read);
export const go = (path: string) => { window.location.hash = '/' + path; };
