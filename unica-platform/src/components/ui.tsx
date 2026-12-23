import { useEffect, useId, useState, type ReactNode } from 'react';
import { SOURCES } from '../data/portfolio';
import type { Kind, SourceId } from '../data/types';

const KINDS: Record<Kind, { label: string; cls: string; tip: string }> = {
  actual: { label: 'Actual', cls: 'border-navy text-navy', tip: 'A fact of the mandate or of the published allocation.' },
  historical: { label: 'Historical', cls: 'border-[#4d5b72] text-[#3d4a60]', tip: 'Market history, or a replay of today’s weights over it.' },
  estimated: { label: 'Estimated', cls: 'border-golddeep text-golddeep', tip: 'A model estimate, not an observation.' },
  assumed: { label: 'Assumed', cls: 'border-golddeep text-golddeep border-dashed', tip: 'A judgement or an input that someone chose.' },
  simulated: { label: 'Simulated', cls: 'border-[#6a4596] text-[#6a4596]', tip: 'Output of a random simulation. Not a forecast.' },
  hypothetical: { label: 'Hypothetical', cls: 'border-[#6a4596] text-[#6a4596] border-dashed', tip: 'A what-if that has not happened.' },
  unavailable: { label: 'Not available', cls: 'border-[#8b94a3] text-muted border-dashed', tip: 'Cannot be calculated from the data available.' },
};

export function KindTag({ kind }: { kind: Kind }) {
  const k = KINDS[kind];
  return <span title={k.tip} className={`inline-block border px-1.5 font-sans py-px text-[0.74rem] leading-tight font-medium whitespace-nowrap rounded-[2px] ${k.cls}`}>{k.label}</span>;
}
export const KIND_LIST = Object.entries(KINDS) as [Kind, (typeof KINDS)[Kind]][];

export function Page({ title, lede, actions, children }: { title: string; lede?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${title} – UNICA Portfolio Intelligence`; }, [title]);
  return (
    <div className="mx-auto max-w-[1360px] px-4 pt-6 pb-16 sm:px-6 lg:px-9 lg:pt-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="text-[2rem] sm:text-[2.35rem]">{title}</h1>
          {lede && <p className="mt-1.5 max-w-[72ch] text-muted">{lede}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      <div className="grid gap-5">{children}</div>
    </div>
  );
}

export function Panel({ title, kind, right, note, children, className = '' }: { title: string; kind?: Kind; right?: ReactNode; note?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel ${className}`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="flex flex-wrap items-center gap-x-2.5 text-[1.28rem]">{title}{kind && <KindTag kind={kind} />}</h2>
        {right}
      </div>
      {children}
      {note && <p className="mt-3 max-w-[90ch] text-[0.86rem] text-muted">{note}</p>}
    </section>
  );
}

/** A figure with its provenance one click away. */
export function Metric({ label, value, kind, method, source, tone, compare }: { label: string; value: string; kind: Kind; method: string; source: SourceId; tone?: 'gain' | 'loss'; compare?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="border-b border-line py-2">
      <div className="flex items-center gap-3">
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-2 text-left" title="Show source and method">
          <span className="text-ink underline decoration-line decoration-dotted underline-offset-4">{label}</span>
          <KindTag kind={kind} />
        </button>
        <span className="text-right">
          <span className={`leading-none ${kind === 'unavailable' ? 'text-[0.92rem]' : 'font-serif text-[1.32rem]'} ${kind === 'unavailable' ? 'text-muted' : tone === 'gain' ? 'text-gain' : tone === 'loss' ? 'text-loss' : ''}`}>{value}</span>
          {compare && <span className="block text-[0.8rem] text-muted">{compare}</span>}
        </span>
      </div>
      {open && <p id={id} className="mt-1.5 max-w-[62ch] text-[0.86rem] text-muted">{method} <span className="text-ink">Source: {SOURCES[source].name}.</span></p>}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex flex-wrap overflow-hidden rounded-[3px] border border-[#b9c1ce]">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}
          className={`border-r border-[#b9c1ce] px-3 py-1.5 text-[0.87rem] font-medium last:border-r-0 ${o.id === value ? 'bg-navy text-white' : 'bg-paper hover:bg-[#f1f4f9]'}`}>{o.label}</button>
      ))}
    </div>
  );
}

/** Number input that lets people clear and retype, and only reports valid numbers. */
export function NumField({ value, onChange, label, min = -Infinity, max = Infinity, step = 0.1, suffix, hideLabel, integer, className = '' }: { value: number; onChange: (n: number) => void; label: string; min?: number; max?: number; step?: number; suffix?: string; hideLabel?: boolean; integer?: boolean; className?: string }) {
  const show = (n: number) => String(+n.toFixed(4));
  const [text, setText] = useState(show(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) { setSeen(value); if (Number(text) !== value) setText(show(value)); }
  const parse = (t: string) => { const n = Number(t.replace(',', '.')); return t.trim() !== '' && Number.isFinite(n) && n >= min && n <= max && (!integer || Number.isInteger(n)) ? n : null; };
  const bad = parse(text) === null;
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1 block text-[0.86rem] text-muted'}>{label}{suffix && !hideLabel ? ` (${suffix})` : ''}</label>
      <input id={id} className="field text-right" inputMode="decimal" type="number" step={step} min={Number.isFinite(min) ? min : undefined} max={Number.isFinite(max) ? max : undefined} value={text} aria-invalid={bad}
        onChange={(e) => { setText(e.target.value); const n = parse(e.target.value); if (n !== null) { setSeen(n); onChange(n); } }}
        onBlur={() => bad && setText(show(value))} />
      {bad && !hideLabel && <span className="mt-0.5 block text-[0.8rem] text-loss">Enter {integer ? 'a whole number' : 'a number'}{Number.isFinite(min) && Number.isFinite(max) ? ` from ${min.toLocaleString('en-GB')} to ${max.toLocaleString('en-GB')}` : Number.isFinite(min) ? ` of at least ${min.toLocaleString('en-GB')}` : ''}.</span>}
    </div>
  );
}

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'warn' | 'error'; title?: string; children: ReactNode }) {
  const c = tone === 'error' ? 'border-loss bg-[#fdf4f3]' : tone === 'warn' ? 'border-gold bg-goldwash' : 'border-navy bg-[#f0f4fa]';
  return <div role={tone === 'error' ? 'alert' : undefined} className={`border-l-4 px-4 py-3 text-[0.94rem] ${c}`}>{title && <strong className="mb-0.5 block font-semibold">{title}</strong>}{children}</div>;
}

export function CheckRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <li className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 last:border-0">
      <span><span aria-hidden className={`mr-2 inline-block w-3 font-bold ${ok ? 'text-gain' : 'text-loss'}`}>{ok ? '✓' : '✕'}</span><span className="sr-only">{ok ? 'Met: ' : 'Not met: '}</span>{label}</span>
      <span className={ok ? 'text-muted' : 'font-medium text-loss'}>{detail}</span>
    </li>
  );
}
export const Swatch = ({ color }: { color: string }) => <span aria-hidden className="mr-2 inline-block size-2.5 shrink-0 max-sm:float-left max-sm:mt-[0.42em] rounded-[1px]" style={{ background: color }} />;
export const Scroll = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div tabIndex={0} className={`relative overflow-x-auto ${className}`}>{children}</div>;
export const signTone = (x: number) => (x > 1e-9 ? 'text-gain' : x < -1e-9 ? 'text-loss' : '');
