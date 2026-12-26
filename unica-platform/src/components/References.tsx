import { REFERENCES } from '../research/references';
export function References() {
  return (
    <ul>{REFERENCES.map((r) => (
      <li key={r.id} className="grid gap-x-6 gap-y-1 border-b border-line py-3 last:border-0 md:grid-cols-[190px_minmax(0,1fr)]">
        <span className="text-[0.9rem] text-muted">{r.date}<br />{r.publisher}{!r.primary && <span className="block">Fonte secondaria</span>}</span>
        <span className="max-w-[72ch]"><a href={r.url} target="_blank" rel="noopener noreferrer" className="font-medium">{r.title}</a><span className="block">{r.finding}</span></span>
      </li>))}</ul>
  );
}
