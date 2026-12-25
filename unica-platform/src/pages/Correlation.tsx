import { useState } from 'react';
import { Heatmap } from '../charts/special';
import { Gate } from '../components/Gate';
import { Metric, Notice, Page, Panel, Seg, Swatch, useDense } from '../components/ui';
import { HOLDINGS, PILLARS, PUBLISHED } from '../data/portfolio';
import { groupCorrelation, meanCorrelation } from '../engine/risk';
import { frac, num } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { CLASSES } from './shared';

const short = (s: string) => s.replace(' (iShares)', '').replace('Titoli di Stato indicizzati', 'Stato indicizzati').replace('Titoli di Stato 1–3 anni', 'Stato 1–3 anni').replace(' Networks', '').replace(' Hathaway B', ' B');

export function Correlation() {
  const p = usePortfolio();
  const dense = useDense();
  const [by, setBy] = useState<'instrument' | 'pillar' | 'class'>('instrument');
  const [off, setOff] = useState<Set<string>>(new Set());
  const [pair, setPair] = useState<[string, string]>(['gold', 'thales']);
  const toggle = (ids: string[], on: boolean) => setOff((s) => { const n = new Set(s); ids.forEach((i) => (on ? n.delete(i) : n.add(i))); return n; });
  return (
    <Page title="Correlazione e diversificazione" lede="Come si muovono insieme gli strumenti e quanto questo aiuta.">
      <Gate p={p}>{(a, m) => {
        const shown = HOLDINGS.map((h, i) => ({ h, i })).filter(({ h }) => !off.has(h.id));
        const groups = by === 'pillar' ? PILLARS.map((x) => ({ name: x.name, idx: HOLDINGS.flatMap((h, i) => (h.pillar === x.id ? [i] : [])) })) : CLASSES.map((c) => ({ name: c.label, idx: HOLDINGS.flatMap((h, i) => (h.assetClass === c.id ? [i] : [])) }));
        const eq = HOLDINGS.flatMap((h, i) => (h.assetClass === 'Equity' ? [i] : []));
        const [x, y] = pair.map((id) => HOLDINGS.findIndex((h) => h.id === id));
        const pairs = shown.flatMap((s, k) => shown.slice(k + 1).map((t) => ({ s, t, v: m.corr[s.i][t.i] }))).sort((u, v) => v.v - u.v);
        const src = m.basis === 'imported' ? 'user' as const : 'heatmap' as const;
        const List = ({ rows }: { rows: typeof pairs }) => <table className="tbl"><tbody>{rows.map((r) => <tr key={r.s.h.id + r.t.h.id}><td><button type="button" className="text-left underline decoration-line underline-offset-4" onClick={() => setPair([r.s.h.id, r.t.h.id])}>{short(r.s.h.name)} e {short(r.t.h.name)}</button></td><td className="num">{num(r.v)}</td></tr>)}</tbody></table>;
        return (
          <>
            <Panel id="matrice" title="Matrice di correlazione" kind={by === 'instrument' ? 'historical' : 'estimated'} right={<Seg label="Raggruppa per" value={by} onChange={setBy} options={[{ id: 'instrument', label: 'Strumenti' }, { id: 'pillar', label: 'Pilastri' }, { id: 'class', label: 'Classi di attivo' }]} />}
              note={by === 'instrument' ? (m.basis === 'imported' ? 'Dal tuo file di prezzi: metà Ledoit–Wolf, metà EWMA (λ 0,97).' : 'Storia di mercato 2020–2026, riletta dall’immagine della mappa nel report tramite la sua scala di colori. Precisione di circa ±0,02. La serie dei rendimenti sottostante non è pubblicata.') : 'Correlazione tra i gruppi così come sono in portafoglio, dai pesi attuali e dalla covarianza in uso.'}>
              {by === 'instrument' ? (shown.length < 2 ? <Notice>Seleziona almeno due strumenti qui sotto.</Notice>
                : <Heatmap labels={shown.map(({ h }) => short(h.name))} matrix={shown.map(({ i }) => shown.map(({ i: j }) => m.corr[i][j]))} selected={(() => { const u = shown.findIndex((s) => s.h.id === pair[0]), v = shown.findIndex((s) => s.h.id === pair[1]); return u >= 0 && v >= 0 ? [u, v] as [number, number] : null; })()} onPick={(i, j) => i !== j && setPair([shown[i].h.id, shown[j].h.id])} />)
                : <Heatmap key={by} digits labels={groups.map((g) => g.name)} matrix={groups.map((g) => groups.map((k) => (g === k ? 1 : groupCorrelation(a.w, m.cov, g.idx, k.idx))))} />}
            </Panel>
            {by === 'instrument' && <Panel title="Strumenti mostrati" right={<div className="flex gap-2"><button type="button" className="btn" onClick={() => setOff(new Set())}>Seleziona tutti</button><button type="button" className="btn" onClick={() => setOff(new Set(HOLDINGS.map((h) => h.id)))}>Deseleziona tutti</button></div>}>
              <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-5">{PILLARS.map((q) => { const ids = HOLDINGS.filter((h) => h.pillar === q.id); const all = ids.every((h) => !off.has(h.id)); return (
                <fieldset key={q.id}><legend className="w-full border-b border-line pb-1 font-medium"><label className="flex items-center gap-2"><input type="checkbox" checked={all} onChange={(e) => toggle(ids.map((h) => h.id), e.target.checked)} /><span><Swatch color={q.color} />{q.name}</span></label></legend>
                  {ids.map((h) => <label key={h.id} className="flex items-center gap-2 py-0.5 text-[0.92rem]"><input type="checkbox" checked={!off.has(h.id)} onChange={(e) => toggle([h.id], e.target.checked)} />{short(h.name)}</label>)}</fieldset>); })}</div>
            </Panel>}
            <div className="grid gap-5 lg:grid-cols-3">
              <Panel title="Confronta due strumenti">
                {[0, 1].map((k) => <label key={k} className="mb-2 block"><span className="mb-1 block text-[0.86rem] text-muted">{k ? 'Secondo' : 'Primo'}</span><select className="field" value={pair[k]} onChange={(e) => setPair((s) => (k ? [s[0], e.target.value] : [e.target.value, s[1]]))}>{HOLDINGS.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>)}
                <p className="mt-3 font-serif text-[2rem] leading-none">{num(m.corr[x][y])}</p>
                <p className="mt-2 text-muted">{(() => { const s = m.corr[x][y], va = m.vols[x], vb = m.vols[y]; const mix = Math.sqrt((va * va + vb * vb) / 4 + (s * va * vb) / 2); return `A metà e metà, la coppia ha una volatilità del ${frac(mix)}, contro una media del ${frac((va + vb) / 2)} presi da soli.`; })()}</p>
              </Panel>
              <Panel title="Coppie più correlate tra quelle mostrate"><List rows={pairs.slice(0, 7)} /></Panel>
              <Panel title="Coppie meno correlate tra quelle mostrate"><List rows={pairs.slice(-7).reverse()} /></Panel>
            </div>
            <Panel title="Diversificazione">
              <div className="grid gap-x-10 md:grid-cols-2">
                <div><Metric label="Correlazione media, tutte le coppie" value={num(meanCorrelation(m.corr), 3)} compare={`Report: ${num(PUBLISHED.meanCorrelation)}`} kind="historical" source={src} method="Media semplice delle 276 coppie. Il piccolo scarto dal report rientra nella precisione di lettura dell’immagine." />
                  <Metric label="Correlazione media, azioni" value={num(meanCorrelation(m.corr, eq), 3)} compare={`Report: ${num(PUBLISHED.meanEquityCorrelation)}`} kind="historical" source={src} method="Media semplice sulle 19 azioni." /></div>
                <div><Metric label="Indice di diversificazione" value={num(a.diversification)} kind="estimated" source="platform" method="Volatilità media ponderata ÷ volatilità del portafoglio." />
                  <Metric label="Volatilità se tutto si muovesse insieme" value={frac(a.diversification * a.risk.vol)} compare={`Oggi ${frac(a.risk.vol)}`} kind="hypothetical" source="platform" method="La media ponderata delle singole volatilità: quella che il portafoglio avrebbe con tutte le correlazioni a 1." /></div>
              </div>
              {!dense && <p className="mt-3">Le correlazioni salgono nelle crisi, proprio quando la diversificazione serve di più. <a href="#/black-swan">Prova su questo portafoglio</a>.</p>}
            </Panel>
          </>);
      }}</Gate>
    </Page>
  );
}
