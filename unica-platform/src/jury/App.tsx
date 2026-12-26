import { Activity, Component, memo, startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Swell, Zoom } from '../charts/charts';
import { DenseMode, Notice } from '../components/ui';
import { isReconciled, normalise, totalWeight } from '../engine/portfolio';
import { num } from '../utils/format';
import { setState, storageFailed, usePortfolio } from '../utils/store';
import { Bar } from './Bar';
import { BlackLitterman } from './BlackLitterman';
import { BlackSwan } from './BlackSwan';
import { Presenting, useScale, useSwell } from './kit';
import { Dossier } from './Dossier';
import { Matrice } from './Matrice';
import { Method } from './Method';
import { MonteCarlo } from './MonteCarlo';
import { Rischio } from './Rischio';
import { dossier, href, parse, SLIDES, step, usePlace, type SlideId } from './routes';
import { Scenari } from './Scenari';
import { restoreAll } from './shared';
import { Stress } from './Stress';
import { Struttura } from './Struttura';

const VIEW: Record<SlideId, (p: { sub: string }) => ReactNode> = { struttura: Struttura, rischio: Rischio, matrice: Matrice, bl: BlackLitterman, mc: MonteCarlo, stress: Stress, swan: BlackSwan };

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <Notice tone="error">Questa sezione si è bloccata. Le altre funzionano ancora. <button type="button" className="btn ml-2" onClick={() => this.setState({ failed: false })}>Riprova</button> <button type="button" className="btn ml-1" onClick={() => { restoreAll(); this.setState({ failed: false }); }}>Ripristina i valori iniziali</button></Notice> : this.props.children; }
}

/** One section. Out of sight it is redrawn only when `at` changes: the one in use would otherwise pay for all of them. */
const Section = memo(({ id, sub }: { id: SlideId; sub: string; at: unknown }) => { const V = VIEW[id]; return <V sub={sub} />; });

export function App() {
  const at = usePlace();
  const p = usePortfolio();
  const [drawer, setDrawer] = useState<'dati' | 'scenari' | null>(null), shut = useCallback(() => setDrawer(null), []);
  const [subs, setSubs] = useState<Partial<Record<SlideId, string>>>({ [at.id]: at.sub });
  if (subs[at.id] !== at.sub) setSubs({ ...subs, [at.id]: at.sub });
  const n = SLIDES.findIndex((s) => s.id === at.id);
  const go = useCallback((id: SlideId, show: boolean) => { const now = parse(location.hash); /* The same section keeps the part that was open. */ location.hash = href(id, show, id === now.id ? now.sub : ''); }, []);
  // The sections out of sight take a new portfolio once the hand has stopped, not at every step of a slider.
  const [calm, setCalm] = useState(p);
  useEffect(() => { if (calm === p) return; const t = setTimeout(() => startTransition(() => setCalm(p)), 300); return () => clearTimeout(t); }, [calm, p]);
  const first = useRef(true);
  // The next section is prepared while nobody is doing anything, so that turning the page finds it ready.
  // Its charts wait to be seen: they need their true size, and drawn unseen they would hold back even the title.
  useEffect(() => {
    const id = SLIDES[n + 1]?.id;
    if (!id || at.doc) return;
    const t = setTimeout(() => startTransition(() => setSubs((x) => (id in x ? x : { ...x, [id]: '' }))), 900);
    return () => clearTimeout(t);
  }, [n, at.doc]);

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
  // On a touch screen a wide, flat swipe turns the section, unless it starts on something that itself moves sideways.
  useEffect(() => {
    let from: { x: number; y: number; t: number } | null = null;
    const down = (e: TouchEvent) => { const t = e.touches[0], own = (e.target as Element).closest?.('input, select, canvas, dialog, .bar, .chart, .track, .slide, .scroll-x, [role=application]'); from = e.touches.length === 1 && !own && !drawer ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null; };
    const up = (e: TouchEvent) => {
      const t = e.changedTouches[0], dx = from ? t.clientX - from.x : 0, dy = from ? Math.abs(t.clientY - from.y) : 0, { id, show, doc } = parse(location.hash);
      if (from && !doc && Math.abs(dx) > 70 && dy < Math.abs(dx) / 3 && e.timeStamp - from.t < 600) go(step(id, dx < 0 ? 1 : -1), show);
      from = null;
    };
    document.addEventListener('touchstart', down, { passive: true });
    document.addEventListener('touchend', up, { passive: true });
    return () => { document.removeEventListener('touchstart', down); document.removeEventListener('touchend', up); };
  }, [go, drawer]);
  const scale = useScale(at.show), [swell, probe] = useSwell();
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
  return (
    <DenseMode><Zoom value={scale}><Swell value={swell}><Presenting value={at.show}>
      <i ref={probe} className="probe" aria-hidden>0</i>
      <Bar at={at} p={p} go={go} open={setDrawer} />
      <main className="wrap">
        {!isReconciled(p.weights) && <div className="mb-2"><Notice tone="error">I pesi sommano a {num(total)}%: i calcoli riprendono quando la somma è 100%. <button type="button" className="btn ml-2" disabled={!(total > 0)} onClick={() => { const w = normalise(p.weights); if (w) setState({ weights: w }); }}>Riporta a 100%</button></Notice></div>}
        {p.modelError && <div className="mb-2"><Notice tone="error">{p.modelError}</Notice></div>}
        {storageFailed() && <div className="mb-2"><Notice tone="warn">Questo browser non salva i dati: le modifiche si perdono alla chiusura.</Notice></div>}
        {SLIDES.filter((s) => s.id in subs).map((s) => {
          const seen = s.id === at.id && !at.doc;
          // Visited slides keep their controls as you left them, without recalculating.
          return <Activity key={s.id} mode={seen ? 'visible' : 'hidden'}><Boundary><Section id={s.id} sub={subs[s.id] ?? ''} at={seen ? {} : calm} /></Boundary></Activity>;
        })}
        {at.doc && <Boundary><Dossier p={p} /></Boundary>}
      </main>
      <Method open={drawer === 'dati'} close={shut} p={p} />
      <Scenari open={drawer === 'scenari'} close={shut} p={p} />
    </Presenting></Swell></Zoom></DenseMode>
  );
}
