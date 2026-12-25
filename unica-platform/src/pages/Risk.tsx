import { useState } from 'react';
import { Bars, INK } from '../charts/charts';
import { Gate } from '../components/Gate';
import { KindTag, Metric, NumField, Notice, Page, Panel, Scroll, Seg, Swatch } from '../components/ui';
import { HOLDINGS, METRICS, PILLAR, PILLARS, PUBLISHED } from '../data/portfolio';
import { portfolioReturns, summary } from '../analytics/series';
import { sum } from '../engine/linalg';
import type { Tail } from '../engine/risk';
import { yearLoss } from '../engine/year';
import { eur, frac, num, pct } from '../utils/format';
import { go } from '../utils/router';
import { usePortfolio } from '../utils/store';
import { pillarRisk } from './shared';

export function Risk() {
  const p = usePortfolio();
  const [years, setYears] = useState(1);
  const [tail, setTail] = useState<Tail>('t5');
  const [sort, setSort] = useState<'risk' | 'marginal' | 'weight'>('risk');
  return (
    <Page title="Motore di rischio" lede="La volatilità, le sue fonti e quanto potrebbe costare un anno negativo.">
      <Gate p={p}>{(a, m) => {
        const pr = pillarRisk(a);
        const rows = HOLDINGS.map((h, i) => ({ h, i, weight: a.w[i], marginal: a.risk.marginal[i], risk: a.risk.share[i] })).sort((x, y) => y[sort] - x[sort]);
        const ret = p.table ? portfolioReturns(p.table, p.weights) : null;
        const hist = ret && p.table ? summary(ret, p.table.periodsPerYear, PUBLISHED.riskFree / 100) : null;
        const per = p.table ? ({ 252: 'un giorno', 52: 'una settimana', 12: 'un mese', 4: 'un trimestre', 1: 'un anno' } as Record<number, string>)[p.table.periodsPerYear] : '';
        const kind = p.asPublished ? 'estimated' : 'hypothetical';
        const gap = Math.abs(sum(a.risk.component) - a.risk.vol);
        return (
          <>
            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Rischio del portafoglio">
                <Metric label="Volatilità, annualizzata" value={frac(a.risk.vol, 2)} kind={kind} source="platform" method="σ = √(wᵀΣw). Con i pesi originali è pari al 15,0% pubblicato, perché le volatilità di gruppo sono risolte per riprodurlo." />
                <Metric label="Volatilità storica" value={hist ? frac(hist.vol, 2) : 'Servono i prezzi'} kind={hist ? 'historical' : 'unavailable'} source={hist ? 'user' : 'platform'} method={hist ? 'Deviazione standard dei rendimenti che hai importato, annualizzata.' : METRICS.histVol.method} />
                <Metric {...METRICS.maxDD} value={pct(PUBLISHED.maxDrawdown)} tone="loss" />
                <Metric label="Drawdown massimo dai tuoi prezzi" value={hist ? frac(hist.maxDD) : 'Servono i prezzi'} kind={hist ? 'historical' : 'unavailable'} source={hist ? 'user' : 'platform'} method="La peggiore caduta da un massimo precedente nella serie importata." />
                <Metric label="Indice di diversificazione" value={num(a.diversification)} kind={kind} source="platform" method="Media ponderata delle singole volatilità ÷ volatilità del portafoglio. Sopra 1 la diversificazione sta riducendo il rischio." />
                <Metric label="Beta, pubblicato" value={num(PUBLISHED.beta)} kind="estimated" source="report" method="Indicato dal team rispetto alle azioni globali." />
              </Panel>
              <Panel title="Concentrazione">
                <Metric label="Indice di Herfindahl, capitale" value={num(a.hhi, 4)} kind={p.modified ? 'hypothetical' : 'actual'} source="platform" method="Σw². Vale 0,0417 con 24 pesi uguali e 1 con una sola posizione." />
                <Metric label="Posizioni effettive, per capitale" value={num(a.effective, 1)} kind={p.modified ? 'hypothetical' : 'actual'} source="platform" method="1 ÷ Σw²." />
                <Metric label="Posizioni effettive, per rischio" value={num(1 / sum(a.risk.share.map((x) => x * x)), 1)} kind={kind} source="platform" method="1 ÷ Σ(quota di rischio)². È più basso del dato sul capitale quando il rischio è più concentrato del capitale." />
                <Metric label="Prime cinque posizioni" value={pct(a.top5)} kind={p.modified ? 'hypothetical' : 'actual'} source="platform" method="Somma dei cinque pesi più grandi." />
                <Metric label="Maggior contributo al rischio" value={(() => { const i = a.risk.share.indexOf(Math.max(...a.risk.share)); return `${HOLDINGS[i].name}, ${frac(a.risk.share[i])}`; })()} kind={kind} source="platform" method="Dal modello calibrato. Il report indica Thales come la maggiore, con l’8,0%. Il modello riproduce Thales ma pone Allianz poco sopra, perché deve dare la stessa volatilità a tutti gli strumenti di un pilastro." />
              </Panel>
            </div>

            <Panel title="Value at Risk ed expected shortfall" kind={kind} right={<Seg label="Distribuzione" value={tail} onChange={setTail} options={[{ id: 't5', label: 'Student-t, 5 gdl' }, { id: 'normal', label: 'Normale' }]} />}
              note="Perdita rispetto al capitale iniziale: quantile × σ × √T − μ × T. Scalare per √T presuppone rendimenti indipendenti e sottostima i ribassi lunghi. Il CVaR è la perdita media oltre il VaR.">
              <NumField className="mb-4 max-w-[180px]" label="Orizzonte in anni" value={years} min={0.02} max={10} step={0.25} onChange={setYears} />
              <Scroll><table className="tbl"><thead><tr><th>Metodo</th><th>Periodo</th><th>Confidenza</th><th className="num">VaR</th><th className="num">VaR in euro</th><th className="num">CVaR</th><th className="num">CVaR in euro</th></tr></thead><tbody>
                {([95, 99] as const).map((c) => { const v = yearLoss(a.ret, a.risk.vol, c, tail, years); return <tr key={c}><td>Parametrico</td><td>{num(years, years % 1 ? 2 : 0)} {years === 1 ? 'anno' : 'anni'}</td><td>{c}%</td><td className="num text-loss">{frac(-v.var)}</td><td className="num">{eur(-v.var * p.capital)}</td><td className="num text-loss">{frac(-v.cvar)}</td><td className="num">{eur(-v.cvar * p.capital)}</td></tr>; })}
                {hist ? ([['95%', hist.var95], ['99%', hist.var99]] as const).map(([c, v]) => <tr key={c}><td>Storico, dai tuoi prezzi</td><td>{per}</td><td>{c}</td><td className="num text-loss">{frac(-v.var)}</td><td className="num">{eur(-v.var * p.capital)}</td><td className="num text-loss">{frac(-v.cvar)}</td><td className="num">{eur(-v.cvar * p.capital)}</td></tr>)
                  : <tr><td>Storico</td><td colSpan={6} className="text-muted">Non calcolabile: la fonte non ha serie di prezzi. <a href="#/data">Importa i prezzi</a> per aggiungerlo.</td></tr>}
              </tbody></table></Scroll>
              <p className="mt-3 text-[0.9rem]">Per confronto, la simulazione del report dà un CVaR 95% di −21,2% su un anno e −27,0% su tre.</p>
            </Panel>

            <Panel title="Contributo al rischio per pilastro" kind={kind}>
              <Bars label="Capitale e rischio per pilastro" vertical labelWidth={150} data={PILLARS.map((x, i) => ({ name: x.name, c: HOLDINGS.reduce((s, h, k) => s + (h.pillar === x.id ? a.w[k] * 100 : 0), 0), r: pr[i] }))} series={[{ key: 'c', name: 'Quota di capitale', color: INK.navy }, { key: 'r', name: 'Quota di rischio', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
            </Panel>

            <Panel title="Contributo al rischio per strumento" kind={kind} right={<Seg label="Ordina per" value={sort} onChange={setSort} options={[{ id: 'risk', label: 'Quota di rischio' }, { id: 'marginal', label: 'Marginale' }, { id: 'weight', label: 'Peso' }]} />}>
              <Scroll><table className="tbl"><thead><tr><th>Strumento</th><th className="num">Peso</th><th className="num">Volatilità usata</th><th className="num">Marginale (MCTR)</th><th className="num">Componente</th><th className="num">Quota</th></tr></thead>
                <tbody>{rows.map(({ h, i }) => <tr key={h.id} className="cursor-pointer" onClick={() => go(`holdings/${h.id}`)}><td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} /><a href={`#/holdings/${h.id}`} className="text-ink">{h.name}</a></td><td className="num">{frac(a.w[i], 2)}</td><td className="num">{frac(m.vols[i])}</td><td className="num">{num(a.risk.marginal[i], 3)}</td><td className="num">{num(a.risk.component[i] * 100)} punti</td><td className="num">{frac(a.risk.share[i])}</td></tr>)}</tbody>
                <tfoot><tr><td>Totale</td><td className="num">{pct(a.total, 2)}</td><td /><td /><td className="num">{num(sum(a.risk.component) * 100)} punti</td><td className="num">{frac(sum(a.risk.share))}</td></tr></tfoot></table></Scroll>
              <p className="mt-3 text-[0.9rem]"><KindTag kind={kind} /> <span className={gap < 1e-9 ? 'text-gain' : 'text-loss'}>{gap < 1e-9 ? 'I conti tornano' : 'I conti non tornano'}</span>: le componenti sommano a {num(sum(a.risk.component) * 100, 4)}%, la volatilità totale è {num(a.risk.vol * 100, 4)}%.</p>
            </Panel>

            <Notice title="Da dove vengono questi numeri">
              {m.basis === 'imported' ? 'La covarianza viene dal tuo file di prezzi: metà shrinkage di Ledoit–Wolf e metà EWMA con λ 0,97, come nella presentazione.'
                : 'Le correlazioni sono quelle del report, rilette dalla sua mappa. Le volatilità non sono pubblicate per strumento, quindi il motore trova un valore per gruppo (sei gruppi) che riproduce la volatilità pubblicata del 15,0% e tutte le quote di rischio pubblicate. Descrivono un gruppo, non un singolo strumento.'} <a href="#/data">Vedi i metodi e cambia le ipotesi</a>.
            </Notice>
          </>);
      }}</Gate>
    </Page>
  );
}
