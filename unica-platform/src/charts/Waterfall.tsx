import { Fragment } from 'react';
import { Swatch } from '../components/ui';

export interface Step { id: string; name: string; color: string; value: number; /** Shown before the figure, such as the price change behind it. */ note?: string; items?: Step[] }
/**
 * How single contributions add up to a result. Each bar starts where the previous one ended; opening a step shows
 * what it is made of along the same scale. Plain elements rather than a canvas, so it can be read, tapped and printed.
 */
export function Waterfall({ steps, total, totalName = 'Totale', fmt, open, onOpen }: { steps: Step[]; total: number; totalName?: string; fmt: (n: number) => string; open?: string | null; onOpen?: (id: string | null) => void }) {
  let run = 0;
  const rows = steps.map((s) => { const from = run; run += s.value; let sub = from; return { ...s, from, to: run, items: (s.items ?? []).map((q) => { const a = sub; sub += q.value; return { ...q, from: a, to: sub }; }) }; });
  const ends = [0, total, ...rows.flatMap((r) => [r.to, ...(open === r.id ? r.items.map((q) => q.to) : [])])], lo = Math.min(...ends), hi = Math.max(...ends), span = hi - lo || 1, at = (x: number) => ((x - lo) / span) * 100;
  const bar = (a: number, b: number, cls: string, join: boolean) => <span className="fall-track" aria-hidden><i className="fall-zero" style={{ left: `${at(0)}%` }} /><i className={`fall-bar ${cls}`} style={{ left: `${at(Math.min(a, b))}%`, width: `max(2px, ${at(Math.max(a, b)) - at(Math.min(a, b))}%)` }} />{join && <i className="fall-join" style={{ left: `${at(b)}%` }} />}</span>;
  const tone = (v: number) => (v < 0 ? 'is-loss' : 'is-gain');
  return (
    <ul className="falls">
      {rows.map((r) => <Fragment key={r.id}>
        <li>{r.items.length && onOpen ? <button type="button" className="fall" aria-expanded={open === r.id} onClick={() => onOpen(open === r.id ? null : r.id)}><span><Swatch color={r.color} />{r.name}</span>{bar(r.from, r.to, tone(r.value), true)}<b>{fmt(r.value)}</b></button> : <div className="fall"><span><Swatch color={r.color} />{r.name}</span>{bar(r.from, r.to, tone(r.value), true)}<b>{fmt(r.value)}</b></div>}</li>
        {open === r.id && r.items.map((q) => <li key={q.id}><div className="fall fall-item"><span>{q.name}{q.note && <small>{q.note}</small>}</span>{bar(q.from, q.to, tone(q.value), true)}<span>{fmt(q.value)}</span></div></li>)}
      </Fragment>)}
      <li><div className="fall fall-total"><span>{totalName}</span>{bar(0, total, 'is-total', false)}<b>{fmt(total)}</b></div></li>
    </ul>
  );
}
