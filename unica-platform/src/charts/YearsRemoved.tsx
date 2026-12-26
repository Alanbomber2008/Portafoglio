import { useState } from 'react';
import { useDense } from '../components/ui';
import { ANNUAL_RETURNS } from '../data/portfolio';
import { compound } from '../engine/swan';
import { frac, num, pct } from '../utils/format';

const best = ANNUAL_RETURNS.reduce((a, b) => (b.value > a.value ? b : a)).year, worst = ANNUAL_RETURNS.reduce((a, b) => (b.value < a.value ? b : a)).year;
/** Published yearly returns. Any year can be left out to see how much the record depends on it. */
export function YearsRemoved() {
  const dense = useDense();
  const [out, setOut] = useState<string[]>([]);
  const toggle = (y: string) => setOut((o) => (o.includes(y) ? o.filter((x) => x !== y) : [...o, y]));
  const all = compound(ANNUAL_RETURNS), left = compound(ANNUAL_RETURNS.filter((y) => !out.includes(y.year)));
  const max = Math.max(...ANNUAL_RETURNS.map((y) => y.value));
  return (
    <div className="grid items-end gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="grid grid-cols-7 gap-2 sm:gap-4">{ANNUAL_RETURNS.map((y) => {
        const gone = out.includes(y.year);
        return (
          <button key={y.year} type="button" aria-pressed={!gone} aria-label={`${y.year.replace('*', ', fino al 4 dicembre')}: ${pct(y.value, 1, true)}. ${gone ? 'Escluso' : 'Incluso'}`} onClick={() => toggle(y.year)} className="group rounded-[12px] pb-2 hover:bg-navy/6">
            <span className="years-bar flex h-[240px] flex-col justify-end border-b border-[#8fa0b3]"><span className={`mb-1.5 text-[0.82rem] font-medium sm:text-[1rem] ${gone ? 'text-muted line-through' : ''}`}>{pct(y.value, 1, true)}</span><span className={`mx-auto block w-full max-w-[64px] rounded-t-[6px] transition-all ${gone ? 'border border-b-0 border-dashed border-[#8fa0b3]' : y.value < 0 ? 'bg-loss' : 'bg-[#1f66ad]'}`} style={{ height: Math.max(3, (Math.abs(y.value) / max) * (dense ? 95 : 200)) }} /></span>
            <span className={`mt-2 block text-[0.86rem] sm:text-[0.95rem] ${gone ? 'text-muted' : ''}`}>{y.year}</span>
          </button>);
      })}</div>
      <div>
        <div aria-live="polite"><div className="text-muted">100 € iniziali diventano</div><div className="big font-serif text-[4rem] leading-none">{num(left * 100, 0)} €</div><p className="mt-2">{out.length ? <>Con {out.length} {out.length === 1 ? 'anno' : 'anni'} in meno, invece di {num(all * 100, 0)} €. Il guadagno totale passa da {frac(all - 1, 0, true)} a {frac(left - 1, 0, true)}.</> : 'Seleziona un anno per escluderlo.'}</p></div>
        <div className="mt-5 flex flex-wrap gap-2"><button type="button" className="btn" onClick={() => setOut([best])}>Senza l’anno migliore</button><button type="button" className="btn" onClick={() => setOut([worst])}>Senza il peggiore</button><button type="button" className="btn" disabled={!out.length} onClick={() => setOut([])}>Tutti gli anni</button></div>
      </div>
    </div>
  );
}
