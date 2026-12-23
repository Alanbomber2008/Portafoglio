import { memo, createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { NumField, Swatch } from '../components/ui';
import { SLIDES, type SlideId } from './routes';

/** True in presentation mode. Slides use it to size charts; hiding the controls is done here. */
export const Presenting = createContext(false);
export const usePresenting = () => useContext(Presenting);

const onResize = (f: () => void) => { window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); };
/** Chart height: fixed when exploring, the rest of the screen when presenting. `rem` matches jury.css. */
export function useHeight(base: number, taken = 0) {
  const show = usePresenting(), size = useSyncExternalStore(onResize, () => `${window.innerWidth}x${window.innerHeight}`), [w, h] = size.split('x').map(Number);
  if (!show || w < 1000) return base;
  const rem = Math.min(26, Math.max(16, Math.min(w * 0.012, h * 0.021)));
  return Math.max(280, Math.round(h - (19.5 + taken) * rem));
}

/**
 * Every slide has the same four parts: thesis, figures, chart with its controls, and the method on request.
 * `pick` is the one choice that also belongs in a presentation; `controls` are for exploring only.
 */
export function Frame({ id, thesis, kpis, pick, controls, children, details }: { id: SlideId; /** Only when the usual sentence would not hold. */ thesis?: string; kpis: ReactNode; pick?: ReactNode; controls?: ReactNode; children: ReactNode; details?: ReactNode }) {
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
      {details && !show && <details className="more"><summary>Dettagli e formule</summary><div className="more-body">{details}</div></details>}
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
  return <div className="kpi" title={hint}><dt>{label}</dt><dd className={tone}>{value}</dd>{sub && <dd className="kpi-sub">{sub}</dd>}</div>;
}
export const Kpis = ({ children }: { children: ReactNode }) => <dl className="kpis" aria-live="polite">{children}</dl>;

export const Card = ({ title, right, children, className = '' }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`panel ${className}`}><div className="card-head"><h2>{title}</h2>{right}</div>{children}</section>
);
export const signed = (n: number, s: string) => (n > 0 ? '+' : '') + s;
/** A change against the original portfolio, coloured by whether it is an improvement. */
export function Delta({ now, then, better, fmt }: { now: number; then: number; better: 'up' | 'down'; fmt: (n: number) => string }) {
  const d = now - then, s = fmt(d);
  if (!/[1-9]/.test(s)) return <span className="text-muted">come l’originale</span>;
  return <span className={(d > 0) === (better === 'up') ? 'text-gain' : 'text-loss'}>{signed(d, s)} sull’originale</span>;
}
/** Shown where real prices are needed and the pipeline has not run. */
export const NoMarket = ({ what }: { what: string }) => <div className="empty"><strong>Prezzi reali non presenti in questo file.</strong><span>{what} compare dopo <code>npm run data</code>. Nessun valore viene sostituito.</span></div>;

/** Redraws its content only when something in `on` changes: charts are the costly part of every slide. */
export const Keep = memo(({ children }: { on: unknown[]; children: ReactNode }) => <>{children}</>, (a, b) => a.on.length === b.on.length && a.on.every((x, i) => Object.is(x, b.on[i])));
