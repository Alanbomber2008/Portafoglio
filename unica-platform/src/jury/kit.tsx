import { memo, createContext, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { KindTag, NumField, Swatch } from '../components/ui';
import type { Kind } from '../data/types';
import { SLIDES, type SlideId } from './routes';

/** True in presentation mode: the controls disappear and the style sheet stretches the section to one screen. */
export const Presenting = createContext(false);
export const usePresenting = () => useContext(Presenting);

const onResize = (f: () => void) => { window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); };
/** How much larger everything is drawn when presenting, so that it reads from the back of the room. Phones and tablets keep their size. */
export const useScale = (show: boolean) => { const k = useSyncExternalStore(onResize, () => (window.innerWidth < 1000 ? 1 : Math.min(26, Math.max(16, Math.min(window.innerWidth * 0.012, window.innerHeight * 0.021))) / 16)); return show ? k : 1; };

/**
 * Every section has the same parts: thesis, figures, charts with their controls, where the numbers come from, and the
 * method on request. `pick` is the one choice that also belongs in a presentation; `controls` are for exploring only.
 */
export function Frame({ id, thesis, kpis, pick, controls, children, details, basis = [], cautions = [] }: { id: SlideId; /** Only when the usual sentence would not hold. */ thesis?: string; kpis: ReactNode; pick?: ReactNode; controls?: ReactNode; children: ReactNode; details?: ReactNode; /** Sources and assumptions, each with its kind. */ basis?: [Kind, string][]; cautions?: string[] }) {
  const show = usePresenting();
  const s = SLIDES.find((x) => x.id === id)!;
  return (
    <section className="topic" aria-labelledby={`t-${id}`}>
      <header className="topic-head"><div><h1 id={`t-${id}`} tabIndex={-1}>{s.title}</h1><p>{thesis ?? s.thesis}</p></div>{pick}</header>
      {kpis}
      <div className={`stage ${controls && !show ? 'with-controls' : ''}`}>
        {controls && !show && <div className="controls" role="group" aria-label="Controlli">{controls}</div>}
        <div className="view">{children}</div>
      </div>
      {basis.length > 0 && !show && <ul className="basis" aria-label="Fonti e ipotesi">{basis.map(([k, t]) => <li key={t}><KindTag kind={k} /><span>{t}</span></li>)}{cautions.map((t) => <li key={t} className="caution"><b>Attenzione</b><span>{t}</span></li>)}</ul>}
      {details && !show && <details className="more"><summary>Metodo e formule</summary><div className="more-body">{details}</div></details>}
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

export function Kpi({ label, value, sub, tone = '', hint }: { label: string; value: string; sub?: ReactNode; tone?: string; hint?: string }) {
  return <div className="kpi" title={hint}><dt>{label}</dt><dd className={tone}>{value}</dd>{sub && <dd className="kpi-sub">{typeof sub === 'string' ? <span className="text-muted">{sub}</span> : sub}</dd>}</div>;
}
/** `stale`: the figures belong to settings that have changed since. */
export const Kpis = ({ children, stale }: { children: ReactNode; stale?: boolean }) => <dl className={`kpis ${stale ? 'stale' : ''}`} aria-live="polite">{children}</dl>;

export const Card = ({ title, kind, right, children, className = '' }: { title: string; /** What sort of numbers it holds: observed, estimated, simulated, invented. */ kind?: Kind; right?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`panel ${className}`}><div className="card-head"><h2>{title}{kind && <KindTag kind={kind} />}</h2>{right}</div>{children}</section>
);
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

/** Redraws its content only when something in `on` changes: charts are the costly part of every slide. */
export const Keep = memo(({ children }: { on: unknown[]; children: ReactNode }) => <>{children}</>, (a, b) => a.on.length === b.on.length && a.on.every((x, i) => Object.is(x, b.on[i])));

/** A plain table: rows of cells, the first column being text. */
export function Table({ head, rows, className = '', caption }: { head: ReactNode[]; rows: { key: string; cells: ReactNode[]; className?: string }[]; className?: string; caption?: string }) {
  return <table className={`tbl ${className}`}>{caption && <caption className="sr-only">{caption}</caption>}<thead><tr>{head.map((h, i) => <th key={i} scope="col" className={i ? 'num' : ''}>{h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.key} className={r.className}>{r.cells.map((c, i) => <td key={i} className={i ? 'num' : ''}>{c}</td>)}</tr>)}</tbody></table>;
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
