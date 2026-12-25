import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { day } from '../utils/format';
import type { Portfolio } from '../utils/store';
import { dossier, href, SLIDES, step, type Place, type SlideId } from './routes';
import { restoreAll, useChanged } from './shared';

/** What stands beside the menu, from the fullest arrangement to the barest. */
const SHAPES = [['brand', 'names', 'mode'], ['brand', 'pick', 'mode'], ['brand', 'pick'], ['pick']];
/**
 * The fullest arrangement that fits on one line, so that nothing in the bar can wrap, touch or leave the screen. The pieces are
 * measured as they come out, on a copy that nobody sees: a phone can enlarge the letters alone, and no width written in the
 * style sheet would know.
 */
function useShape(show: boolean) {
  const row = useRef<HTMLDivElement>(null), ruler = useRef<HTMLDivElement>(null), [at, setAt] = useState(0);
  useLayoutEffect(() => {
    const line = row.current!, pieces = [...ruler.current!.children] as HTMLElement[];
    const fit = () => {
      const s = getComputedStyle(line), gap = parseFloat(s.columnGap), room = line.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
      const wide = Object.fromEntries(pieces.map((e) => [e.dataset.piece, Math.ceil(e.getBoundingClientRect().width)]));
      const n = SHAPES.findIndex((x) => !(show && x.includes('names')) && x.reduce((sum, k) => sum + gap + wide[k], wide.menu) <= room);
      setAt(n < 0 ? SHAPES.length - 1 : n);
    };
    const size = new ResizeObserver(fit);
    [line, ...pieces].forEach((e) => size.observe(e));
    fit();
    return () => size.disconnect();
  }, [show]);
  return { row, ruler, shape: SHAPES[at] };
}

interface Item { label: string; note: string; key?: string; act: () => void; /** The menu stays open, because this line turns into its opposite. */ stay?: boolean }
const Lines = ({ mark }: { mark: boolean }) => <><i className="lines" aria-hidden /><span className="word">Menu</span>{mark && <i className="mark" aria-hidden />}</>;
/** Everything that is not a section, behind one button. Closes with a choice, with Esc or by touching anything else. */
function More({ items, mark }: { items: Item[]; mark: boolean }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null), buttons = () => [...box.current!.querySelectorAll('button')];
  useEffect(() => {
    if (!open) return;
    const off = new AbortController(), on = { signal: off.signal, capture: true }, shut = () => setOpen(false), outside = (e: Event) => { if (!box.current!.contains(e.target as Node)) shut(); };
    document.addEventListener('pointerdown', outside, on);
    document.addEventListener('focusin', outside, on);
    window.addEventListener('hashchange', shut, on);
    // Meanwhile these keys belong to the menu: they must not turn the page behind it.
    document.addEventListener('keydown', (e) => {
      const by = { ArrowDown: 1, ArrowUp: -1, Escape: 0 }[e.key], [own, ...list] = buttons();
      if (by === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      if (by) { const i = list.indexOf(document.activeElement as HTMLButtonElement); list[i < 0 ? (by > 0 ? 0 : list.length - 1) : (i + by + list.length) % list.length].focus(); } else { shut(); own.focus(); }
    }, on);
    return () => off.abort();
  }, [open]);
  return (
    <div className="more" ref={box}>
      <button type="button" className="tool" aria-expanded={open} aria-label={`Menu${mark ? ', valori modificati' : ''}`} onClick={() => setOpen(!open)}><Lines mark={mark} /></button>
      {open && <div className="more-panel">{items.map((x) => (
        // The button takes the focus back first, so that a panel opened from here returns to it. A double click must not undo at once what it has just done.
        <button key={x.label} type="button" onClick={(e) => { if (e.detail > 1) return; if (!x.stay) { setOpen(false); buttons()[0].focus(); } x.act(); }}><span>{x.label}</span><small>{x.note}</small>{x.key && <kbd aria-hidden>{x.key}</kbd>}</button>
      ))}</div>}
    </div>
  );
}

/** One line at the top of every page: where one is, where one can go, and one menu for all the rest. */
export function Bar({ at, p, go, open }: { at: Place; p: Portfolio; go: (id: SlideId, show: boolean) => void; open: (panel: 'dati' | 'scenari') => void }) {
  const n = SLIDES.findIndex((s) => s.id === at.id), { row, ruler, shape } = useShape(at.show);
  const changed = useChanged(p), [undo, setUndo] = useState<(() => void) | null>(null);
  // The way back is offered until something else changes.
  if (undo && changed) setUndo(null);
  const real = p.basis === 'market' && !!p.market && !!p.imported;
  const here = at.doc ? 'Dossier PDF' : SLIDES[n].short, labels = [...SLIDES.map((s) => s.short as string), 'Dossier PDF'];
  const pieces: Record<string, ReactNode> = {
    brand: <strong className="brand">UNICA</strong>,
    names: <nav aria-label="Sezioni" className="mods">{SLIDES.map((s) => <a key={s.id} href={href(s.id, at.show)} aria-current={s.id === at.id && !at.doc ? 'page' : undefined}>{s.short}</a>)}</nav>,
    // The list is the one of the device. Over it stands the name alone, in a space as wide as the longest: the arrows never move.
    pick: <div className="pick">
      <button type="button" className="step is-back" aria-label={at.doc ? 'Torna alla sezione' : 'Sezione precedente'} disabled={n === 0 && !at.doc} onClick={() => go(at.doc ? at.id : step(at.id, -1), at.show)} />
      <label className="pick-name"><span aria-hidden className="pick-names">{labels.map((x) => <span key={x} className={x === here ? 'is-here' : ''}>{x}</span>)}</span>
        <select aria-label="Vai alla sezione" value={at.doc ? '' : at.id} onChange={(e) => go(e.target.value as SlideId, at.show)}>{at.doc && <option value="">Dossier PDF</option>}{SLIDES.map((s, i) => <option key={s.id} value={s.id}>{i + 1}. {s.short}</option>)}</select></label>
      <button type="button" className="step" aria-label="Sezione successiva" disabled={n === SLIDES.length - 1} onClick={() => go(step(at.id, 1), at.show)} />
    </div>,
    mode: <button type="button" className="tool mode" title={at.show ? 'Tasto Esc' : 'Tasto P'} onClick={() => go(at.id, !at.show)}>{at.show ? 'Esci' : 'Presenta'}</button>,
  };
  const items: Item[] = [
    ...(shape.includes('mode') ? [] : [{ label: at.show ? 'Esci dalla presentazione' : 'Presenta', note: at.show ? 'Tornano i comandi per modificare' : 'Una vista alla volta, senza comandi', key: 'P', act: () => go(at.id, !at.show) }]),
    { label: 'Salva e confronta', note: 'Versioni del portafoglio, una accanto all’altra', key: 'S', act: () => open('scenari') },
    { label: 'Dati e metodo', note: real ? `Prezzi ${p.own ? 'dal tuo file' : 'reali'} al ${day(p.market!.asOf)}` : 'Rischio calibrato sul report', key: 'M', act: () => open('dati') },
    at.doc ? { label: 'Torna alle sezioni', note: 'Chiude il dossier', act: () => go(at.id, false) } : { label: 'Dossier PDF', note: 'Tutte le analisi, da stampare o salvare', act: () => { location.hash = dossier(at.id); } },
    ...(undo ? [{ label: 'Annulla il ripristino', note: 'Tornano le tue modifiche', stay: true, act: () => { undo(); setUndo(null); } }]
      : changed ? [{ label: 'Ripristina i valori iniziali', note: 'Pesi, ipotesi, view, simulazione e shock', stay: true, act: () => { const back = restoreAll(); setUndo(() => back); } }] : []),
  ];
  const names = shape.includes('names');
  return (
    <header className="bar">
      <div className="wrap bar-row" ref={row}>
        {shape.filter((k) => k !== 'mode').map((k) => <div key={k} className={`at-${k}`}>{pieces[k]}</div>)}
        {at.show && <p className="fine">Progetto didattico, non consulenza finanziaria</p>}
        <div className="tools"><More items={items} mark={changed} />{shape.includes('mode') && pieces.mode}</div>
        <span role="status" className="sr-only">{undo && 'Portafoglio, ipotesi e shock sono tornati ai valori iniziali.'}</span>
      </div>
      <div className="ruler" ref={ruler} aria-hidden inert>{Object.entries(pieces).map(([k, x]) => <div key={k} data-piece={k}>{x}</div>)}<div data-piece="menu"><span className="tool"><Lines mark /></span></div></div>
      {!names && <div className="progress" role="progressbar" aria-label="Avanzamento" aria-valuemin={1} aria-valuemax={SLIDES.length} aria-valuenow={n + 1}><i style={{ transform: `scaleX(${(n + 1) / SLIDES.length})` }} /></div>}
    </header>
  );
}
