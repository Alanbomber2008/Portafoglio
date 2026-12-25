import { it } from '../utils/format';
import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { SOURCES } from '../data/portfolio';
import type { Kind, SourceId } from '../data/types';

const KINDS: Record<Kind, { label: string; cls: string; tip: string }> = {
  actual: { label: 'Effettivo', cls: 'border-navy text-navy', tip: 'Un dato del mandato o dell’allocazione pubblicata.' },
  historical: { label: 'Storico', cls: 'border-[#4d5b72] text-[#3d4a60]', tip: 'Storia di mercato, oppure i pesi di oggi applicati al passato.' },
  estimated: { label: 'Stimato', cls: 'border-golddeep text-golddeep', tip: 'Una stima del modello, non un’osservazione.' },
  assumed: { label: 'Ipotizzato', cls: 'border-golddeep text-golddeep border-dashed', tip: 'Un giudizio o un valore scelto da qualcuno.' },
  simulated: { label: 'Simulato', cls: 'border-[#6a4596] text-[#6a4596]', tip: 'Risultato di una simulazione casuale. Non è una previsione.' },
  hypothetical: { label: 'Ipotetico', cls: 'border-[#6a4596] text-[#6a4596] border-dashed', tip: 'Un “che cosa succederebbe se” che non è avvenuto.' },
  unavailable: { label: 'Non disponibile', cls: 'border-[#8b94a3] text-muted border-dashed', tip: 'Non calcolabile con i dati disponibili.' },
};

export function KindTag({ kind }: { kind: Kind }) {
  const k = KINDS[kind];
  return <span title={k.tip} className={`kind inline-block rounded-full border px-2 py-0.5 align-middle font-sans text-[0.82rem] leading-tight font-medium tracking-normal whitespace-nowrap ${k.cls}`}>{k.label}</span>;
}
export const KIND_LIST = Object.entries(KINDS) as [Kind, (typeof KINDS)[Kind]][];

/** The jury version: no page headers, notes behind a button, one compact scale. */
const Dense = createContext(false);
export const DenseMode = ({ children }: { children: ReactNode }) => <Dense value>{children}</Dense>;
export const useDense = () => useContext(Dense);

export function Page({ title, lede, actions, children }: { title: string; lede?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const dense = useDense();
  useEffect(() => { document.title = `${title} – UNICA Portfolio Intelligence`; }, [title]);
  if (dense) return <div className="dense-page grid gap-2.5">{actions && <div className="flex flex-wrap justify-end gap-1.5">{actions}</div>}{children}</div>;
  return (
    <div className="mx-auto max-w-[1288px] px-4 pt-12 pb-20 sm:px-6 lg:pt-16">
      <header className="mx-auto mb-12 max-w-[820px] text-center">
        <h1 className="text-[clamp(2.5rem,5.4vw,4rem)] leading-[1.06]">{title}</h1>
        {lede && <p className="mx-auto mt-4 max-w-[58ch] text-[1.15rem] text-balance text-muted">{lede}</p>}
        {actions && <div className="mt-6 flex flex-wrap justify-center gap-2.5">{actions}</div>}
      </header>
      <div className="grid gap-5">{children}</div>
    </div>
  );
}

export function Panel({ id, title, kind, right, note, children, className = '' }: { id?: string; title: string; kind?: Kind; right?: ReactNode; note?: ReactNode; children: ReactNode; className?: string }) {
  const dense = useDense();
  const [open, setOpen] = useState(false);
  return (
    <section id={id} className={`anchor panel ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[1.5rem]">{title}{kind && <KindTag kind={kind} />}{dense && note && <button type="button" className="info" aria-expanded={open} aria-label={`Nota: ${title}`} onClick={() => setOpen(!open)}>i</button>}</h2>
        {right}
      </div>
      {children}
      {note && (!dense || open) && <p className="mt-3 max-w-[90ch] text-[0.86rem] text-muted">{note}</p>}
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
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-2 text-left" title="Mostra fonte e metodo">
          <span className="text-ink underline decoration-line decoration-dotted underline-offset-4">{label}</span>
          <KindTag kind={kind} />
        </button>
        <span className="text-right">
          <span className={`leading-none ${kind === 'unavailable' ? 'text-[0.92rem]' : 'font-serif text-[1.32rem]'} ${kind === 'unavailable' ? 'text-muted' : tone === 'gain' ? 'text-gain' : tone === 'loss' ? 'text-loss' : ''}`}>{value}</span>
          {compare && <span className="block text-[0.82rem] text-muted">{compare}</span>}
        </span>
      </div>
      {open && <p id={id} className="mt-1.5 max-w-[62ch] text-[0.86rem] text-muted">{method} <span className="text-ink">Fonte: {SOURCES[source].name}.</span></p>}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="seg">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

/** A number as people here write it: a comma for the decimals. In whole numbers a point can only part the thousands. */
const read = (t: string, whole?: boolean) => { const s = t.replace(/\s/g, '').replace('−', '-'); return s === '' ? NaN : Number(whole ? s.replace(/\.(?=\d{3}(?!\d))/g, '') : s.replace(',', '.')); };
/** Number input that lets people clear and retype, and only reports valid numbers. The up and down arrows change it by one step. */
export function NumField({ value, onChange, label, min = -Infinity, max = Infinity, step = 0.1, suffix, hideLabel, integer, className = '' }: { value: number; onChange: (n: number) => void; label: string; min?: number; max?: number; step?: number; suffix?: string; hideLabel?: boolean; integer?: boolean; className?: string }) {
  const show = (n: number) => String(+n.toFixed(4)).replace('.', ',').replace('-', '−');
  const [text, setText] = useState(show(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) { setSeen(value); if (read(text, integer) !== value) setText(show(value)); }
  const parse = (t: string) => { const n = read(t, integer); return Number.isFinite(n) && n >= min && n <= max && (!integer || Number.isInteger(n)) ? n : null; };
  const bad = parse(text) === null;
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1 block text-[0.86rem] text-muted'}>{label}{suffix && !hideLabel ? ` (${suffix})` : ''}</label>
      <input id={id} className="field number" type="text" inputMode={integer && min >= 0 ? 'numeric' : min >= 0 ? 'decimal' : 'text'} autoComplete="off" value={text} aria-invalid={bad}
        onKeyDown={(e) => { const by = { ArrowUp: step, ArrowDown: -step }[e.key]; if (!by || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); onChange(Math.min(max, Math.max(min, +(value + by).toFixed(6)))); }}
        onChange={(e) => { setText(e.target.value); const n = parse(e.target.value); if (n !== null) { setSeen(n); onChange(n); } }}
        onBlur={() => bad && setText(show(value))} />
      {bad && !hideLabel && <span className="mt-0.5 block text-[0.82rem] text-loss">Inserisci {integer ? 'un numero intero' : 'un numero'}{Number.isFinite(min) && Number.isFinite(max) ? ` da ${it(min)} a ${it(max)}` : Number.isFinite(min) ? ` non inferiore a ${it(min)}` : ''}.</span>}
    </div>
  );
}

export function Notice({ tone = 'info', title, children }: { tone?: 'info' | 'warn' | 'error'; title?: string; children: ReactNode }) {
  const c = tone === 'error' ? 'bg-[#fbecea]' : tone === 'warn' ? 'bg-goldwash' : 'bg-[#e4eef8]';
  return <div role={tone === 'error' ? 'alert' : undefined} className={`notice rounded-[14px] px-5 py-4 text-[0.96rem] text-[#10243a] ${c}`}>{title && <strong className="mb-0.5 block font-semibold">{title}</strong>}{children}</div>;
}

export function CheckRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <li className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 last:border-0">
      <span><span aria-hidden className={`mr-2 inline-block w-3 font-bold ${ok ? 'text-gain' : 'text-loss'}`}>{ok ? '✓' : '✕'}</span><span className="sr-only">{ok ? 'Rispettato: ' : 'Non rispettato: '}</span>{label}</span>
      <span className={ok ? 'text-muted' : 'font-medium text-loss'}>{detail}</span>
    </li>
  );
}
export const Swatch = ({ color }: { color: string }) => <span aria-hidden className="mr-2 inline-block size-2.5 shrink-0 max-sm:float-left max-sm:mt-[0.42em] rounded-full" style={{ background: color }} />;
export const Scroll = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div tabIndex={0} className={`scroll-x relative overflow-x-auto ${className}`}>{children}</div>;
export const signTone = (x: number) => (x > 1e-9 ? 'text-gain' : x < -1e-9 ? 'text-loss' : '');
