import { memo, createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { KindTag, NumField, Swatch } from '../components/ui';
import type { Kind } from '../data/types';
import { it } from '../utils/format';
import { SLIDES, type SlideId } from './routes';

/** True in presentation mode: the controls disappear and the style sheet stretches the view to one screen. */
export const Presenting = createContext(false);
export const usePresenting = () => useContext(Presenting);

const onResize = (f: () => void) => { window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); };
/** How much larger everything is drawn when presenting, so that it reads from the back of the room. Phones and tablets keep their size. */
export const useScale = (show: boolean) => { const k = useSyncExternalStore(onResize, () => (window.innerWidth < 1000 ? 1 : Math.min(28, Math.max(16, Math.min(window.innerWidth * 0.01445, window.innerHeight * 0.0257))) / 16)); return show ? k : 1; };

/**
 * How much larger than asked the letters come out: some phones enlarge the text and not the boxes around it. The drawings
 * keep that much more room for their words, and the style sheet reads it as --swell.
 */
export function useSwell() {
  const probe = useRef<HTMLElement>(null), [k, setK] = useState(1);
  useLayoutEffect(() => {
    // A line of letters asked to be a hundred pixels tall.
    const e = probe.current!, read = () => { const x = Math.max(1, e.offsetHeight / 100); setK(x); document.documentElement.style.setProperty('--swell', String(x)); }, size = new ResizeObserver(read);
    read(); size.observe(e);
    return () => size.disconnect();
  }, []);
  return [k, probe] as const;
}

/** Room for the controls beside the view, as in the style sheet: there the drawings also take the height of the window. */
export const useWide = () => useSyncExternalStore(onResize, () => window.innerWidth >= 1000);

/** A headline number of a section. */
export interface Figure { label: string; value: string; sub?: ReactNode; tone?: string; hint?: string }
/** A further question with its answer in one line; opening it shows the evidence. */
export interface Panel { id: string; title: string; answer: ReactNode; kind?: Kind; /** Called only while it is on screen, so nothing hidden is ever calculated. */ body: () => ReactNode; /** Too detailed to present. */ quiet?: boolean }

const Headline = ({ label, value, sub, tone = '', hint }: Figure) => <div className="figure" title={hint}><dt>{label}</dt><dd className={tone}>{value}</dd>{sub && <dd className="figure-sub">{sub}</dd>}</div>;

/** Brings into view what has just opened, as little as needed; again if the rest of it arrives later, until the reader does something else. */
function inSight(row: Element) {
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', next = ['pointerdown', 'wheel', 'touchmove', 'keydown'];
  const size = new ResizeObserver(() => (row.getClientRects().length ? row.scrollIntoView({ block: 'nearest', behavior }) : stop()));
  const stop = () => { size.disconnect(); next.forEach((n) => window.removeEventListener(n, stop)); };
  size.observe(row); next.forEach((n) => window.addEventListener(n, stop, { passive: true }));
}
function Ask({ title, answer, kind, body, lead }: Omit<Panel, 'id'> & { /** The kind of the view above: closed, a line says its own only if it differs. */ lead?: Kind }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="ask" open={open}>
      <summary onClick={(e) => { e.preventDefault(); setOpen(!open); if (!open) inSight(e.currentTarget.parentElement!); }}><h2>{title}</h2><span className="ask-answer">{answer}</span>{kind && (open || kind !== lead) && <KindTag kind={kind} />}</summary>
      {open && <div className="ask-body">{body()}</div>}
    </details>
  );
}

/** Going back lands where one had left: on the last view of the part before. */
const LAST = '*';
/**
 * Every section reads the same way and in the same places: what it says and at most a few figures, then one sheet with what
 * can be changed on the left, the view on the right and, under it, the further questions as lines that open.
 * A presentation shows one view at a time, chosen by name or with the up and down arrows.
 */
export function Frame({ id, nav, beyond, thesis, figures, stale, chain, title, kind, dark, pick, pickFor = 'all', controls, strip, children, panels = [], alerts = [], source, basis = [], notes = [], method }: {
  id: SlideId; /** The choice between the parts of a section that has several: it changes everything below. */ nav?: ReactNode; /** Goes to the part before or after this one, by its address; true if there is one. */ beyond?: (by: number) => boolean; /** Only when the usual sentence would not hold. */ thesis?: string; figures?: Figure[]; /** The figures belong to settings that have changed since. */ stale?: boolean; /** Figures that lead one to the next: only the last can be stale. */ chain?: Figure[];
  title: string; kind?: Kind; dark?: boolean; /** The choice of what the view shows: it stays in a presentation. */ pick?: ReactNode; /** Whether that choice also changes the further questions, or the main view alone. */ pickFor?: 'all' | 'lead'; controls?: ReactNode; /** They are few: on a wide screen they stand in one line above the view, which then takes the whole width. */ strip?: boolean; children: ReactNode; panels?: Panel[]; /** What the reader must know now. */ alerts?: string[];
  /** Where the numbers come from, in one line; then what that line does not say yet. */ source: string; basis?: [Kind, string][]; notes?: string[]; method?: ReactNode;
}) {
  const show = usePresenting(), s = SLIDES.find((x) => x.id === id)!;
  const [stage, setStage] = useState<string | null>(null), views = show ? panels.filter((x) => !x.quiet) : [], at = stage === LAST ? views.at(-1) : views.find((x) => x.id === stage), seen = at ? at.kind : kind;
  const order = ['', ...views.map((x) => x.id)], to = (by: number) => order.indexOf(at?.id ?? '') + by, next = (by: number) => { if (to(by) in order) setStage(order[to(by)] || null); else if (beyond?.(by)) window.addEventListener('hashchange', () => setStage(by < 0 ? LAST : null), { once: true }); };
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
      <header className="topic-head"><div><div className="topic-name"><h1 id={`t-${id}`} tabIndex={-1}>{s.title}</h1>{nav}</div><p>{thesis ?? s.thesis}</p></div>
        {figures && <dl className={`figures ${stale ? 'stale' : ''}`} aria-live="polite">{figures.map((x) => <Headline key={x.label} {...x} />)}</dl>}
        {chain && <ol className="chain" aria-live="polite">{chain.map((x, i) => <li key={x.label} className={stale && i === chain.length - 1 ? 'stale' : ''}><dl><Headline {...x} /></dl></li>)}</ol>}</header>
      <div className={`stage ${!controls || show ? '' : strip ? 'with-strip' : 'with-controls'}`} style={{ '--asks': panels.length + 1 + (alerts.length ? 1 : 0) } as CSSProperties}>
        <section className={`lead ${dark && !at ? 'on-dark' : ''}`}>
          <div className="lead-head">
            {views.length ? <div className="tabs" role="group" aria-label="Che cosa mostrare" title="Anche con le frecce su e giù">{[{ id: '', title }, ...views].map((x) => <button key={x.id} type="button" aria-pressed={(at?.id ?? '') === x.id} onClick={() => setStage(x.id || null)}>{x.title}</button>)}{seen && <KindTag kind={seen} />}</div>
              : <h2>{title}{kind && <KindTag kind={kind} />}</h2>}
            {(!at || pickFor === 'all') && pick}
          </div>
          {at ? <><p className="said">{at.answer}</p>{at.body()}</> : children}
        </section>
        {controls && !show && <div className="controls" role="group" aria-label="Controlli">{controls}</div>}
        {alerts.length > 0 && <ul className="alerts">{alerts.map((t) => <li key={t}><b>Attenzione</b> {t}</li>)}</ul>}
        {!show && <div className="asks">
          {panels.map(({ id: k, ...x }) => <Ask key={k} {...x} lead={kind} />)}
          <Ask title="Fonti e metodo" answer={source} body={() => <>{basis.length + notes.length > 0 && <ul className="basis" aria-label="Fonti e ipotesi">{basis.map(([k, t]) => <li key={t}><KindTag kind={k} /><span>{t}</span></li>)}{notes.map((t) => <li key={t}><b>Limite</b><span>{t}</span></li>)}</ul>}{method}</>} />
        </div>}
      </div>
    </section>
  );
}

/** A choice among the controls, with its name: above it in a column, beside it in a line. */
export const Group = ({ title, children }: { title: string; children: ReactNode }) => <div className="opt"><h2>{title}</h2>{children}</div>;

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

/** A list of choices in the space of one line, for when the controls are out of sight. It gives the arrow keys back as soon as it has served. */
export const Menu = ({ label, value, options, onChange, other }: { label: string; value?: string; options: { id: string; name: string }[]; onChange: (id: string) => void; /** What is in use when it is none of these. */ other?: string }) => (
  <select className="field" aria-label={label} value={value ?? ''} onChange={(e) => { onChange(e.target.value); e.target.blur(); }}>{value === undefined && <option value="">{other}</option>}{options.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
);

/** An amount in euros, its thousands set apart so that it can be read at a glance. The up and down arrows change it by one step. */
export function Money({ label, value, onChange, min, max, step }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number; step: number }) {
  const id = useId(), [text, setText] = useState<string | null>(null);
  // A point parts the thousands, unless one or two digits follow the only one there is.
  const read = (t: string) => { const s = t.replace(/[\s€]/g, '').replace('−', '-'), n = Number(/^[^.,]*\.\d{1,2}$/.test(s) ? s : s.replace(/\./g, '').replace(',', '.')); return s !== '' && Number.isFinite(n) && n >= min && n <= max ? n : null; };
  const type = (t: string) => { setText(t); const n = read(t); if (n !== null) onChange(n); }, bad = text !== null && read(text) === null;
  return (
    <div className="money">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="text" inputMode="decimal" className="field number" value={text ?? it(value)} aria-invalid={bad} title={bad ? `Da ${it(min)} a ${it(max)}` : undefined} onChange={(e) => type(e.target.value)} onBlur={() => setText(null)}
        onKeyDown={(e) => { const by = { ArrowUp: step, ArrowDown: -step }[e.key]; if (!by) return; e.preventDefault(); setText(null); onChange(Math.min(max, Math.max(min, value + by))); }} />
    </div>
  );
}

/** Secondary figures in a line, inside a panel. */
export const Facts = ({ items }: { items: [string, ReactNode][] }) => <dl className="facts-row">{items.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;

/** The percentage is for the eye only: read aloud, it would never stop. */
export const Working = ({ progress }: { progress: number }) => <>Calcolo in corso…{progress > 0 && <span aria-hidden> {progress}%</span>}</>;
export const signed = (n: number, s: string) => (n > 0 ? '+' : '') + s;
/** A change against the original portfolio, coloured by whether it is an improvement; not coloured when it is neither good nor bad in itself. */
export function Delta({ now, then, better, fmt }: { now: number; then: number; better?: 'up' | 'down'; fmt: (n: number) => string }) {
  const d = now - then, s = fmt(d);
  if (!/[1-9]/.test(s)) return <span className="text-muted">come l’originale</span>;
  return <span className={!better ? '' : (d > 0) === (better === 'up') ? 'text-gain' : 'text-loss'}>{signed(d, s)} sull’originale</span>;
}
/** Shown where real prices are needed and the pipeline has not run. */
export const NoMarket = ({ what }: { what: string }) => <div className="empty"><strong>Prezzi reali non presenti in questo file.</strong><span>{what} compare dopo <code>npm run data</code>, o importando i tuoi prezzi dal menu, in «Prezzi e modello». Nessun valore viene sostituito.</span></div>;

/** Redraws its content only when something in `on` changes: charts are the costly part of every section. */
export const Keep = memo(({ children }: { on: unknown[]; children: ReactNode }) => <>{children}</>, (a, b) => a.on.length === b.on.length && a.on.every((x, i) => Object.is(x, b.on[i])));

/** A plain table. Columns are figures, aligned right, unless listed in `text`. */
export function Table({ head, rows, className = '', caption, text = [0] }: { head: ReactNode[]; rows: { key: string; cells: ReactNode[]; className?: string }[]; className?: string; caption?: string; text?: number[] }) {
  const cls = (i: number) => (text.includes(i) ? '' : 'num');
  return <table className={`tbl ${className}`}>{caption && <caption className="sr-only">{caption}</caption>}<thead><tr>{head.map((h, i) => <th key={i} scope="col" className={cls(i)}>{h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.key} className={r.className}>{r.cells.map((c, i) => <td key={i} className={cls(i)}>{c}</td>)}</tr>)}</tbody></table>;
}

/** A chart with its axes named: what goes up is written above it, on the line of the legend; what goes across, under it. */
export const Named = ({ y, x, grow = 1, legend, children }: { y: string; x?: string; /** Its share of the height, next to another chart. */ grow?: number; legend?: ReactNode; children: ReactNode }) => <div className="named" style={{ flexGrow: grow }}><h3 className="axis">{y}</h3>{legend}{children}{x && <p className="axis axis-x">{x}</p>}</div>;

/** A panel that slides over the page. Closes with Esc, with its button, or by clicking outside. */
export function Drawer({ id, title, open, close, wide, children }: { id: string; title: string; open: boolean; close: () => void; wide?: boolean; /** Called only while the panel is open. */ children: () => ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = box.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={box} className={`drawer ${wide ? 'drawer-wide' : ''}`} aria-labelledby={id} onClose={close} onClick={(e) => { if (e.target === box.current) close(); }}>
      {open && <div className="drawer-body"><header><h2 id={id}>{title}</h2><button type="button" className="btn" onClick={close}>Chiudi</button></header>{children()}</div>}
    </dialog>
  );
}
