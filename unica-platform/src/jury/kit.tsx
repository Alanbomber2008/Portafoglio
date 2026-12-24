import { memo, createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { KindTag, NumField, Swatch } from '../components/ui';
import type { Kind } from '../data/types';
import { SLIDES, type SlideId } from './routes';

/** True in presentation mode: the controls disappear and the style sheet stretches the view to one screen. */
export const Presenting = createContext(false);
export const usePresenting = () => useContext(Presenting);

const onResize = (f: () => void) => { window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); };
/** How much larger everything is drawn when presenting, so that it reads from the back of the room. Phones and tablets keep their size. */
export const useScale = (show: boolean) => { const k = useSyncExternalStore(onResize, () => (window.innerWidth < 1000 ? 1 : Math.min(26, Math.max(16, Math.min(window.innerWidth * 0.012, window.innerHeight * 0.021))) / 16)); return show ? k : 1; };

/** A headline number of a section. */
export interface Figure { label: string; value: string; sub?: ReactNode; tone?: string; hint?: string }
/** A further question with its answer in one line; opening it shows the evidence. */
export interface Panel { id: string; title: string; answer: ReactNode; kind?: Kind; /** Called only while it is on screen, so nothing hidden is ever calculated. */ body: () => ReactNode; /** Too detailed to present. */ quiet?: boolean }

const Headline = ({ label, value, sub, tone = '', hint }: Figure) => <div className="figure" title={hint}><dt>{label}</dt><dd className={tone}>{value}</dd>{sub && <dd className="figure-sub">{sub}</dd>}</div>;

function Ask({ title, answer, kind, body }: Omit<Panel, 'id'>) {
  const [open, setOpen] = useState(false);
  return (
    <details className="ask" open={open}>
      <summary onClick={(e) => { e.preventDefault(); setOpen(!open); }}><h2>{title}</h2><span className="ask-answer">{answer}</span>{kind && <KindTag kind={kind} />}</summary>
      {open && <div className="ask-body">{body()}</div>}
    </details>
  );
}

/**
 * Every section reads the same way: what it says, at most a few figures, one view with its controls, then the further
 * questions as lines that open. A presentation shows one view at a time, chosen by name or with the up and down arrows.
 */
export function Frame({ id, thesis, figures, stale, chain, title, kind, dark, pick, pickFor = 'all', controls, children, panels = [], alerts = [], source, basis, notes = [], method }: {
  id: SlideId; /** Only when the usual sentence would not hold. */ thesis?: string; figures?: Figure[]; /** The figures belong to settings that have changed since. */ stale?: boolean; /** Figures that lead one to the next: only the last can be stale. */ chain?: Figure[];
  title: string; kind?: Kind; dark?: boolean; /** The choice of what the view shows: it stays in a presentation. */ pick?: ReactNode; /** Whether that choice also changes the further questions, or the main view alone. */ pickFor?: 'all' | 'lead'; controls?: ReactNode; children: ReactNode; panels?: Panel[]; /** What the reader must know now. */ alerts?: string[];
  /** Where the numbers come from, in one line and then in full. */ source: string; basis: [Kind, string][]; notes?: string[]; method?: ReactNode;
}) {
  const show = usePresenting(), s = SLIDES.find((x) => x.id === id)!;
  const [stage, setStage] = useState<string | null>(null), views = show ? panels.filter((x) => !x.quiet) : [], at = views.find((x) => x.id === stage), seen = at ? at.kind : kind;
  const order = ['', ...views.map((x) => x.id)], now = order.indexOf(at?.id ?? ''), next = (by: number) => setStage(order[Math.min(order.length - 1, Math.max(0, now + by))] || null);
  useEffect(() => {
    if (!show) { setStage(null); return; }
    const key = (e: KeyboardEvent) => {
      const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!by || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input, select, textarea, dialog, [role=application]')) return;
      e.preventDefault(); next(by);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  return (
    <section className="topic" aria-labelledby={`t-${id}`}>
      <header className="topic-head"><div><h1 id={`t-${id}`} tabIndex={-1}>{s.title}</h1><p>{thesis ?? s.thesis}</p></div>
        {figures && <dl className={`figures ${stale ? 'stale' : ''}`} aria-live="polite">{figures.map((x) => <Headline key={x.label} {...x} />)}</dl>}</header>
      {chain && <ol className="chain" aria-live="polite">{chain.map((x, i) => <li key={x.label} className={stale && i === chain.length - 1 ? 'stale' : ''}><dl><Headline {...x} /></dl></li>)}</ol>}
      <div className={`stage ${controls && !show ? 'with-controls' : ''}`}>
        <section className={`lead ${dark && !at ? 'on-dark' : ''}`}>
          <div className="lead-head">
            {views.length ? <div className="tabs" role="group" aria-label="Che cosa mostrare" title="Anche con le frecce su e giù">{[{ id: '', title }, ...views].map((x) => <button key={x.id} type="button" aria-pressed={(at?.id ?? '') === x.id} onClick={() => setStage(x.id || null)}>{x.title}</button>)}{seen && <KindTag kind={seen} />}</div>
              : <h2>{title}{kind && <KindTag kind={kind} />}</h2>}
            {(!at || pickFor === 'all') && pick}
          </div>
          {at ? at.body() : children}
        </section>
        {controls && !show && <div className="controls" role="group" aria-label="Controlli">{controls}</div>}
        {!show && <div className="asks">
          {alerts.length > 0 && <ul className="alerts">{alerts.map((t) => <li key={t}><b>Attenzione</b> {t}</li>)}</ul>}
          {panels.map(({ id: k, ...x }) => <Ask key={k} {...x} />)}
          <Ask title="Fonti e metodo" answer={source} body={() => <><ul className="basis" aria-label="Fonti e ipotesi">{basis.map(([k, t]) => <li key={t}><KindTag kind={k} /><span>{t}</span></li>)}{notes.map((t) => <li key={t}><b>Limite</b><span>{t}</span></li>)}</ul>{method}</>} />
        </div>}
      </div>
    </section>
  );
}

/** Slider and number box for the same value. The box accepts more than the slider's range. */
export function Slide({ label, value, onChange, min, max, step = 1, lo = min, hi = max, unit, color, integer, disabled }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number; step?: number; lo?: number; hi?: number; unit?: string; color?: string; integer?: boolean; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled} className="slide">
      <span className="slide-label">{color && <Swatch color={color} />}{label}{unit && <span className="text-muted"> {unit}</span>}</span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))} onChange={(e) => onChange(Number(e.target.value))} />
      <NumField hideLabel label={`${label}, valore`} value={+value.toFixed(3)} min={lo} max={hi} step={step} integer={integer} onChange={onChange} />
    </fieldset>
  );
}

/** Secondary figures in a line, inside a panel. */
export const Facts = ({ items }: { items: [string, ReactNode][] }) => <dl className="facts-row">{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

/** The percentage is for the eye only: read aloud, it would never stop. */
export const Working = ({ progress }: { progress: number }) => <>Calcolo in corso…{progress > 0 && <span aria-hidden> {progress}%</span>}</>;
export const signed = (n: number, s: string) => (n > 0 ? '+' : '') + s;
/** A change against the original portfolio, coloured by whether it is an improvement. */
export function Delta({ now, then, better, fmt }: { now: number; then: number; better: 'up' | 'down'; fmt: (n: number) => string }) {
  const d = now - then, s = fmt(d);
  if (!/[1-9]/.test(s)) return <span className="text-muted">come l’originale</span>;
  return <span className={(d > 0) === (better === 'up') ? 'text-gain' : 'text-loss'}>{signed(d, s)} sull’originale</span>;
}
/** Shown where real prices are needed and the pipeline has not run. */
export const NoMarket = ({ what }: { what: string }) => <div className="empty"><strong>Prezzi reali non presenti in questo file.</strong><span>{what} compare dopo <code>npm run data</code>, o importando i tuoi prezzi dal pannello Dati. Nessun valore viene sostituito.</span></div>;

/** Redraws its content only when something in `on` changes: charts are the costly part of every section. */
export const Keep = memo(({ children }: { on: unknown[]; children: ReactNode }) => <>{children}</>, (a, b) => a.on.length === b.on.length && a.on.every((x, i) => Object.is(x, b.on[i])));

/** A plain table. Columns are figures, aligned right, unless listed in `text`. */
export function Table({ head, rows, className = '', caption, text = [0] }: { head: ReactNode[]; rows: { key: string; cells: ReactNode[]; className?: string }[]; className?: string; caption?: string; text?: number[] }) {
  const cls = (i: number) => (text.includes(i) ? '' : 'num');
  return <table className={`tbl ${className}`}>{caption && <caption className="sr-only">{caption}</caption>}<thead><tr>{head.map((h, i) => <th key={i} scope="col" className={cls(i)}>{h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.key} className={r.className}>{r.cells.map((c, i) => <td key={i} className={cls(i)}>{c}</td>)}</tr>)}</tbody></table>;
}

/** A panel that slides over the page. Closes with Esc, with its button, or by clicking outside. */
export function Drawer({ id, title, open, close, wide, children }: { id: string; title: string; open: boolean; close: () => void; wide?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = box.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={box} className={`drawer ${wide ? 'drawer-wide' : ''}`} aria-labelledby={id} onClose={close} onClick={(e) => { if (e.target === box.current) close(); }}>
      {open && <div className="drawer-body"><header><h2 id={id}>{title}</h2><button type="button" className="btn" onClick={close}>Chiudi</button></header>{children}</div>}
    </dialog>
  );
}
