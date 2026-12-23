import { useDeferredValue, useMemo, useState } from 'react';
import { INK, Lines } from '../charts/charts';
import { Heatmap } from '../charts/special';
import { Gate } from '../components/Gate';
import { Seg } from '../components/ui';
import { HOLDINGS, PILLARS } from '../data/portfolio';
import { covFrom } from '../engine/linalg';
import { PANEL, rollingCorrelation } from '../engine/market';
import { decompose, groupCorrelation, meanCorrelation, stressCorrelation } from '../engine/risk';
import { shortName } from '../engine/swan';
import { frac, num } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { Card, Keep, Frame, Kpi, Kpis, NoMarket, Slide, useHeight } from './kit';
import { useControl } from './shared';
import { month } from './Rischio';

const EQ = HOLDINGS.flatMap((h, i) => (h.assetClass === 'Equity' ? [i] : [])), OTHER = HOLDINGS.flatMap((h, i) => (h.assetClass === 'Equity' ? [] : [i]));
export function Matrice() {
  const p = usePortfolio(), tall = useHeight(330);
  const [by, setBy] = useState<'holding' | 'pillar'>('holding');
  const [pair, setPair] = useControl('pair');
  const [k, setK] = useControl('shock');
  const late = useDeferredValue(k);
  const [i, j] = pair;
  const roll = useMemo(() => (PANEL ? rollingCorrelation(PANEL.rets[i], PANEL.rets[j]).map((v, t) => ({ x: PANEL!.dates[t + 52], v })) : null), [i, j]);
  const choose = (n: 0 | 1) => (e: { target: { value: string } }) => { const v = Number(e.target.value); setPair(n ? [i, v] : [v, j]); };
  return (
    <Gate p={p}>{(a, m) => {
      const corr = stressCorrelation(m.corr, k / 100), cov = covFrom(corr, m.vols), vol = decompose(a.w, cov).vol;
      const groups = PILLARS.map((x) => HOLDINGS.flatMap((h, q) => (h.pillar === x.id ? [q] : [])));
      const matrix = by === 'holding' ? corr : groups.map((x, r) => groups.map((y, c) => (r === c ? 1 : groupCorrelation(a.w, cov, x, y))));
      const labels = by === 'holding' ? HOLDINGS.map((h) => shortName(h.id)) : PILLARS.map((x) => x.name);
      const cross = EQ.reduce((s, x) => s + OTHER.reduce((t, y) => t + corr[x][y], 0), 0) / (EQ.length * OTHER.length);
      return (
        <Frame id="matrice" pick={<Seg label="Dettaglio" value={by} onChange={setBy} options={[{ id: 'holding', label: 'Strumenti' }, { id: 'pillar', label: 'Pilastri' }]} />}
          kpis={<Kpis>
            <Kpi label="Correlazione media" value={num(meanCorrelation(corr))} />
            <Kpi label="Tra azioni" value={num(meanCorrelation(corr, EQ))} />
            <Kpi label="Azioni e resto" value={num(cross)} sub={<span className="text-muted">obbligazioni e metalli</span>} />
            <Kpi label="Volatilità" value={frac(vol)} tone={k ? 'text-loss' : ''} sub={<span className="text-muted">{k ? `senza shock ${frac(a.risk.vol)}` : 'correlazioni attuali'}</span>} />
            <Kpi label="Somma dei singoli rischi" value={frac(a.w.reduce((s, x, q) => s + x * m.vols[q], 0))} sub={<span className="text-muted">senza diversificazione</span>} />
          </Kpis>}
          controls={<>
            <h2>Shock di correlazione</h2>
            <Slide label="Verso 1" unit="(%)" value={k} min={0} max={100} step={5} onChange={setK} />
            <h2>Coppia</h2>
            <select className="field" aria-label="Primo strumento" value={i} onChange={choose(0)}>{HOLDINGS.map((h, q) => <option key={h.id} value={q}>{h.name}</option>)}</select>
            <select className="field" aria-label="Secondo strumento" value={j} onChange={choose(1)}>{HOLDINGS.map((h, q) => <option key={h.id} value={q}>{h.name}</option>)}</select>
          </>}
          details={<p><b>Correlazione</b> ρᵢⱼ = Σᵢⱼ ÷ (σᵢσⱼ), dalla covarianza in uso. <b>Shock</b>: ρ′ = ρ + k(1 − ρ), che resta semidefinita positiva. <b>Mobile</b>: Pearson sulle ultime 52 settimane, senza shrinkage.</p>}>
          <div className="split matrix">
            <Keep on={[late, by, pair, m]}><Card title="Matrice" className="heat"><Heatmap labels={labels} matrix={matrix} digits={by === 'pillar'} selected={by === 'holding' ? pair : null} onPick={by === 'holding' ? (x, y) => x !== y && setPair([x, y]) : undefined} /></Card></Keep>
            <Keep on={[roll, tall]}><Card title={`${shortName(HOLDINGS[i].id)} e ${shortName(HOLDINGS[j].id)}, ultime 52 settimane`}>{i === j ? <div className="empty">Scegli due strumenti diversi.</div> : roll ? <Lines label="Correlazione mobile" data={roll} series={[{ key: 'v', name: 'Correlazione', color: INK.navy }]} fmt={(v) => num(v)} xFmt={(x) => month(String(x))} height={tall} /> : <NoMarket what="La correlazione mobile" />}</Card></Keep>
          </div>
        </Frame>);
    }}</Gate>
  );
}
