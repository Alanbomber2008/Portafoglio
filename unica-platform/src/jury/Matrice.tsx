import { useDeferredValue, useMemo, useState } from 'react';
import { INK, Lines } from '../charts/charts';
import { Heatmap } from '../charts/special';
import { Gate } from '../components/Gate';
import { Seg, Swatch } from '../components/ui';
import { HOLDINGS, LIMITS, PILLAR, PILLARS } from '../data/portfolio';
import { covFrom, dot, type Mat } from '../engine/linalg';
import { crashQuarter, rollingCorrelation } from '../engine/market';
import { pairs, regimes, similarityOrder, type Regime } from '../engine/regimes';
import { decompose, groupCorrelation, meanCorrelation, shockAt, stressCorrelation, volAt } from '../engine/risk';
import { shortName } from '../engine/swan';
import { frac, month, num, pct, the } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { Frame, Group, Keep, Named, NoMarket, Slide, usePresenting } from './kit';
import { alerts, source, useControl } from './shared';

const EQ = HOLDINGS.flatMap((h, i) => (h.assetClass === 'Equity' ? [i] : [])), OTHER = HOLDINGS.flatMap((h, i) => (h.assetClass === 'Equity' ? [] : [i]));
const GROUPS = PILLARS.map((x) => HOLDINGS.flatMap((h, q) => (h.pillar === x.id ? [q] : [])));
const NAMES = HOLDINGS.map((h) => shortName(h.id)), BY_PILLAR = GROUPS.flat();
export const REGIME_NAME: Record<'all' | Regime, string> = { all: 'Tutte', calm: 'Calme', turbulent: 'Turbolente' };

export function Matrice() {
  const p = usePortfolio(), show = usePresenting();
  const [by, setBy] = useState<'holding' | 'pillar'>('holding');
  const [focus, setFocus] = useState<number | null>(null);
  const [pair, setPair] = useControl('pair');
  const [order, setOrder] = useControl('order');
  const [regime, setRegime] = useControl('regime');
  const [k, setK] = useControl('shock');
  const late = useDeferredValue(k), P = p.panel, m = p.model;
  const crash = useMemo(() => p.current && crashQuarter(p.market, p.current.w), [p.market, p.current]);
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
  const calm = regime === 'calm' ? 'calme' : 'turbolente';
  return (
    <Gate p={p}>{(a) => {
      const corr = stressCorrelation(base!, k / 100), vol0 = decompose(a.w, covFrom(base!, m!.vols)).vol, vol = volAt(a.w, m!.vols, vol0, k / 100), sumRisk = dot(a.w, m!.vols), limit = LIMITS.vol / 100, breach = shockAt(a.w, m!.vols, vol0, limit);
      const cross = EQ.reduce((s, x) => s + OTHER.reduce((t, y) => t + corr[x][y], 0), 0) / (EQ.length * OTHER.length), kind = now ? 'historical' as const : 'estimated' as const;
      const list = (focus === null ? linked : linked.filter((x) => x.i === focus || x.j === focus)).slice(0, 6), top = list.find((x) => a.w[x.i] > 0 && a.w[x.j] > 0) ?? list[0], last = roll?.at(-1), seen = roll?.map((x) => x.v) ?? [];
      const at = pair.map((q) => seq.indexOf(q)) as [number, number];
      const splits = by === 'holding' && order === 'pillar' ? GROUPS.slice(0, -1).map((_, g) => GROUPS.slice(0, g + 1).flat().length - 1) : [];
      return (
        <Frame id="matrice" strip
          figures={[
            { label: 'Rischio tolto diversificando', value: frac(1 - vol / sumRisk, 0), sub: `senza diversificare, volatilità ${frac(sumRisk)}`, hint: 'Uno meno la volatilità del portafoglio divisa per la somma dei singoli rischi' },
            { label: 'Volatilità attesa', value: frac(vol), tone: vol > limit ? 'text-loss' : '', sub: k || now ? `limite ${pct(LIMITS.vol, 0)}, in partenza ${frac(a.risk.vol)}` : `limite del mandato ${pct(LIMITS.vol, 0)}` },
            { label: 'Correlazione media', value: num(meanCorrelation(corr)), sub: now && !k ? `${num(meanCorrelation(now.unchanged))} se i legami non fossero cambiati` : `azioni ${num(meanCorrelation(corr, EQ))}, con il resto ${num(cross)}`, hint: 'Media delle 276 coppie. Sotto: le azioni tra loro, e le azioni con obbligazioni e metalli' },
          ]}
          title={by === 'pillar' ? 'Correlazioni tra pilastri' : 'Correlazioni tra strumenti'} kind={k ? 'hypothetical' : kind} pickFor="lead" pick={<Seg label="Dettaglio" value={by} onChange={setBy} options={[{ id: 'pillar', label: 'Pilastri' }, { id: 'holding', label: 'Strumenti' }]} />}
          controls={<>
            <Slide label="Shock di correlazione" unit="(100 = tutti insieme)" value={k} min={0} max={100} step={5} onChange={setK} />
            {split && <Group title="Settimane"><Seg label="Settimane" value={regime} onChange={setRegime} options={(['all', 'calm', 'turbulent'] as const).map((x) => ({ id: x, label: REGIME_NAME[x] }))} /></Group>}
            {by === 'holding' && <Group title="Ordine"><Seg label="Ordine" value={order} onChange={setOrder} options={[{ id: 'pillar', label: 'Per pilastro' }, { id: 'similar', label: 'Per somiglianza' }]} /></Group>}
          </>}
          panels={[
            { id: 'soglia', title: 'Se le correlazioni salgono', kind: 'hypothetical', answer: breach === null ? 'Il limite di volatilità regge anche con correlazioni pari a 1.' : breach === 0 ? `Il limite del ${LIMITS.vol}% di volatilità è già superato senza alcuno shock.` : `Il limite del ${LIMITS.vol}% di volatilità si supera già con uno shock ${the('del', pct(breach * 100, 0))}.`,
              body: () => <Keep on={[a, base, k, show]}><Named y="Volatilità del portafoglio" x="Shock di correlazione"><Lines numericX height={230} label="Volatilità del portafoglio al crescere dello shock di correlazione" data={Array.from({ length: 21 }, (_, q) => ({ x: q * 5, v: volAt(a.w, m!.vols, vol0, q / 20) * 100 }))} series={[{ key: 'v', name: 'Volatilità', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} xFmt={(x) => pct(Number(x), 0)} refs={[{ y: LIMITS.vol, name: `Limite ${LIMITS.vol}%`, color: INK.gold }, ...(breach && !k ? [{ x: Math.round(breach * 100), name: `Shock ${pct(breach * 100, 0)}` }] : []), ...(k ? [{ x: k, name: `Shock ${k}%` }] : [])]} /></Named>
                {crash && <p className="hint">È già successo: nelle {crash.weeks} settimane del COVID la correlazione media salì a {num(crash.mean)} e la diversificazione tolse solo {the('il', frac(crash.removed, 0))} del rischio. Lo shock muove i legami, non le volatilità: allora salirono entrambi, e quella del portafoglio arrivò {the('al', frac(crash.vol))}.</p>}</Keep> },
            { id: 'coppie', title: focus === null ? 'Coppie più legate' : `I più legati a ${NAMES[focus]}`, kind, answer: top && `${NAMES[top.i]} e ${NAMES[top.j]}, ${num(top.v)}: insieme sono ${the('il', frac(a.w[top.i] + a.w[top.j]))} del capitale.`,
              body: () => <><div className="list pairs">{list.map((x) => { const on = (x.i === i && x.j === j) || (x.i === j && x.j === i); return <button key={`${x.i}-${x.j}`} type="button" className="choice" aria-pressed={on} onClick={() => setPair([x.i, x.j])}><span><span className="mr-1 whitespace-nowrap"><Swatch color={PILLAR[HOLDINGS[x.i].pillar].color} />{NAMES[x.i]} e</span>{' '}<span className="whitespace-nowrap"><Swatch color={PILLAR[HOLDINGS[x.j].pillar].color} />{NAMES[x.j]}</span></span><span className="text-muted">{frac(a.w[x.i] + a.w[x.j])} del capitale</span><b>{num(x.v)}</b></button>; })}</div>
                {!show && <p className="hint">{focus === null ? 'Nella matrice, il nome di una riga mostra i legami di quello strumento.' : <button type="button" className="link" onClick={() => setFocus(null)}>Torna a tutte le coppie</button>}</p>}</> },
            { id: 'tempo', title: `${NAMES[i]} e ${NAMES[j]} nel tempo`, kind: 'historical', answer: i === j ? 'Scegli due strumenti diversi.' : last ? `Nell’ultimo anno ${num(last.v)}; in passato tra ${num(Math.min(...seen))} e ${num(Math.max(...seen))}.` : 'Servono i prezzi reali.',
              body: () => <>{!show && <div className="pick-pair"><select className="field" aria-label="Primo strumento" value={i} onChange={choose(0)}>{HOLDINGS.map((h, q) => <option key={h.id} value={q}>{h.name}</option>)}</select> e <select className="field" aria-label="Secondo strumento" value={j} onChange={choose(1)}>{HOLDINGS.map((h, q) => <option key={h.id} value={q}>{h.name}</option>)}</select></div>}
                <Keep on={[roll, i, j, show]}>{i !== j && (roll ? <Named y="Correlazione, ultime 52 settimane"><Lines label="Correlazione sulle ultime 52 settimane" data={roll} series={[{ key: 'v', name: 'Correlazione a 52 settimane', color: INK.navy }]} fmt={(v) => num(v)} xFmt={(x) => month(String(x))} height={210} /></Named> : <NoMarket what="La correlazione nel tempo" />)}</Keep></> },
          ]}
          alerts={[...alerts(p), ...(P && !split ? ['Periodi calmi e turbolenti non distinguibili: servono almeno due anni di prezzi e una serie di confronto.'] : [])]}
          source={now ? `Correlazioni osservate nelle ${now.weeks} settimane ${calm}, senza correzioni.` : source.risk(p)[1]}
          basis={[...(k ? [['hypothetical', `Shock: ogni correlazione avvicinata a 1 del ${k}%.`] as ['hypothetical', string]] : []), ...(split ? [['estimated', 'Una settimana è turbolenta quando il mercato era stato nel quarto più volatile nelle 13 settimane precedenti.'] as ['estimated', string]] : [])]}
          method={<>
            <p><b>Correlazione</b> ρᵢⱼ = Σᵢⱼ ÷ (σᵢσⱼ), dalla covarianza in uso. <b>Shock</b>: ρ′ = ρ + k(1 − ρ), che resta semidefinita positiva; ne segue σ² = (1 − k)σ₀² + k(Σwᵢσᵢ)². <b>Mobile</b>: Pearson sulle ultime 52 settimane.</p>
            <p><b>Settimane calme e turbolente</b>: divise in anticipo, dalla volatilità di {p.own ? 'confronto' : 'MSCI World'} nelle 13 settimane precedenti. La correlazione «se i legami non fossero cambiati» applica a tutta la storia la sola variazione di ampiezza del mercato (Boyer, Gibson e Loretan 1999; Forbes e Rigobon 2002): conta la distanza da quella, non dalla media generale. <b>Per somiglianza</b>: raggruppamento gerarchico a legame medio su 1 − ρ.</p>
          </>}>
          <Keep on={[grid, by, pair, focus, setFocus]}>{grid && <div className="heat"><Heatmap labels={grid.labels} matrix={grid.matrix} digits={by === 'pillar'} splits={splits} selected={by === 'holding' ? at : null} onPick={by === 'holding' ? (x, y) => x !== y && setPair([seq[x], seq[y]]) : undefined} onLabel={by === 'holding' ? (x) => setFocus(focus === seq[x] ? null : seq[x]) : undefined} focus={focus === null ? null : seq.indexOf(focus)} /></div>}</Keep>
        </Frame>);
    }}</Gate>
  );
}
