import { useState, type ReactNode } from 'react';
import { KindTag, NumField, Panel, Swatch } from '../components/ui';
import type { Kind } from '../data/types';

export { Panel as Card };

/** Slider and number box for the same value. The box accepts more than the slider's range. */
export function Slide({ label, value, onChange, min, max, step = 1, lo = min, hi = max, unit, color, integer, disabled, note }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number; step?: number; lo?: number; hi?: number; unit?: string; color?: string; integer?: boolean; disabled?: boolean; note?: ReactNode }) {
  return (
    <fieldset disabled={disabled} className="slide">
      <div className="flex min-w-0 flex-col">
        <span className="slide-label">{color && <Swatch color={color} />}{label}{unit && <span className="text-muted"> {unit}</span>}{note}</span>
        <input type="range" aria-label={label} min={min} max={max} step={step} value={Math.min(max, Math.max(min, value))} onChange={(e) => onChange(Number(e.target.value))} />
      </div>
      <NumField hideLabel label={`${label}, valore`} value={+value.toFixed(3)} min={lo} max={hi} step={step} integer={integer} onChange={onChange} />
    </fieldset>
  );
}

/** A headline figure. The change against the original sits under it. */
export function Kpi({ label, value, sub, tone = '', hint }: { label: string; value: string; sub?: ReactNode; tone?: string; hint?: string }) {
  return <div className="kpi" title={hint}><dt>{label}</dt><dd className={tone}>{value}</dd>{sub && <dd className="kpi-sub">{sub}</dd>}</div>;
}
export const Kpis = ({ children }: { children: ReactNode }) => <dl className="kpis" aria-live="polite">{children}</dl>;

/** One line of a figures list. Its method opens on request. */
export function Fact({ label, value, method, kind, tone = '' }: { label: string; value: ReactNode; method: string; kind?: Kind; tone?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="border-b border-line py-1 last:border-0">
      <div className="flex items-baseline justify-between gap-3"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="text-left underline decoration-line decoration-dotted underline-offset-4" title="Mostra il metodo">{label}</button><span className={`text-right font-medium ${tone}`}>{value}</span></div>
      {open && <p className="mt-0.5 text-muted">{kind && <><KindTag kind={kind} /> </>}{method}</p>}
    </li>
  );
}

/** The views inside a module. Each has its own address. */
export function Tabs({ base, at, items, right }: { base: string; at: string; items: readonly (readonly [string, string])[]; right?: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <nav aria-label="Viste del modulo" className="seg">{items.map(([id, label]) => <a key={id} href={`#/${base}/${id}`} aria-current={id === at ? 'page' : undefined}>{label}</a>)}</nav>
      {right}
    </div>
  );
}
export const signed = (n: number, s: string) => (n > 0 ? '+' : '') + s;
