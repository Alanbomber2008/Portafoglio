import { useState } from 'react';
import { Gate } from '../components/Gate';
import { Notice, NumField, Page, Panel, useDense } from '../components/ui';
import { ORIGINAL_WEIGHTS } from '../data/portfolio';
import { buildModel } from '../engine/model';
import { analyse } from '../engine/portfolio';
import { simulate } from '../simulations/montecarlo';
import { download, stamp } from '../utils/format';
import type { Section } from '../utils/report';
import { usePortfolio } from '../utils/store';

const SECTIONS: { id: Section; label: string; about: string }[] = [
  { id: 'summary', label: 'Sintesi', about: 'Tesi e dati chiave, ognuno indicato come effettivo, storico, stimato o ipotetico' },
  { id: 'allocation', label: 'Allocazione', about: 'Pilastri, classi di attivo e limiti del mandato' }, { id: 'holdings', label: 'Strumenti', about: 'Tutti i 24 strumenti con peso, capitale e rischio' },
  { id: 'risk', label: 'Rischio', about: 'Contributi, VaR e CVaR, concentrazione, eventi osservati' }, { id: 'pillars', label: 'Pilastri', about: 'Tesi e rischi di ogni pilastro' },
  { id: 'mc', label: 'Monte Carlo', about: 'Una nuova simulazione di questo portafoglio' }, { id: 'stress', label: 'Scenari di stress', about: 'Tutti gli shock predefiniti e quello che hai selezionato' }, { id: 'compare', label: 'Confronto', about: 'Originale, attuale e fino a quattro scenari salvati' },
];
const PRESETS: { label: string; ids: Section[] }[] = [
  { label: 'Report completo', ids: SECTIONS.map((s) => s.id) }, { label: 'Solo sintesi', ids: ['summary', 'allocation'] }, { label: 'Report di rischio', ids: ['risk', 'mc', 'stress'] }, { label: 'Confronto tra scenari', ids: ['stress', 'compare'] },
];

export function Reports() {
  const p = usePortfolio();
  const dense = useDense();
  const [sel, setSel] = useState<Section[]>(PRESETS[0].ids);
  const [title, setTitle] = useState('Resilient Growth: report del portafoglio');
  const [years, setYears] = useState(3);
  const [seed, setSeed] = useState(42);
  const [state, setStateMsg] = useState<{ busy: boolean; msg: string; bad?: boolean }>({ busy: false, msg: '' });
  return (
    <Page title="Report PDF" lede="Un documento datato con il portafoglio che vedi, i metodi usati e i limiti dei dati.">
      <Gate p={p}>{(a, m, original) => {
        const make = async () => {
          setStateMsg({ busy: true, msg: 'Creazione del PDF…' });
          await new Promise((r) => setTimeout(r, 30));
          try {
            const { buildReport } = await import('../utils/report');
            const mc = sel.includes('mc') ? simulate({ capital: p.capital, mu: a.ret, vol: a.risk.vol, years, sims: 10000, monthly: 0, dist: 't5', seed }) : null;
            const others = p.scenarios.slice(-4).flatMap((s) => { const q = buildModel({ volOverrides: s.volOverrides, muOverrides: s.muOverrides, imported: p.imported }).model; const x = q && analyse(s.weights, q); return x ? [{ name: s.name, a: x, weights: s.weights, capital: s.capital }] : []; });
            const base = buildModel({ volOverrides: {}, muOverrides: {}, imported: p.imported }).model;
            const pdf = buildReport({ title: title.trim() || 'Report del portafoglio', sections: sel, state: p, a, original: (base && analyse(ORIGINAL_WEIGHTS, base)) || original, model: m, mc, asPublished: p.asPublished, others });
            download(`unica-report-${stamp()}.pdf`, pdf.output('arraybuffer'), 'application/pdf');
            setStateMsg({ busy: false, msg: 'Il PDF è stato creato. Lo trovi tra i download.' });
          } catch (e) { console.error(e); setStateMsg({ busy: false, bad: true, msg: 'Non è stato possibile creare il PDF. Prova con meno sezioni o ricarica la pagina.' }); }
        };
        return (
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Panel title="Contenuto">
              <div className="mb-4 flex flex-wrap gap-2">{PRESETS.map((x) => <button key={x.label} type="button" className="btn" aria-pressed={x.ids.length === sel.length && x.ids.every((i) => sel.includes(i))} onClick={() => setSel(x.ids)}>{x.label}</button>)}</div>
              {SECTIONS.map((s) => <label key={s.id} className="flex gap-3 border-b border-line py-2 last:border-0"><input type="checkbox" checked={sel.includes(s.id)} onChange={(e) => setSel(e.target.checked ? [...sel, s.id] : sel.filter((x) => x !== s.id))} /><span><span className="font-medium">{s.label}</span>{!dense && <span className="block text-[0.9rem] text-muted">{s.about}</span>}</span></label>)}
              <p className="mt-3 text-[0.88rem] text-muted">Le note sui metodi e sui limiti dei dati sono sempre incluse.</p>
            </Panel>
            <Panel title="Crea il report">
              <Notice tone={p.asPublished ? 'info' : 'warn'}>{p.asPublished ? 'Il report descriverà il portafoglio originale.' : 'Il report descriverà la tua versione modificata, indicata come ipotetica in ogni pagina.'}</Notice>
              <label className="mt-4 block"><span className="mb-1 block text-[0.86rem] text-muted">Titolo</span><input className="field" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
              {sel.includes('mc') && <div className="mt-3 grid grid-cols-2 gap-3"><NumField label="Orizzonte della simulazione" suffix="anni" value={years} min={1} max={20} step={1} integer onChange={setYears} /><NumField label="Seme casuale" value={seed} min={0} max={4294967295} step={1} integer onChange={setSeed} /></div>}
              <button type="button" className="btn btn-primary mt-5 w-full" disabled={!sel.length || state.busy} onClick={() => void make()}>{state.busy ? 'Creazione in corso…' : 'Crea PDF'}</button>
              <p role="status" className={`mt-2 min-h-[1.4rem] text-[0.9rem] ${state.bad ? 'text-loss' : 'text-muted'}`}>{sel.length ? state.msg : 'Scegli almeno una sezione.'}</p>
            </Panel>
          </div>);
      }}</Gate>
    </Page>
  );
}
