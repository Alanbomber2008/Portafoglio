import { useState } from 'react';
import { Bars, Donut, INK, Lines } from '../charts/charts';
import { CapitalRiskRibbon } from '../charts/special';
import { Gate } from '../components/Gate';
import { KindTag, Metric, Page, Panel, Scroll, Seg, Swatch } from '../components/ui';
import { ANNUAL_RETURNS, HOLDINGS, METRICS, PILLAR, PILLARS, PUBLISHED } from '../data/portfolio';
import { portfolioReturns } from '../analytics/series';
import { pillarWeight } from '../engine/portfolio';
import { eurM, frac, num, pct } from '../utils/format';
import { go } from '../utils/router';
import { usePortfolio } from '../utils/store';
import { classSlices, pillarRisk, pillarSlices } from './shared';

export function Dashboard() {
  const p = usePortfolio();
  const [by, setBy] = useState<'pillar' | 'class'>('pillar');
  const [perf, setPerf] = useState<'annual' | 'growth' | 'imported'>('annual');
  const slices = by === 'pillar' ? pillarSlices(p.weights) : classSlices(p.weights);
  const total = slices.reduce((s, x) => s + x.value, 0);
  const pub = p.asPublished;
  const series = p.table ? portfolioReturns(p.table, p.weights) : null;
  let g = 100;
  const growth = [{ x: 'Start 2020', v: 100 }, ...ANNUAL_RETURNS.map((y) => ({ x: `End ${y.year}`, v: (g *= 1 + y.value / 100) }))];
  let c = 1;
  const imported = series && p.table ? [{ x: p.table.dates[0], v: 0 }, ...series.map((r, i) => ({ x: p.table!.dates[i + 1], v: (c *= 1 + r) - 1 }))] : null;

  return (
    <Page title="Resilient Growth" lede="A €10 million mandate in 24 instruments and five pillars, built to keep standing when the forecast is wrong."
      actions={<><a className="btn btn-primary" href="#/allocation">Change the allocation</a><a className="btn" href="#/reports">Create a PDF report</a></>}>
      <Gate p={p}>{(a) => (
        <>
          <Panel title="Where the capital goes, and where the risk goes" kind={pub ? 'estimated' : 'hypothetical'}
            note={pub ? 'Risk shares are the published ones, rounded to ±0.1. Select a pillar to open its page.' : 'Recalculated from your changes with the current risk basis.'}>
            <CapitalRiskRibbon capital={PILLARS.map((x) => pillarWeight(p.weights, x.id))} risk={pub ? PILLARS.map((x) => x.riskShare) : pillarRisk(a)} />
          </Panel>

          <Panel title="Key figures" right={<span className="text-[0.86rem] text-muted">Select a figure to see its source and method</span>}>
            <div className="grid gap-x-10 md:grid-cols-2 xl:grid-cols-3">
              <div>
                <Metric {...METRICS.capital} label="Assets (mandate capital)" kind={p.capital === METRICS.capital.value ? 'actual' : 'hypothetical'} value={eurM(p.capital)} />
                <Metric {...METRICS.expReturn} value={frac(a.ret)} kind={pub ? 'estimated' : 'hypothetical'} compare={pub ? undefined : `Original ${pct(PUBLISHED.expectedReturn)}`} method={pub ? METRICS.expReturn.method : 'Weights × the return assumptions in use.'} source={pub ? 'deck' : 'platform'} />
                <Metric {...METRICS.expVol} value={frac(a.risk.vol)} kind={pub ? 'estimated' : 'hypothetical'} compare={pub ? undefined : `Original ${pct(PUBLISHED.expectedVol)}`} method={pub ? METRICS.expVol.method : '√(wᵀΣw) with the covariance matrix in use.'} source={pub ? 'deck' : 'platform'} />
                <Metric {...METRICS.sharpe} value={num(a.sharpe)} kind={pub ? 'estimated' : 'hypothetical'} compare={pub ? undefined : `Original ${num(PUBLISHED.sharpeExpected)}`} />
              </div>
              <div>
                <Metric label="Historical performance" kind="historical" source="report" value="+25.1% a year" method="Compound annual rate derived from the seven published yearly returns, 1 January 2020 to 4 December 2026. An in-sample simulation of the original weights, chosen with hindsight. Nobody earned it." />
                <Metric {...METRICS.histVol} value="Not published" />
                <Metric {...METRICS.histSharpe} value={num(PUBLISHED.sharpeHistorical)} />
                <Metric {...METRICS.maxDD} value={pct(PUBLISHED.maxDrawdown)} tone="loss" />
              </div>
              <div>
                <Metric label="VaR 95%, one year" kind="estimated" source="platform" value={frac(-a.var95)} tone="loss" method="Parametric, Student-t with 5 degrees of freedom. In 95 years out of 100 the model expects a smaller loss than this." />
                <Metric label="CVaR 95%, one year" kind="estimated" source="platform" value={frac(-a.cvar95)} tone="loss" method="Average loss in the worst 5% of years, on the same basis. The report’s own one-year simulation gives −21.2%." />
                <Metric label="Effective number of holdings" kind="estimated" source="platform" value={num(a.effective, 1)} method="1 ÷ Σw². How many equal positions would be this concentrated." />
                <Metric label="Five largest holdings" kind={p.modified ? 'hypothetical' : 'actual'} source="platform" value={pct(a.top5)} method="Sum of the five largest capital weights." />
              </div>
            </div>
          </Panel>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            <Panel title="Allocation" kind={p.modified ? 'hypothetical' : 'actual'} right={<Seg label="Group by" value={by} onChange={setBy} options={[{ id: 'pillar', label: 'By pillar' }, { id: 'class', label: 'By asset class' }]} />}>
              <div className="grid items-center gap-5 sm:grid-cols-[230px_1fr]">
                <Donut data={slices} onPick={(id) => go(by === 'pillar' ? `pillars/${id}` : `holdings/class-${id}`)} center={<><span className="font-serif text-[1.5rem] leading-none">{eurM(p.capital, 1)}</span><span className="mt-1 text-[0.84rem] text-muted">24 instruments</span></>} />
                <ul>{slices.map((s) => (
                  <li key={s.id} className="border-b border-line last:border-0"><a href={by === 'pillar' ? `#/pillars/${s.id}` : `#/holdings/class-${s.id}`} className="flex items-baseline justify-between gap-3 py-1.5 text-ink no-underline hover:underline"><span><Swatch color={s.color} />{s.name}</span><span className="whitespace-nowrap">{pct(s.value)} <span className="ml-2 text-muted">{eurM((p.capital * s.value) / total)}</span></span></a></li>
                ))}</ul>
              </div>
            </Panel>
            <Panel title="Performance" kind="historical" right={<Seg label="Performance view" value={imported ? perf : perf === 'imported' ? 'annual' : perf} onChange={setPerf} options={[{ id: 'annual', label: 'Yearly' }, { id: 'growth', label: 'Growth of 100' }, ...(imported ? [{ id: 'imported' as const, label: 'Your prices' }] : [])]} />}
              note={perf === 'imported' && imported ? 'Calculated from the price file you imported, rebalanced every period.' : 'The original weights replayed over 2020–2026, chosen with hindsight. *To 4 December 2026. Year-end points only: no path between them is published, so none is drawn as data.'}>
              {perf === 'imported' && imported ? <Lines label="Cumulative return from imported prices" data={imported} series={[{ key: 'v', name: 'Portfolio', color: INK.navy }]} fmt={(v) => frac(v, 0)} height={250} />
                : perf === 'growth' ? <Bars label="Value of 100 invested at the start of 2020, at each year end" height={250} data={growth.map((d) => ({ name: d.x.replace('End ', '').replace('Start 2020', 'Start'), v: d.v }))} series={[{ key: 'v', name: 'Value', color: INK.navy }]} fmt={(v) => num(v, 0)} />
                : <Bars label="Simulated return by calendar year" height={250} data={ANNUAL_RETURNS.map((d) => ({ name: d.year, v: d.value }))} series={[{ key: 'v', name: 'Return', color: INK.navy }]} fmt={(v) => pct(v, 0)} colorOf={(r) => (Number(r.v) < 0 ? INK.loss : INK.navy)} />}
            </Panel>
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            <Panel title="Risk contribution by holding" kind="estimated" note="Share of portfolio volatility. Within a pillar the calibrated model gives every holding the same volatility, so differences come from weight and correlation.">
              <Bars vertical label="Ten largest contributions to risk" labelWidth={128} data={HOLDINGS.map((h, i) => ({ name: h.name.replace(' (iShares)', ''), id: h.id, v: a.risk.share[i] * 100, c: PILLAR[h.pillar].color })).sort((x, y) => y.v - x.v).slice(0, 10)} series={[{ key: 'v', name: 'Share of risk', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} colorOf={(r) => String(r.c)} onPick={(r) => go(`holdings/${r.id}`)} />
              <a href="#/risk" className="mt-2 inline-block">See the full risk decomposition</a>
            </Panel>
            <Panel title="Thesis" kind="assumed">
              <div className="prose">
                <blockquote className="mb-4 border-l-2 border-gold pl-4 font-serif text-[1.18rem] leading-snug italic">“There is a lie everyone tells in finance interviews: pretending to know what will happen tomorrow by using yesterday’s chart.”</blockquote>
                <p>The portfolio does not try to predict extreme events. It tries to stop any single one from deciding everything, through five pillars, limits on every position, and rules written in advance.</p>
                <p>Its distinctive choice is 0% in crypto and 15% in the companies that secure systems against quantum computers. That 15% of capital becomes about 26% of risk, on purpose.</p>
                <p>Weights come from Black-Litterman: start from what the market implies, then move only where there is a reasoned view and only as far as the confidence in it.</p>
              </div>
              <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1"><a href="#/research">Read the research</a><a href="#/quantum">Post-quantum security</a><a href="#/black-swan">Black Swan analysis</a></p>
            </Panel>
          </div>

          <Panel title="Composition" right={<KindTag kind={p.modified ? 'hypothetical' : 'actual'} />}>
            <Scroll><table className="tbl">
              <thead><tr><th>Instrument</th><th>Pillar</th><th>Class</th><th className="num">Weight</th><th className="num">Capital</th><th className="num">Share of risk</th></tr></thead>
              <tbody>{HOLDINGS.map((h, i) => ({ h, i })).sort((x, y) => (p.weights[y.h.id] - p.weights[x.h.id])).map(({ h, i }) => (
                <tr key={h.id}><td><a href={`#/holdings/${h.id}`}>{h.name}</a></td><td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} />{PILLAR[h.pillar].name}</td><td>{h.assetClass}</td><td className="num">{pct(p.weights[h.id], 2)}</td><td className="num">{eurM((p.capital * p.weights[h.id]) / 100)}</td><td className="num">{frac(a.risk.share[i])}</td></tr>
              ))}</tbody>
              <tfoot><tr><td colSpan={3}>Total</td><td className="num">{pct(a.total, 2)}</td><td className="num">{eurM(p.capital)}</td><td className="num">100.0%</td></tr></tfoot>
            </table></Scroll>
          </Panel>
        </>
      )}</Gate>
    </Page>
  );
}
