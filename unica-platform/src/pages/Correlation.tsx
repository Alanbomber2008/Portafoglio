import { useState } from 'react';
import { Heatmap } from '../charts/special';
import { Gate } from '../components/Gate';
import { Metric, Notice, Page, Panel, Seg, Swatch } from '../components/ui';
import { HOLDINGS, PILLARS, PUBLISHED } from '../data/portfolio';
import { groupCorrelation, meanCorrelation } from '../engine/risk';
import { frac, num } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { CLASSES } from './shared';

const short = (s: string) => s.replace(' (iShares)', '').replace('EUR Inflation-Linked Govt', 'EUR Linkers').replace('EUR Govt Bond', 'EUR Govt').replace(' Networks', '').replace(' Hathaway B', ' B');

export function Correlation() {
  const p = usePortfolio();
  const [by, setBy] = useState<'instrument' | 'pillar' | 'class'>('instrument');
  const [off, setOff] = useState<Set<string>>(new Set());
  const [pair, setPair] = useState<[string, string]>(['gold', 'thales']);
  const toggle = (ids: string[], on: boolean) => setOff((s) => { const n = new Set(s); ids.forEach((i) => (on ? n.delete(i) : n.add(i))); return n; });
  return (
    <Page title="Correlation and diversification" lede="How the holdings move together, and how much that helps.">
      <Gate p={p}>{(a, m) => {
        const shown = HOLDINGS.map((h, i) => ({ h, i })).filter(({ h }) => !off.has(h.id));
        const groups = by === 'pillar' ? PILLARS.map((x) => ({ name: x.name, idx: HOLDINGS.flatMap((h, i) => (h.pillar === x.id ? [i] : [])) })) : CLASSES.map((c) => ({ name: c.label, idx: HOLDINGS.flatMap((h, i) => (h.assetClass === c.id ? [i] : [])) }));
        const eq = HOLDINGS.flatMap((h, i) => (h.assetClass === 'Equity' ? [i] : []));
        const [x, y] = pair.map((id) => HOLDINGS.findIndex((h) => h.id === id));
        const pairs = shown.flatMap((s, k) => shown.slice(k + 1).map((t) => ({ s, t, v: m.corr[s.i][t.i] }))).sort((u, v) => v.v - u.v);
        const src = m.basis === 'imported' ? 'user' as const : 'heatmap' as const;
        const List = ({ rows }: { rows: typeof pairs }) => <table className="tbl"><tbody>{rows.map((r) => <tr key={r.s.h.id + r.t.h.id}><td><button type="button" className="text-left underline decoration-line underline-offset-4" onClick={() => setPair([r.s.h.id, r.t.h.id])}>{short(r.s.h.name)} and {short(r.t.h.name)}</button></td><td className="num">{num(r.v)}</td></tr>)}</tbody></table>;
        return (
          <>
            <Panel title="Correlation matrix" kind={by === 'instrument' ? 'historical' : 'estimated'} right={<Seg label="Group by" value={by} onChange={setBy} options={[{ id: 'instrument', label: 'Instruments' }, { id: 'pillar', label: 'Pillars' }, { id: 'class', label: 'Asset classes' }]} />}
              note={by === 'instrument' ? (m.basis === 'imported' ? 'From your price file: half Ledoit–Wolf, half EWMA (λ 0.97).' : 'Market history 2020–2026, read back from the heatmap image in the report through its own colour bar. Accurate to about ±0.02. The underlying return series is not published.') : 'Correlation between the groups as held, from the current weights and the covariance in use.'}>
              {by === 'instrument' ? (shown.length < 2 ? <Notice>Select at least two holdings below.</Notice>
                : <Heatmap labels={shown.map(({ h }) => short(h.name))} matrix={shown.map(({ i }) => shown.map(({ i: j }) => m.corr[i][j]))} selected={(() => { const u = shown.findIndex((s) => s.h.id === pair[0]), v = shown.findIndex((s) => s.h.id === pair[1]); return u >= 0 && v >= 0 ? [u, v] as [number, number] : null; })()} onPick={(i, j) => i !== j && setPair([shown[i].h.id, shown[j].h.id])} />)
                : <Heatmap key={by} digits labels={groups.map((g) => g.name)} matrix={groups.map((g) => groups.map((k) => (g === k ? 1 : groupCorrelation(a.w, m.cov, g.idx, k.idx))))} />}
            </Panel>
            {by === 'instrument' && <Panel title="Holdings shown" right={<div className="flex gap-2"><button type="button" className="btn" onClick={() => setOff(new Set())}>Select all</button><button type="button" className="btn" onClick={() => setOff(new Set(HOLDINGS.map((h) => h.id)))}>Clear</button></div>}>
              <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-5">{PILLARS.map((q) => { const ids = HOLDINGS.filter((h) => h.pillar === q.id); const all = ids.every((h) => !off.has(h.id)); return (
                <fieldset key={q.id}><legend className="w-full border-b border-line pb-1 font-medium"><label className="flex items-center gap-2"><input type="checkbox" checked={all} onChange={(e) => toggle(ids.map((h) => h.id), e.target.checked)} /><span><Swatch color={q.color} />{q.name}</span></label></legend>
                  {ids.map((h) => <label key={h.id} className="flex items-center gap-2 py-0.5 text-[0.92rem]"><input type="checkbox" checked={!off.has(h.id)} onChange={(e) => toggle([h.id], e.target.checked)} />{short(h.name)}</label>)}</fieldset>); })}</div>
            </Panel>}
            <div className="grid gap-5 lg:grid-cols-3">
              <Panel title="Compare two holdings">
                {[0, 1].map((k) => <label key={k} className="mb-2 block"><span className="mb-1 block text-[0.86rem] text-muted">{k ? 'Second' : 'First'}</span><select className="field" value={pair[k]} onChange={(e) => setPair((s) => (k ? [s[0], e.target.value] : [e.target.value, s[1]]))}>{HOLDINGS.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>)}
                <p className="mt-3 font-serif text-[2rem] leading-none">{num(m.corr[x][y])}</p>
                <p className="mt-2 text-muted">{(() => { const s = m.corr[x][y], va = m.vols[x], vb = m.vols[y]; const mix = Math.sqrt((va * va + vb * vb) / 4 + (s * va * vb) / 2); return `Held half and half, the pair has ${frac(mix)} volatility against ${frac((va + vb) / 2)} on average alone.`; })()}</p>
              </Panel>
              <Panel title="Highest pairs shown"><List rows={pairs.slice(0, 7)} /></Panel>
              <Panel title="Lowest pairs shown"><List rows={pairs.slice(-7).reverse()} /></Panel>
            </div>
            <Panel title="Diversification">
              <div className="grid gap-x-10 md:grid-cols-2">
                <div><Metric label="Average correlation, all pairs" value={num(meanCorrelation(m.corr), 3)} compare={`Report: ${PUBLISHED.meanCorrelation}`} kind="historical" source={src} method="Simple average of the 276 pairs. The small gap from the report is within the accuracy of reading the image." />
                  <Metric label="Average correlation, equities" value={num(meanCorrelation(m.corr, eq), 3)} compare={`Report: ${PUBLISHED.meanEquityCorrelation}`} kind="historical" source={src} method="Simple average over the 19 equities." /></div>
                <div><Metric label="Diversification ratio" value={num(a.diversification)} kind="estimated" source="platform" method="Weighted average volatility ÷ portfolio volatility." />
                  <Metric label="Volatility if everything moved as one" value={frac(a.diversification * a.risk.vol)} compare={`Now ${frac(a.risk.vol)}`} kind="hypothetical" source="platform" method="The weighted average of the individual volatilities: what the portfolio would show with every correlation at 1." /></div>
              </div>
              <p className="mt-3">Correlations rise in crises, when diversification is needed most. <a href="#/black-swan">Test that on this portfolio</a>.</p>
            </Panel>
          </>);
      }}</Gate>
    </Page>
  );
}
