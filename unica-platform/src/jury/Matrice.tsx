import { useDeferredValue, useMemo, useState } from 'react';
import { INK, Lines } from '../charts/charts';
import { Heatmap } from '../charts/special';
import { Gate } from '../components/Gate';
import { Seg, Swatch } from '../components/ui';
import { HOLDINGS, LIMITS, PILLAR, PILLARS } from '../data/portfolio';
import { covFrom, dot, type Mat, type Vec } from '../engine/linalg';
import { rollingCorrelation } from '../engine/market';
import { pairs, regimes, similarityOrder, type Regime } from '../engine/regimes';
import { decompose, groupCorrelation, meanCorrelation, stressCorrelation } from '../engine/risk';
import { shortName } from '../engine/swan';
import { frac, num, pct } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { Card, Keep, Frame, Kpi, Kpis, NoMarket, Slide, useHeight, usePresenting } from './kit';
import { cautions, source, useControl } from './shared';
import { month } from './Rischio';

const EQ = HOLDINGS.flatMap((h, i) => (h.assetClass === 'Equity' ? [i] : [])), OTHER = HOLDINGS.flatMap((h, i) => (h.assetClass === 'Equity' ? [] : [i]));
const GROUPS = PILLARS.map((x) => HOLDINGS.flatMap((h, q) => (h.pillar === x.id ? [q] : [])));
const NAMES = HOLDINGS.map((h) => shortName(h.id)), BY_PILLAR = GROUPS.flat();
export const REGIME_NAME: Record<'all' | Regime, string> = { all: 'Tutte', calm: 'Calme', turbulent: 'Turbolente' };

/** Volatility when every correlation moves a share k of the way to 1: a closed form, so the whole curve costs nothing. */
export const volAt = (w: Vec, vols: Vec, vol: number, k: number) => Math.sqrt((1 - k) * vol ** 2 + k * dot(w, vols) ** 2);
/** The shock at which the portfolio reaches a volatility; null when it never does. */
export function shockAt(w: Vec, vols: Vec, vol: number, limit: number): number | null { const all = dot(w, vols) ** 2 - vol ** 2, k = (limit ** 2 - vol ** 2) / all; return all > 0 && k <= 1 ? Math.max(0, k) : null; }

export function Matrice() {
  const p = usePortfolio(), show = usePresenting(), tall = useHeight(178, 12, 2);
  const [by, setBy] = useState<'holding' | 'pillar'>('holding');
  const [focus, setFocus] = useState<number | null>(null);
  const [pair, setPair] = useControl('pair');
  const [order, setOrder] = useControl('order');
  const [regime, setRegime] = useControl('regime');
  const [k, setK] = useControl('shock');
  const late = useDeferredValue(k), P = p.panel, m = p.model;
  const [i, j] = pair;
  const split = useMemo(() => P && regimes(P), [P]);
  const now = split && regime !== 'all' ? split[regime] : null, base: Mat | null = now?.corr ?? m?.corr ?? null;
  const roll = useMemo(() => (P && P.rets[0].length > 60 ? rollingCorrelation(P.rets[i], P.rets[j]).map((v, t) => ({ x: P.dates[t + 52], v })) : null), [P, i, j]);
  const seq = useMemo(() => (order === 'similar' && base ? similarityOrder(base) : BY_PILLAR), [order, base]);
  const w = p.current?.w;
  const grid = useMemo(() => {
    if (!base || !m || !w) return null;
    const corr = stressCorrelation(base, late / 100);
    if (by === 'holding') return { labels: seq.map((q) => NAMES[q]), matrix: seq.map((r) => seq.map((c) => corr[r][c])) };
    const cov = covFrom(corr, m.vols);
    return { labels: PILLARS.map((x) => x.name), matrix: GROUPS.map((x, r) => GROUPS.map((y, c) => (r === c ? 1 : groupCorrelation(w, cov, x, y)))) };
  }, [base, m, w, by, late, seq]);
  const linked = useMemo(() => (base ? pairs(base) : []), [base]);
  const choose = (n: 0 | 1) => (e: { target: { value: string } }) => { const v = Number(e.target.value); setPair(n ? [i, v] : [v, j]); };
  return (
    <Gate p={p}>{(a) => {
      const corr = stressCorrelation(base!, k / 100), vol0 = decompose(a.w, covFrom(base!, m!.vols)).vol, vol = volAt(a.w, m!.vols, vol0, k / 100), sumRisk = dot(a.w, m!.vols), limit = LIMITS.vol / 100, breach = shockAt(a.w, m!.vols, vol0, limit);
      const cross = EQ.reduce((s, x) => s + OTHER.reduce((t, y) => t + corr[x][y], 0), 0) / (EQ.length * OTHER.length), top = linked[0];
      const list = (focus === null ? linked : linked.filter((x) => x.i === focus || x.j === focus)).slice(0, 5);
      const at = pair.map((q) => seq.indexOf(q)) as [number, number];
      const splits = by === 'holding' && order === 'pillar' ? GROUPS.slice(0, -1).map((_, g) => GROUPS.slice(0, g + 1).flat().length - 1) : [];
      return (
        <Frame id="matrice" pick={<Seg label="Dettaglio" value={by} onChange={setBy} options={[{ id: 'holding', label: 'Strumenti' }, { id: 'pillar', label: 'Pilastri' }]} />}
          basis={[now ? ['historical', `Correlazioni osservate nelle ${now.weeks} settimane ${regime === 'calm' ? 'calme' : 'turbolente'}, senza correzioni.`] : source.risk(p), ...(k ? [['hypothetical', `Shock: ogni correlazione avvicinata a 1 del ${k}%.`] as ['hypothetical', string]] : []), ...(split ? [['estimated', 'Una settimana è turbolenta quando il mercato era stato nel quarto più volatile nelle 13 settimane precedenti.'] as ['estimated', string]] : [])]} cautions={[...cautions(p), ...(P && !split ? ['Periodi calmi e turbolenti non distinguibili: servono almeno due anni di prezzi e una serie di confronto.'] : [])]}
          kpis={<Kpis>
            <Kpi label="Correlazione media" value={num(meanCorrelation(corr))} sub={now ? `attesa ${num(meanCorrelation(now.unchanged))} a legami invariati` : `tra azioni ${num(meanCorrelation(corr, EQ))}`} hint="Media delle 276 coppie" />
            <Kpi label="Rischio tolto dalla diversificazione" value={frac(1 - vol / sumRisk, 0)} sub={`senza, la volatilità sarebbe ${frac(sumRisk)}`} hint="Uno meno volatilità del portafoglio diviso somma dei singoli rischi" />
            <Kpi label="Volatilità" value={frac(vol)} tone={vol > limit ? 'text-loss' : ''} sub={k || now ? `con le correlazioni in uso ${frac(a.risk.vol)}` : `limite del mandato ${pct(LIMITS.vol, 0)}`} />
            <Kpi label="Coppia più legata" value={top ? num(stressCorrelation([[1, top.v], [top.v, 1]], k / 100)[0][1]) : '–'} sub={top && `${NAMES[top.i]} e ${NAMES[top.j]}`} />
            <Kpi label="Azioni e resto del portafoglio" value={num(cross)} sub="obbligazioni e metalli" />
          </Kpis>}
          controls={<>
            <h2>Se le correlazioni salgono</h2>
            <Slide label="Verso 1" unit="(%)" value={k} min={0} max={100} step={5} onChange={setK} />
            {split && <><h2>Settimane</h2><Seg label="Settimane" value={regime} onChange={setRegime} options={(['all', 'calm', 'turbulent'] as const).map((x) => ({ id: x, label: REGIME_NAME[x] }))} />
              {now && <p className="text-muted">In {now.weeks} settimane {regime === 'calm' ? 'calme' : 'turbolente'} la media è {num(meanCorrelation(now.corr))}. Sarebbe {num(meanCorrelation(now.unchanged))} anche se i legami non fossero cambiati: scegliere settimane {regime === 'calm' ? 'quiete la abbassa' : 'agitate la alza'} da sé.</p>}</>}
            <h2>Ordine</h2>
            <Seg label="Ordine" value={order} onChange={setOrder} options={[{ id: 'pillar', label: 'Per pilastro' }, { id: 'similar', label: 'Per somiglianza' }]} />
            <h2>Coppia</h2>
            <select className="field" aria-label="Primo strumento" value={i} onChange={choose(0)}>{HOLDINGS.map((h, q) => <option key={h.id} value={q}>{h.name}</option>)}</select>
            <select className="field" aria-label="Secondo strumento" value={j} onChange={choose(1)}>{HOLDINGS.map((h, q) => <option key={h.id} value={q}>{h.name}</option>)}</select>
          </>}
          details={<>
            <p><b>Correlazione</b> ρᵢⱼ = Σᵢⱼ ÷ (σᵢσⱼ), dalla covarianza in uso. <b>Shock</b>: ρ′ = ρ + k(1 − ρ), che resta semidefinita positiva; ne segue σ² = (1 − k)σ₀² + k(Σwᵢσᵢ)². <b>Mobile</b>: Pearson sulle ultime 52 settimane.</p>
            <p><b>Settimane calme e turbolente</b>: divise in anticipo, dalla volatilità di {p.own ? 'confronto' : 'MSCI World'} nelle 13 settimane precedenti. La figura «a legami invariati» applica a tutta la storia la sola variazione di ampiezza del mercato (Boyer, Gibson e Loretan 1999; Forbes e Rigobon 2002): conta la distanza da quella, non dalla media generale. <b>Per somiglianza</b>: raggruppamento gerarchico a legame medio su 1 − ρ.</p>
          </>}>
          <div className="split matrix">
            <Keep on={[grid, by, pair, focus, setFocus]}><Card title={by === 'pillar' ? 'Correlazioni tra pilastri' : 'Correlazioni tra strumenti'} kind={now ? 'historical' : 'estimated'} className="heat">{grid && <Heatmap labels={grid.labels} matrix={grid.matrix} digits={by === 'pillar'} splits={splits} selected={by === 'holding' ? at : null} onPick={by === 'holding' ? (x, y) => x !== y && setPair([seq[x], seq[y]]) : undefined} onLabel={by === 'holding' ? (x) => setFocus(focus === seq[x] ? null : seq[x]) : undefined} focus={focus === null ? null : seq.indexOf(focus)} />}</Card></Keep>
            <div className="view">
              <Keep on={[a, base, k, tall, show]}><Card title="Volatilità se le correlazioni salgono" kind="hypothetical"><Lines numericX height={tall} label="Volatilità del portafoglio al crescere dello shock di correlazione" data={Array.from({ length: 21 }, (_, q) => ({ x: q * 5, v: volAt(a.w, m!.vols, vol0, q / 20) * 100 }))} series={[{ key: 'v', name: 'Volatilità', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} xFmt={(x) => pct(Number(x), 0)} refs={[{ y: LIMITS.vol, name: `Limite ${LIMITS.vol}%`, color: INK.gold }, ...(k ? [{ x: k, name: `Shock ${k}%` }] : [])]} />
                {!show && <p className="hint">{breach === null ? 'Il limite del mandato non viene superato nemmeno con correlazioni pari a 1.' : breach === 0 ? 'Il limite del mandato è già superato senza alcuno shock.' : `Il limite del mandato si supera con uno shock del ${pct(breach * 100, 0)}. A 100% la diversificazione è nulla.`}</p>}</Card></Keep>
              <Card title={focus === null ? 'Le coppie più legate' : `I più legati a ${NAMES[focus]}`} kind={now ? 'historical' : 'estimated'} right={focus !== null && <button type="button" className="btn" onClick={() => setFocus(null)}>Tutte</button>}>
                <div className="list pairs">{list.map((x) => { const on = (x.i === i && x.j === j) || (x.i === j && x.j === i); return <button key={`${x.i}-${x.j}`} type="button" className="choice" aria-pressed={on} onClick={() => setPair([x.i, x.j])}><span><Swatch color={PILLAR[HOLDINGS[x.i].pillar].color} />{NAMES[x.i]} e&ensp;<Swatch color={PILLAR[HOLDINGS[x.j].pillar].color} />{NAMES[x.j]}</span><span className="text-muted">{frac(a.w[x.i] + a.w[x.j])} del capitale</span><b>{num(x.v)}</b></button>; })}</div>
              </Card>
              <Keep on={[roll, tall, i, j]}><Card title={`${NAMES[i]} e ${NAMES[j]} nel tempo`} kind="historical">{i === j ? <div className="empty">Scegli due strumenti diversi.</div> : roll ? <Lines label="Correlazione sulle ultime 52 settimane" data={roll} series={[{ key: 'v', name: 'Correlazione a 52 settimane', color: INK.navy }]} fmt={(v) => num(v)} xFmt={(x) => month(String(x))} height={tall} /> : <NoMarket what="La correlazione nel tempo" />}</Card></Keep>
            </div>
          </div>
        </Frame>);
    }}</Gate>
  );
}
