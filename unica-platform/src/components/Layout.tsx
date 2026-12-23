import { useEffect, useRef, useState, type ReactNode } from 'react';
import { totalWeight } from '../engine/portfolio';
import { num } from '../utils/format';
import { resetPortfolio, storageFailed, usePortfolio } from '../utils/store';

export const NAV: { group: string; items: [string, string][] }[] = [
  { group: 'Portfolio', items: [['', 'Dashboard'], ['holdings', 'Holdings'], ['pillars', 'Pillars'], ['performance', 'Performance']] },
  { group: 'Construction', items: [['allocation', 'Allocation'], ['optimizer', 'Optimizer'], ['scenarios', 'Scenario lab']] },
  { group: 'Risk', items: [['risk', 'Risk engine'], ['correlation', 'Correlation'], ['stress', 'Stress tests'], ['monte-carlo', 'Monte Carlo']] },
  { group: 'Thesis', items: [['quantum', 'Post-quantum security'], ['black-swan', 'Black Swan'], ['research', 'Research center']] },
  { group: 'Records', items: [['reports', 'PDF reports'], ['data', 'Data and methods']] },
];

function Brand() {
  return (
    <a href="#/" className="block text-white no-underline">
      <span className="block font-serif text-[1.65rem] leading-none tracking-[0.06em]">UNICA</span>
      <span className="mt-1 block text-[0.86rem] text-gold">Portfolio Intelligence</span>
    </a>
  );
}

export function Layout({ route, children }: { route: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const p = usePortfolio();
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
    if (first.current) first.current = false; else main.current?.focus({ preventScroll: true });
  }, [route]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  const section = route.split('/')[0];
  const t = totalWeight(p.weights);
  const nav = (
    <nav aria-label="Main" className="mt-7 grid gap-5">
      {NAV.map((g) => (
        <div key={g.group}>
          <div className="mb-1 text-[0.8rem] text-[#8fa0bd]">{g.group}</div>
          {g.items.map(([path, label]) => {
            const on = section === path;
            return <a key={path} href={`#/${path}`} aria-current={on ? 'page' : undefined} className={`-mx-3 block border-l-2 px-3 py-1 no-underline ${on ? 'border-gold bg-white/8 font-medium text-white' : 'border-transparent text-[#cfd8e6] hover:text-white'}`}>{label}</a>;
          })}
        </div>
      ))}
    </nav>
  );
  return (
    <div className="lg:grid lg:grid-cols-[228px_minmax(0,1fr)]">
      <button type="button" onClick={() => main.current?.focus()} className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-white focus:p-2">Skip to content</button>
      <aside className="sticky top-0 hidden h-screen overflow-y-auto bg-midnight px-6 py-7 lg:block"><Brand />{nav}</aside>
      <div className="sticky top-0 z-40 flex items-center justify-between bg-midnight px-4 py-3 lg:hidden">
        <Brand />
        <button type="button" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)} className="rounded-[3px] border border-white/40 px-3 py-1.5 font-medium text-white">{open ? 'Close' : 'Menu'}</button>
        {open && <div id="menu" className="absolute inset-x-0 top-full max-h-[calc(100dvh-64px)] overflow-y-auto bg-midnight px-7 pb-8 shadow-lg">{nav}</div>}
      </div>
      <main ref={main} tabIndex={-1} className="min-w-0 outline-none">
        <div className={`flex flex-wrap items-center gap-x-5 gap-y-1 border-b px-4 py-2 text-[0.88rem] sm:px-6 lg:px-9 ${p.asPublished ? 'border-line bg-paper' : 'border-[#e2d3a8] bg-goldwash'}`}>
          <strong className="font-semibold">{p.modified ? 'Modified portfolio, hypothetical' : 'Original portfolio'}</strong>
          <span className={p.modified && Math.abs(t - 100) > 0.005 ? 'font-medium text-loss' : 'text-muted'}>Weights {num(t)}%</span>
          <span className="text-muted">Risk basis: {p.model?.label ?? 'not usable'}</span>
          {(p.modified || p.edited) && <button type="button" onClick={resetPortfolio} className="ml-auto font-medium text-navy underline underline-offset-2">Reset to original</button>}
          {storageFailed() && <span className="text-loss">This browser is not saving your changes.</span>}
        </div>
        {children}
        <footer className="border-t border-line px-4 py-5 text-[0.84rem] text-muted sm:px-6 lg:px-9">An educational project built on the Resilient Growth portfolio by Team Umani. It is not investment advice, and no figure here is a promise of future results.</footer>
      </main>
    </div>
  );
}
