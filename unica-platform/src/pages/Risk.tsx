import { useState } from 'react';
import { Bars, INK } from '../charts/charts';
import { Gate } from '../components/Gate';
import { KindTag, Metric, NumField, Notice, Page, Panel, Scroll, Seg, Swatch } from '../components/ui';
import { HOLDINGS, METRICS, PILLAR, PILLARS, PUBLISHED } from '../data/portfolio';
import { portfolioReturns, summary } from '../analytics/series';
import { sum } from '../engine/linalg';
import { parametricVar, type Tail } from '../engine/risk';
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
    <Page title="Risk engine" lede="Volatility, its sources, and what a bad year could cost.">
      <Gate p={p}>{(a, m) => {
        const pr = pillarRisk(a);
        const rows = HOLDINGS.map((h, i) => ({ h, i, weight: a.w[i], marginal: a.risk.marginal[i], risk: a.risk.share[i] })).sort((x, y) => y[sort] - x[sort]);
        const ret = p.table ? portfolioReturns(p.table, p.weights) : null;
        const hist = ret && p.table ? summary(ret, p.table.periodsPerYear, PUBLISHED.riskFree / 100) : null;
        const per = p.table ? ({ 252: 'one day', 52: 'one week', 12: 'one month', 4: 'one quarter', 1: 'one year' } as Record<number, string>)[p.table.periodsPerYear] : '';
        const kind = p.asPublished ? 'estimated' : 'hypothetical';
        const gap = Math.abs(sum(a.risk.component) - a.risk.vol);
        return (
          <>
            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Portfolio risk">
                <Metric label="Volatility, annualised" value={frac(a.risk.vol, 2)} kind={kind} source="platform" method="σ = √(wᵀΣw). With the original weights it equals the published 15.0%, because the group volatilities are solved to match it." />
                <Metric label="Historical volatility" value={hist ? frac(hist.vol, 2) : 'Needs prices'} kind={hist ? 'historical' : 'unavailable'} source={hist ? 'user' : 'platform'} method={hist ? 'Standard deviation of your imported returns, annualised.' : METRICS.histVol.method} />
                <Metric {...METRICS.maxDD} value={pct(PUBLISHED.maxDrawdown)} tone="loss" />
                <Metric label="Maximum drawdown from your prices" value={hist ? frac(hist.maxDD) : 'Needs prices'} kind={hist ? 'historical' : 'unavailable'} source={hist ? 'user' : 'platform'} method="Worst fall from a previous peak in the imported series." />
                <Metric label="Diversification ratio" value={num(a.diversification)} kind={kind} source="platform" method="Weighted average of stand-alone volatilities ÷ portfolio volatility. Above 1 means diversification is reducing risk." />
                <Metric label="Beta, published" value={num(PUBLISHED.beta)} kind="estimated" source="report" method="Stated by the team against global equities." />
              </Panel>
              <Panel title="Concentration">
                <Metric label="Herfindahl index, capital" value={num(a.hhi, 4)} kind={p.modified ? 'hypothetical' : 'actual'} source="platform" method="Σw². It is 0.0417 for 24 equal weights and 1 for a single holding." />
                <Metric label="Effective holdings, by capital" value={num(a.effective, 1)} kind={p.modified ? 'hypothetical' : 'actual'} source="platform" method="1 ÷ Σw²." />
                <Metric label="Effective holdings, by risk" value={num(1 / sum(a.risk.share.map((x) => x * x)), 1)} kind={kind} source="platform" method="1 ÷ Σ(share of risk)². Lower than the capital figure when risk is more concentrated than capital." />
                <Metric label="Five largest holdings" value={pct(a.top5)} kind={p.modified ? 'hypothetical' : 'actual'} source="platform" method="Sum of the five largest weights." />
                <Metric label="Largest contribution to risk" value={(() => { const i = a.risk.share.indexOf(Math.max(...a.risk.share)); return `${HOLDINGS[i].name}, ${frac(a.risk.share[i])}`; })()} kind={kind} source="platform" method="From the calibrated model. The report names Thales as the largest, at 8.0%. The model matches Thales but places Allianz slightly above it, because it has to give every holding in a pillar the same volatility." />
              </Panel>
            </div>

            <Panel title="Value at risk and expected shortfall" kind={kind} right={<Seg label="Distribution" value={tail} onChange={setTail} options={[{ id: 't5', label: 'Student-t, 5 df' }, { id: 'normal', label: 'Normal' }]} />}
              note="Loss relative to starting capital: quantile × σ × √T − μ × T. Scaling by √T assumes independent returns, which understates long slumps. CVaR is the average loss beyond VaR.">
              <NumField className="mb-4 max-w-[180px]" label="Horizon in years" value={years} min={0.02} max={10} step={0.25} onChange={setYears} />
              <Scroll><table className="tbl"><thead><tr><th>Method</th><th>Period</th><th>Confidence</th><th className="num">VaR</th><th className="num">VaR in euro</th><th className="num">CVaR</th><th className="num">CVaR in euro</th></tr></thead><tbody>
                {([95, 99] as const).map((c) => { const v = parametricVar(a.ret, a.risk.vol, years, c, tail); return <tr key={c}><td>Parametric</td><td>{num(years, years % 1 ? 2 : 0)} {years === 1 ? 'year' : 'years'}</td><td>{c}%</td><td className="num text-loss">{frac(-v.var)}</td><td className="num">{eur(-v.var * p.capital)}</td><td className="num text-loss">{frac(-v.cvar)}</td><td className="num">{eur(-v.cvar * p.capital)}</td></tr>; })}
                {hist ? ([['95%', hist.var95], ['99%', hist.var99]] as const).map(([c, v]) => <tr key={c}><td>Historical, your prices</td><td>{per}</td><td>{c}</td><td className="num text-loss">{frac(-v.var)}</td><td className="num">{eur(-v.var * p.capital)}</td><td className="num text-loss">{frac(-v.cvar)}</td><td className="num">{eur(-v.cvar * p.capital)}</td></tr>)
                  : <tr><td>Historical</td><td colSpan={6} className="text-muted">Not calculable: the source has no price series. <a href="#/data">Import prices</a> to add it.</td></tr>}
              </tbody></table></Scroll>
              <p className="mt-3 text-[0.9rem]">For comparison, the report’s own simulation gives a CVaR 95% of −21.2% over one year and −27.0% over three.</p>
            </Panel>

            <Panel title="Contribution to risk by pillar" kind={kind}>
              <Bars label="Capital and risk by pillar" vertical labelWidth={150} data={PILLARS.map((x, i) => ({ name: x.name, c: HOLDINGS.reduce((s, h, k) => s + (h.pillar === x.id ? a.w[k] * 100 : 0), 0), r: pr[i] }))} series={[{ key: 'c', name: 'Share of capital', color: INK.navy }, { key: 'r', name: 'Share of risk', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
            </Panel>

            <Panel title="Contribution to risk by instrument" kind={kind} right={<Seg label="Sort by" value={sort} onChange={setSort} options={[{ id: 'risk', label: 'Share of risk' }, { id: 'marginal', label: 'Marginal' }, { id: 'weight', label: 'Weight' }]} />}>
              <Scroll><table className="tbl"><thead><tr><th>Instrument</th><th className="num">Weight</th><th className="num">Volatility used</th><th className="num">Marginal (MCTR)</th><th className="num">Component</th><th className="num">Share</th></tr></thead>
                <tbody>{rows.map(({ h, i }) => <tr key={h.id} className="cursor-pointer" onClick={() => go(`holdings/${h.id}`)}><td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} /><a href={`#/holdings/${h.id}`} className="text-ink">{h.name}</a></td><td className="num">{frac(a.w[i], 2)}</td><td className="num">{frac(m.vols[i])}</td><td className="num">{num(a.risk.marginal[i], 3)}</td><td className="num">{num(a.risk.component[i] * 100)} pp</td><td className="num">{frac(a.risk.share[i])}</td></tr>)}</tbody>
                <tfoot><tr><td>Total</td><td className="num">{pct(a.total, 2)}</td><td /><td /><td className="num">{num(sum(a.risk.component) * 100)} pp</td><td className="num">{frac(sum(a.risk.share))}</td></tr></tfoot></table></Scroll>
              <p className="mt-3 text-[0.9rem]"><KindTag kind={kind} /> <span className={gap < 1e-9 ? 'text-gain' : 'text-loss'}>{gap < 1e-9 ? 'Reconciled' : 'Not reconciled'}</span>: components add up to {num(sum(a.risk.component) * 100, 4)}%, total volatility is {num(a.risk.vol * 100, 4)}%.</p>
            </Panel>

            <Notice title="Where these numbers come from">
              {m.basis === 'imported' ? 'Covariance comes from your price file: half Ledoit–Wolf shrinkage and half EWMA with λ 0.97, as in the deck.'
                : 'Correlations are the report’s own, read back from its heatmap. Volatilities are not published per instrument, so the engine solves for one value per group (six groups) that reproduces the published 15.0% volatility and all published risk shares. They describe a group, not a single instrument.'} <a href="#/data">See the methods and change the assumptions</a>.
            </Notice>
          </>);
      }}</Gate>
    </Page>
  );
}
