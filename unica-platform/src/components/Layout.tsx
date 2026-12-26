import { useEffect, useRef, useState, type ReactNode } from 'react';
import { totalWeight } from '../engine/portfolio';
import { num } from '../utils/format';
import { resetPortfolio, storageFailed, usePortfolio } from '../utils/store';
import { SwanBand } from './SwanBand';

type Item = [path: string, label: string, about: string];
export const NAV: { group: string; items: Item[] }[] = [
  { group: 'Portafoglio', items: [['', 'Panoramica', 'Tutta la storia in una pagina'], ['holdings', 'Strumenti', 'Tutti i 24 strumenti, uno per uno'], ['pillars', 'Pilastri', 'Cinque risposte a un futuro incerto'], ['performance', 'Performance', 'La storia pubblicata e i suoi limiti']] },
  { group: 'Costruzione', items: [['allocation', 'Allocazione', 'Cambia i pesi e guarda l’effetto'], ['optimizer', 'Ottimizzatore', 'Cerca un mix migliore entro i limiti'], ['scenarios', 'Laboratorio scenari', 'Salva versioni e confrontale']] },
  { group: 'Rischio', items: [['risk', 'Motore di rischio', 'Da dove viene la volatilità'], ['correlation', 'Correlazione', 'Che cosa si muove insieme'], ['stress', 'Stress test', 'Quanto costerebbe un evento negativo'], ['monte-carlo', 'Monte Carlo', 'Migliaia di futuri possibili']] },
  { group: 'Cigno nero', items: [['black-swan', 'Cigno nero', 'Le idee di Taleb su questo portafoglio']] },
  { group: 'Tesi', items: [['quantum', 'Sicurezza post-quantistica', 'La scelta distintiva, spiegata'], ['research', 'Centro ricerche', 'Opinioni, prove e dubbi']] },
  { group: 'Documenti', items: [['reports', 'Report PDF', 'Crea e scarica un report'], ['data', 'Dati e metodi', 'Fonti, ipotesi e controlli']] },
];
/** Long pages show links to their own parts in the second bar. */
const PARTS: Record<string, [string, string][]> = {
  '': [['years', '1.000 anni'], ['figures', 'Dati chiave'], ['pillars', 'Capitale e rischio'], ['swans', 'Cigni neri'], ['record', 'Storico'], ['mix', 'Il tuo mix']],
  'black-swan': [['flow', 'Segui la perdita'], ['tails', 'Code grasse'], ['together', 'Correlazione'], ['ruin', 'Rovina'], ['years', 'Anni rari'], ['protection', 'Protezione'], ['worlds', 'Extremistan'], ['turkey', 'Tacchino']],
};
export const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

export function Layout({ route, children }: { route: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [fly, setFly] = useState<string | null>(null);
  const p = usePortfolio();
  const main = useRef<HTMLElement>(null);
  const bar = useRef<HTMLElement>(null);
  const first = useRef(true);
  const shut = useRef(0);
  const [section, id] = route.split('/');
  useEffect(() => {
    setOpen(false); setFly(null);
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (first.current) first.current = false; else main.current?.focus({ preventScroll: true });
  }, [route]);
  useEffect(() => {
    if (!open && !fly) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); setFly(null); } };
    const out = (e: PointerEvent) => { if (!bar.current?.contains(e.target as Node)) { setFly(null); setOpen(false); } };
    window.addEventListener('keydown', esc); window.addEventListener('pointerdown', out);
    return () => { window.removeEventListener('keydown', esc); window.removeEventListener('pointerdown', out); };
  }, [open, fly]);

  const group = NAV.find((g) => g.items.some(([path]) => path === section));
  const shown = NAV.find((g) => g.group === fly);
  const t = totalWeight(p.weights);
  const off = Math.abs(t - 100) > 0.005;
  const dark = section === '' || section === 'black-swan';
  const parts = PARTS[section];
  const hover = (g: string | null) => (e: React.PointerEvent) => { if (e.pointerType !== 'mouse') return; clearTimeout(shut.current); if (g) setFly(g); else shut.current = window.setTimeout(() => setFly(null), 180); };

  return (
    <>
      <button type="button" onClick={() => main.current?.focus()} className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:bg-white focus:p-2">Vai al contenuto</button>
      <header ref={bar} className="sticky top-0 z-50 bg-midnight text-white" onPointerLeave={hover(null)}>
        <div className="mx-auto flex h-[52px] max-w-[1288px] items-center justify-between gap-6 px-4 sm:px-6">
          <a href="#/" className="flex items-baseline gap-2.5 text-white no-underline"><span className="font-serif text-[1.45rem] leading-none tracking-[0.05em]">UNICA</span><span className="hidden text-[0.86rem] text-gold sm:inline lg:hidden xl:inline">Portfolio Intelligence</span></a>
          <nav aria-label="Principale" className="hidden gap-1 lg:flex">
            {NAV.map((g) => {
              const on = g === group;
              const cls = `rounded-full px-3.5 py-1.5 text-[0.94rem] no-underline ${on ? 'bg-white/14 text-white' : 'text-[#cfdcea] hover:text-white'}`;
              return g.items.length === 1
                ? <a key={g.group} href={`#/${g.items[0][0]}`} aria-current={on ? 'page' : undefined} onPointerEnter={hover(null)} className={cls}>{g.group}</a>
                : <button key={g.group} type="button" aria-expanded={fly === g.group} aria-controls="flyout" onPointerEnter={hover(g.group)} onClick={(e) => setFly(e.detail === 0 && fly === g.group ? null : g.group)} className={cls}>{g.group}</button>;
            })}
          </nav>
          <button type="button" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)} className="rounded-full bg-white/14 px-4 py-1.5 font-medium lg:hidden">{open ? 'Chiudi' : 'Menu'}</button>
        </div>
        {shown && (
          <div id="flyout" className="absolute inset-x-0 top-full hidden bg-[#04294d] pt-5 pb-10 shadow-[0_24px_40px_rgb(0_16_32/0.35)] lg:block">
            <ul className="mx-auto grid max-w-[1288px] grid-cols-4 gap-x-6 px-6">{shown.items.map(([path, label, about]) => <li key={path}><a href={`#/${path}`} onClick={() => setFly(null)} aria-current={section === path ? 'page' : undefined} className="block rounded-[14px] p-3 text-white no-underline hover:bg-white/8"><span className="block font-serif text-[1.45rem] leading-tight">{label}</span><span className="mt-1 block text-[0.92rem] text-[#a9bfd6]">{about}</span></a></li>)}</ul>
          </div>)}
        {open && (
          <nav id="menu" aria-label="Principale" className="absolute inset-x-0 top-full max-h-[calc(100dvh-52px)] overflow-y-auto bg-midnight px-5 pt-2 pb-10 lg:hidden">
            {NAV.map((g) => <div key={g.group} className="mt-5"><div className="text-[0.88rem] text-[#a9bfd6]">{g.group}</div>{g.items.map(([path, label]) => <a key={path} href={`#/${path}`} onClick={() => setOpen(false)} aria-current={section === path ? 'page' : undefined} className={`block py-1.5 font-serif text-[1.45rem] leading-tight no-underline ${section === path ? 'text-gold' : 'text-white'}`}>{label}</a>)}</div>)}
          </nav>)}
      </header>
      <div className={`sticky top-[52px] z-40 ${dark ? 'on-dark !bg-[#04294d]' : 'bg-white/92 backdrop-blur-md'}`}>
        <div className="mx-auto flex max-w-[1288px] flex-wrap items-center gap-x-6 px-4 sm:min-h-12 sm:flex-nowrap sm:px-6">
          {group && <nav aria-label={parts ? 'In questa pagina' : group.group} className="noscroll -mx-1 flex min-w-0 flex-1 gap-x-5 overflow-x-auto px-1 max-sm:w-full max-sm:flex-none">
            {parts ? parts.map(([k, l]) => <button key={k} type="button" onClick={() => jump(k)} className="py-2.5 text-[0.92rem] whitespace-nowrap text-muted hover:text-ink">{l}</button>)
              : group.items.map(([path, l]) => <a key={path} href={`#/${path}`} aria-current={section === path ? 'page' : undefined} className={`py-2.5 text-[0.92rem] whitespace-nowrap no-underline ${section === path ? 'font-semibold text-ink' : 'text-muted hover:text-ink'}`}>{l}</a>)}
          </nav>}
          <div id="status" className="ml-auto flex shrink-0 flex-wrap items-center gap-x-4 text-[0.88rem] max-sm:ml-0 max-sm:pb-2">
            <strong className="font-semibold">{p.modified ? 'Portafoglio modificato, ipotetico' : 'Portafoglio originale'}</strong>
            {off && <span className="font-medium text-loss">Pesi {num(t)}%</span>}
            {!p.asPublished && p.model && p.model.label !== 'Calibrato sul report' && <span className="text-muted">Base di rischio: {p.model.label}</span>}
            {(p.modified || p.edited) && <button type="button" onClick={resetPortfolio} className="font-medium text-navy underline underline-offset-2">Torna all’originale</button>}
            {storageFailed() && <span className="text-loss">Questo browser non sta salvando le modifiche.</span>}
          </div>
        </div>
      </div>
      <main ref={main} tabIndex={-1} className="min-w-0 outline-none">
        {children}
        {group && !dark && !['reports', 'data'].includes(section) && <SwanBand section={section} id={id} />}
        <footer className="bg-midnight px-4 py-12 text-[#a9bfd6] sm:px-6">
          <div className="mx-auto max-w-[1240px]">
            <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-5">{NAV.filter((g) => g.items.length > 1).map((g) => <div key={g.group}><div className="mb-2 font-medium text-white">{g.group}</div>{g.items.map(([path, l]) => <a key={path} href={`#/${path}`} className="block py-0.5 text-[0.94rem] text-[#a9bfd6] no-underline hover:text-white">{l}</a>)}{g.group === 'Tesi' && <a href="#/black-swan" className="block py-0.5 text-[0.94rem] text-[#a9bfd6] no-underline hover:text-white">Cigno nero</a>}</div>)}</div>
            <p className="mt-10 max-w-[90ch] border-t border-[#21486e] pt-6 text-[0.88rem]">Un progetto didattico costruito sul portafoglio Resilient Growth del Team Umani. Non è consulenza finanziaria e nessun numero qui promette risultati futuri.</p>
          </div>
        </footer>
      </main>
    </>
  );
}
