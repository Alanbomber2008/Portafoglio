import { useState } from 'react';
import { Gate } from '../components/Gate';
import { Notice, NumField, Page, Panel } from '../components/ui';
import { ORIGINAL_WEIGHTS } from '../data/portfolio';
import { buildModel } from '../engine/model';
import { analyse } from '../engine/portfolio';
import { simulate } from '../simulations/montecarlo';
import { stamp } from '../utils/format';
import type { Section } from '../utils/report';
import { usePortfolio } from '../utils/store';

const SECTIONS: { id: Section; label: string; about: string }[] = [
  { id: 'summary', label: 'Executive summary', about: 'Thesis and key figures, each marked as actual, historical, estimated or hypothetical' },
  { id: 'allocation', label: 'Allocation', about: 'Pillars, asset classes and mandate limits' }, { id: 'holdings', label: 'Holdings', about: 'All 24 instruments with weight, capital and risk' },
  { id: 'risk', label: 'Risk', about: 'Contributions, VaR and CVaR, concentration, observed events' }, { id: 'pillars', label: 'Pillars', about: 'Thesis and risks of each pillar' },
  { id: 'mc', label: 'Monte Carlo', about: 'A fresh simulation of this portfolio' }, { id: 'stress', label: 'Stress scenarios', about: 'All preset shocks and the one you selected' }, { id: 'compare', label: 'Comparison', about: 'Original, current and up to four saved scenarios' },
];
const PRESETS: { label: string; ids: Section[] }[] = [
  { label: 'Full report', ids: SECTIONS.map((s) => s.id) }, { label: 'Summary only', ids: ['summary', 'allocation'] }, { label: 'Risk report', ids: ['risk', 'mc', 'stress'] }, { label: 'Scenario comparison', ids: ['stress', 'compare'] },
];

export function Reports() {
  const p = usePortfolio();
  const [sel, setSel] = useState<Section[]>(PRESETS[0].ids);
  const [title, setTitle] = useState('Resilient Growth: portfolio report');
  const [years, setYears] = useState(3);
  const [seed, setSeed] = useState(42);
  const [state, setStateMsg] = useState<{ busy: boolean; msg: string; bad?: boolean }>({ busy: false, msg: '' });
  return (
    <Page title="PDF reports" lede="A dated document with the portfolio on screen, the methods behind it and the limits of the data.">
      <Gate p={p}>{(a, m, original) => {
        const make = async () => {
          setStateMsg({ busy: true, msg: 'Creating the PDF…' });
          await new Promise((r) => setTimeout(r, 30));
          try {
            const { buildReport } = await import('../utils/report');
            const mc = sel.includes('mc') ? simulate({ capital: p.capital, mu: a.ret, vol: a.risk.vol, years, sims: 10000, monthly: 0, dist: 't5', seed }) : null;
            const others = p.scenarios.slice(-4).flatMap((s) => { const q = buildModel({ volOverrides: s.volOverrides, muOverrides: s.muOverrides, imported: p.imported }).model; const x = q && analyse(s.weights, q); return x ? [{ name: s.name, a: x, weights: s.weights, capital: s.capital }] : []; });
            const base = buildModel({ volOverrides: {}, muOverrides: {}, imported: p.imported }).model;
            buildReport({ title: title.trim() || 'Portfolio report', sections: sel, state: p, a, original: (base && analyse(ORIGINAL_WEIGHTS, base)) || original, model: m, mc, asPublished: p.asPublished, others }).save(`unica-report-${stamp()}.pdf`);
            setStateMsg({ busy: false, msg: 'The PDF was created. Look in your downloads.' });
          } catch { setStateMsg({ busy: false, bad: true, msg: 'The PDF could not be created. Try fewer sections, or reload the page.' }); }
        };
        return (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Panel title="Contents">
              <div className="mb-4 flex flex-wrap gap-2">{PRESETS.map((x) => <button key={x.label} type="button" className="btn" aria-pressed={x.ids.length === sel.length && x.ids.every((i) => sel.includes(i))} onClick={() => setSel(x.ids)}>{x.label}</button>)}</div>
              {SECTIONS.map((s) => <label key={s.id} className="flex gap-3 border-b border-line py-2 last:border-0"><input type="checkbox" checked={sel.includes(s.id)} onChange={(e) => setSel(e.target.checked ? [...sel, s.id] : sel.filter((x) => x !== s.id))} /><span><span className="font-medium">{s.label}</span><span className="block text-[0.9rem] text-muted">{s.about}</span></span></label>)}
              <p className="mt-3 text-[0.88rem] text-muted">Method notes and data limits are always included.</p>
            </Panel>
            <Panel title="Create the report">
              <Notice tone={p.asPublished ? 'info' : 'warn'}>{p.asPublished ? 'The report will describe the original portfolio.' : 'The report will describe your modified version, marked hypothetical on every page.'}</Notice>
              <label className="mt-4 block"><span className="mb-1 block text-[0.86rem] text-muted">Title</span><input className="field" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
              {sel.includes('mc') && <div className="mt-3 grid grid-cols-2 gap-3"><NumField label="Simulation horizon" suffix="years" value={years} min={1} max={20} step={1} integer onChange={setYears} /><NumField label="Seed" value={seed} min={0} max={4294967295} step={1} integer onChange={setSeed} /></div>}
              <button type="button" className="btn btn-primary mt-5 w-full" disabled={!sel.length || state.busy} onClick={() => void make()}>{state.busy ? 'Creating…' : 'Create PDF'}</button>
              <p role="status" className={`mt-2 min-h-[1.4rem] text-[0.9rem] ${state.bad ? 'text-loss' : 'text-muted'}`}>{sel.length ? state.msg : 'Choose at least one section.'}</p>
            </Panel>
          </div>);
      }}</Gate>
    </Page>
  );
}
