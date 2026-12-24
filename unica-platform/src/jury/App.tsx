import { Activity, Component, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Zoom } from '../charts/charts';
import { DenseMode, Notice } from '../components/ui';
import { isReconciled, normalise, totalWeight } from '../engine/portfolio';
import { day, num } from '../utils/format';
import { setState, storageFailed, usePortfolio } from '../utils/store';
import { BlackLitterman } from './BlackLitterman';
import { BlackSwan } from './BlackSwan';
import { Presenting, useScale } from './kit';
import { Dossier } from './Dossier';
import { Matrice } from './Matrice';
import { Method } from './Method';
import { MonteCarlo } from './MonteCarlo';
import { Rischio } from './Rischio';
import { dossier, href, parse, SLIDES, step, usePlace, type SlideId } from './routes';
import { Scenari } from './Scenari';
import { restoreAll, useChanged } from './shared';
import { Stress } from './Stress';
import { Struttura } from './Struttura';

const VIEW: Record<SlideId, (p: { sub: string }) => ReactNode> = { struttura: Struttura, rischio: Rischio, matrice: Matrice, bl: BlackLitterman, mc: MonteCarlo, stress: Stress, swan: BlackSwan };

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <Notice tone="error">Questa sezione si è bloccata. Le altre funzionano ancora. <button type="button" className="btn ml-2" onClick={() => this.setState({ failed: false })}>Riprova</button> <button type="button" className="btn ml-1" onClick={() => { restoreAll(); this.setState({ failed: false }); }}>Ripristina i valori iniziali</button></Notice> : this.props.children; }
}

export function App() {
  const at = usePlace();
  const p = usePortfolio();
  const [drawer, setDrawer] = useState<'dati' | 'scenari' | null>(null), shut = useCallback(() => setDrawer(null), []);
  const changed = useChanged(p), [undo, setUndo] = useState<(() => void) | null>(null);
  // The way back is offered until something else changes.
  if (undo && changed) setUndo(null);
  const [subs, setSubs] = useState<Partial<Record<SlideId, string>>>({ [at.id]: at.sub });
  if (subs[at.id] !== at.sub) setSubs({ ...subs, [at.id]: at.sub });
  const n = SLIDES.findIndex((s) => s.id === at.id);
  const go = useCallback((id: SlideId, show: boolean) => { location.hash = href(id, show); }, []);
  const first = useRef(true);

  useEffect(() => {
    document.title = at.doc ? 'UNICA – Dossier quantitativo' : `${SLIDES[n].title} – UNICA`;
    window.scrollTo(0, 0);
    // Tells screen readers which slide opened, without stealing focus on the first load.
    if (first.current) first.current = false; else document.getElementById(`t-${at.id}`)?.focus({ preventScroll: true });
  }, [at.id, at.doc, n]);
  // Inside an embedded preview a plain "#slide" link can leave the page, so links only change the address here.
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a[href^="#"]');
      if (!a || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      location.hash = a.getAttribute('href')!;
    };
    document.addEventListener('click', click);
    return () => document.removeEventListener('click', click);
  }, []);
  // Printing a slide would cut its charts and lose what sits behind the controls: print the dossier instead.
  useEffect(() => {
    const print = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'p') return;
      if (document.documentElement.classList.contains('dossier-ready')) return;
      e.preventDefault();
      location.hash = dossier(parse(location.hash).id, true);
    };
    window.addEventListener('keydown', print);
    return () => window.removeEventListener('keydown', print);
  }, []);
  const scale = useScale(at.show);
  useLayoutEffect(() => { const page = document.documentElement; page.classList.toggle('presenting', at.show); page.style.fontSize = scale === 1 ? '' : `${16 * scale}px`; }, [at.show, scale]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || drawer || t.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]), select, textarea')) return;
      const k = e.key.toLowerCase();
      // Read from the address, not from the last render: fast presses must all count.
      const { id, show, doc } = parse(location.hash);
      if (doc) { if (k === 'escape') { e.preventDefault(); go(id, false); } return; }
      // Arrows still move a focused slider or chart; J and K always change slide.
      const arrows = !t.closest('input, [role=application]');
      // The keys of a remote control are the page keys: they turn sections only where there is nothing to scroll.
      if (k === 'j' || (arrows && k === 'arrowright') || (show && k === 'pagedown')) go(step(id, 1), show);
      else if (k === 'k' || (arrows && k === 'arrowleft') || (show && k === 'pageup')) go(step(id, -1), show);
      else if (k === 'p') go(id, !show);
      else if (k === 'm') setDrawer('dati');
      else if (k === 's') setDrawer('scenari');
      else if (k === 'escape' && show) go(id, false);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [go, drawer]);

  const total = totalWeight(p.weights);
  const real = p.basis === 'market' && !!p.market && !!p.imported;
  return (
    <DenseMode><Zoom value={scale}><Presenting value={at.show}>
      <header className="bar">
        <div className="wrap bar-row">
          <strong className="brand">UNICA</strong>
          <nav aria-label="Sezioni" className="mods">{SLIDES.map((s) => <a key={s.id} href={href(s.id, at.show)} aria-current={s.id === at.id && !at.doc ? 'page' : undefined}>{s.short}</a>)}</nav>
          <div className="jump">
            <button type="button" className="btn step" aria-label="Sezione precedente" disabled={n === 0} onClick={() => go(step(at.id, -1), at.show)}>‹</button>
            <select className="pick-slide" aria-label="Vai alla sezione" value={at.id} onChange={(e) => go(e.target.value as SlideId, at.show)}>{SLIDES.map((s, i) => <option key={s.id} value={s.id}>{i + 1}/{SLIDES.length} {s.short}</option>)}</select>
            <button type="button" className="btn step" aria-label="Sezione successiva" disabled={n === SLIDES.length - 1} onClick={() => go(step(at.id, 1), at.show)}>›</button>
          </div>
          <div className="tools">
            {/* The way back takes the place of the button just pressed; a double click must not take it at once. */}
            {undo ? <button type="button" className="btn" onClick={(e) => { if (e.detail < 2) { undo(); setUndo(null); } }}>Annulla ripristino</button>
              : changed && <button type="button" className="btn" title="Pesi, ipotesi, view, simulazione e shock tornano ai valori iniziali" onClick={() => { const back = restoreAll(); setUndo(() => back); }}>Ripristina</button>}
            <span role="status" className="sr-only">{undo && 'Portafoglio, ipotesi e shock sono tornati ai valori iniziali.'}</span>
            <button type="button" className="btn" title="Tasto S" onClick={() => setDrawer('scenari')}>Scenari</button>
            <button type="button" className="btn data" title="Tasto M" onClick={() => setDrawer('dati')}>Dati <span>{real ? `${p.own ? 'tuoi, ' : ''}al ${day(p.market!.asOf)}` : 'del report'}</span></button>
            <button type="button" className="btn" aria-pressed={at.doc} title="Dossier da stampare o salvare in PDF" onClick={() => { location.hash = at.doc ? href(at.id, false) : dossier(at.id); }}>PDF</button>
            <button type="button" className="btn mode" aria-pressed={at.show} title="Tasto P" onClick={() => go(at.id, !at.show)}>{at.show ? 'Esplora' : 'Presenta'}</button>
          </div>
        </div>
        <div className="progress" role="progressbar" aria-label="Avanzamento" aria-valuemin={1} aria-valuemax={SLIDES.length} aria-valuenow={n + 1}><i style={{ transform: `scaleX(${(n + 1) / SLIDES.length})` }} /></div>
      </header>
      <main className="wrap">
        {!isReconciled(p.weights) && <div className="mb-2"><Notice tone="error">I pesi sommano a {num(total)}%: i calcoli tornano a 100%. <button type="button" className="btn ml-2" disabled={!(total > 0)} onClick={() => { const w = normalise(p.weights); if (w) setState({ weights: w }); }}>Riporta a 100%</button></Notice></div>}
        {p.modelError && <div className="mb-2"><Notice tone="error">{p.modelError}</Notice></div>}
        {storageFailed() && <div className="mb-2"><Notice tone="warn">Questo browser non salva i dati: le modifiche si perdono alla chiusura.</Notice></div>}
        {SLIDES.filter((s) => s.id in subs).map((s) => {
          const V = VIEW[s.id];
          // Visited slides keep their controls as you left them, without recalculating.
          return <Activity key={s.id} mode={s.id === at.id && !at.doc ? 'visible' : 'hidden'}><Boundary><V sub={subs[s.id] ?? ''} /></Boundary></Activity>;
        })}
        {at.doc && <Boundary><Dossier p={p} /></Boundary>}
      </main>
      <Method open={drawer === 'dati'} close={shut} p={p} />
      <Scenari open={drawer === 'scenari'} close={shut} p={p} />
    </Presenting></Zoom></DenseMode>
  );
}
