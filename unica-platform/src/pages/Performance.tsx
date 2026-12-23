import { useState } from 'react';
import { Bars, INK, Lines } from '../charts/charts';
import { Metric, Notice, NumField, Page, Panel, Scroll, Seg, signTone } from '../components/ui';
import { drawdowns, monthly, portfolioReturns, rolling, summary, toReturns, versus } from '../analytics/series';
import { ANNUAL_RETURNS, EPISODES, METRICS, PUBLISHED } from '../data/portfolio';
import { day, frac, num, pct } from '../utils/format';
import { usePortfolio, type Portfolio } from '../utils/store';

export function Performance() {
  const p = usePortfolio();
  const ret = p.table ? portfolioReturns(p.table, p.weights) : null;
  const [tab, setTab] = useState<'published' | 'imported'>(ret ? 'imported' : 'published');
  return (
    <Page title="Performance and benchmark" lede="What the published history shows, and what needs prices before it can be shown." actions={<a className="btn" href="#/data/prices">{p.table ? 'Manage price file' : 'Import prices'}</a>}>
      {p.table && <div><Seg label="Data" value={tab} onChange={setTab} options={[{ id: 'published', label: 'Published figures' }, { id: 'imported', label: 'Your price file' }]} /></div>}
      {tab === 'imported' && p.table ? (ret ? <Imported p={p} ret={ret} /> : <Notice tone="warn" title="The price file does not cover this portfolio">Every holding with a weight above zero needs a price column. <a href="#/data/prices">Check the file</a>.</Notice>) : <Published modified={p.modified} />}
    </Page>
  );
}

function Published({ modified }: { modified: boolean }) {
  const growth = ANNUAL_RETURNS.reduce((v, y) => v * (1 + y.value / 100), 1);
  const years = (Date.UTC(2026, 11, 4) - Date.UTC(2020, 0, 1)) / 864e5 / 365.25;
  return (
    <>
      <Notice tone="warn" title="Read this history with care">It replays the original weights over 2020–2026. The holdings were chosen in December 2026, knowing who had won. {PUBLISHED.weeks} weeks contain one real bear market. An equal-weight mix of the same names scored a higher Sharpe ratio, {num(PUBLISHED.sharpeEqualWeightHistorical)} against {num(PUBLISHED.sharpeHistorical, 2)}.{modified && ' These figures describe the original portfolio, not your modified one.'}</Notice>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel title="Return by calendar year" kind="historical" note="*To 4 December 2026.">
          <Bars label="Simulated return by year" data={ANNUAL_RETURNS.map((d) => ({ name: d.year, v: d.value }))} series={[{ key: 'v', name: 'Return', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} colorOf={(r) => (Number(r.v) < 0 ? INK.loss : INK.navy)} />
        </Panel>
        <Panel title="Summary">
          <Metric label="Cumulative return" value={frac(growth - 1, 0, true)} kind="historical" source="platform" method="The seven published yearly returns compounded. Each is rounded to 0.1, so the total is approximate." />
          <Metric label="Annualised return" value={frac(growth ** (1 / years) - 1, 1, true)} kind="historical" source="platform" method={`The cumulative return over ${years.toFixed(1)} years. This is history chosen with hindsight; the forward estimate is 8.3%.`} />
          <Metric {...METRICS.histSharpe} value={num(PUBLISHED.sharpeHistorical, 2)} />
          <Metric {...METRICS.maxDD} value={pct(PUBLISHED.maxDrawdown)} tone="loss" />
          <Metric {...METRICS.histVol} value="Not published" />
        </Panel>
      </div>
      <Panel title="Against a benchmark, event by event" kind="historical" note="Composite: the reference portfolio used by the team, whose make-up is not published. World equities: MSCI World as quoted in the report. The source gives no benchmark return for full years, so none is shown.">
        <Bars label="Portfolio and benchmarks in five events" vertical labelWidth={170} data={EPISODES.map((e) => ({ name: e.name, p: e.portfolio, c: e.composite, w: e.world }))} series={[{ key: 'p', name: 'Portfolio', color: INK.navy }, { key: 'c', name: 'Composite reference', color: INK.gold }, { key: 'w', name: 'MSCI World', color: INK.grey }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
      </Panel>
      <Panel title="What the source does not allow" note="The report shows some of these as pictures. Reading a line off a picture and presenting it as data would be inventing observations, so the platform does not.">
        <table className="tbl"><tbody>{[['Monthly returns', 'needs monthly or finer prices'], ['Rolling return and volatility', 'needs a price series'], ['Drawdown path', 'only the maximum, −25.4%, is published'], ['Historical volatility and historical VaR', 'needs a price series'], ['Tracking error and information ratio', 'needs a benchmark series']].map(([l, d]) => <tr key={l}><td>{l}</td><td className="text-muted">{d}</td></tr>)}</tbody></table>
        <p className="mt-3"><a href="#/data/prices">Import a price file</a> and all of them are calculated here.</p>
      </Panel>
    </>
  );
}

function Imported({ p, ret }: { p: Portfolio; ret: number[] }) {
  const t = p.table!;
  const [win, setWin] = useState(Math.min(t.periodsPerYear, Math.max(3, Math.floor(ret.length / 3))));
  const rf = PUBLISHED.riskFree / 100;
  const s = summary(ret, t.periodsPerYear, rf);
  const br = t.benchmark ? toReturns(t.benchmark) : null;
  const b = br && summary(br, t.periodsPerYear, rf);
  const v = br && versus(ret, br, t.periodsPerYear);
  const cum = (r: number[]) => { let x = 1; return [0, ...r.map((q) => (x *= 1 + q) - 1)]; };
  const pc = cum(ret), bc = br && cum(br);
  const dp = drawdowns(ret).path, db = br && drawdowns(br).path;
  const roll = win <= ret.length ? rolling(t.dates, ret, win, t.periodsPerYear) : [];
  const months = t.periodsPerYear >= 12 ? monthly(t.dates, ret) : null;
  const years = months ? [...new Set(months.map((m) => m.month.slice(0, 4)))] : [];
  const biggest = months ? Math.max(...months.map((m) => Math.abs(m.value))) : 1;
  const series = [{ key: 'p', name: 'Portfolio', color: INK.navy }, ...(br ? [{ key: 'b', name: 'Benchmark', color: INK.gold }] : [])];
  const rows: [string, number, number | undefined, (n: number) => string][] = [
    ['Cumulative return', s.cumulative, b?.cumulative, (n) => frac(n)], ['Annualised return', s.annual, b?.annual, (n) => frac(n)], ['Volatility', s.vol, b?.vol, (n) => frac(n)], ['Sharpe ratio', s.sharpe, b?.sharpe, (n) => num(n)],
    ['Sortino ratio', s.sortino, b?.sortino, (n) => num(n)], ['Calmar ratio', s.calmar, b?.calmar, (n) => num(n)], ['Maximum drawdown', s.maxDD, b?.maxDD, (n) => frac(n)],
  ];
  const x = (d: number | string) => day(String(d));
  return (
    <>
      <p className="text-muted">{t.name}: {t.dates.length} dates, {day(t.dates[0])} to {day(t.dates[t.dates.length - 1])}. Weights are reset every period, before costs. Risk-free rate {pct(PUBLISHED.riskFree)}. {t.benchmark ? 'Benchmark: the “benchmark” column of your file.' : 'The file has no benchmark column, so no comparison is shown.'} The platform cannot confirm where the prices come from.</p>
      <Panel title="Cumulative return" kind="historical"><Lines zoom label="Cumulative return" data={t.dates.map((d, i) => ({ x: d, p: pc[i], b: bc ? bc[i] : null }))} series={series} fmt={(n) => frac(n, 0)} xFmt={x} height={310} /></Panel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Measures" kind="historical"><table className="tbl"><thead><tr><th>Measure</th><th className="num">Portfolio</th>{b && <th className="num">Benchmark</th>}</tr></thead><tbody>{rows.map(([l, a, c, f]) => <tr key={l}><td>{l}</td><td className="num font-medium">{f(a)}</td>{b && <td className="num">{f(c!)}</td>}</tr>)}</tbody></table>
          {v && <table className="tbl mt-4"><tbody>{([['Beta', num(v.beta)], ['Correlation', num(v.correlation)], ['Tracking error', frac(v.trackingError)], ['Information ratio', num(v.information)]]).map(([l, n]) => <tr key={l}><td>{l}</td><td className="num">{n}</td></tr>)}</tbody></table>}</Panel>
        <Panel title="Drawdown" kind="historical"><Lines zoom area label="Drawdown from previous peak" data={t.dates.map((d, i) => ({ x: d, p: dp[i], b: db ? db[i] : null }))} series={series} fmt={(n) => frac(n, 0)} xFmt={x} /></Panel>
      </div>
      <Panel title="Rolling volatility and return" kind="historical" right={<NumField className="w-[170px]" label="Window" suffix="periods" value={win} min={3} max={ret.length} step={1} integer onChange={setWin} />}>
        <div className="grid gap-6 lg:grid-cols-2">
          <div><h3 className="mb-2 text-[1.05rem]">Volatility, annualised</h3><Lines zoom label="Rolling volatility" data={roll.map((r) => ({ x: r.date, v: r.vol }))} series={[{ key: 'v', name: 'Volatility', color: INK.navy }]} fmt={(n) => frac(n)} xFmt={x} height={230} /></div>
          <div><h3 className="mb-2 text-[1.05rem]">Return, annualised</h3><Lines zoom label="Rolling return" data={roll.map((r) => ({ x: r.date, v: r.ret }))} series={[{ key: 'v', name: 'Return', color: INK.navy }]} fmt={(n) => frac(n, 0)} xFmt={x} height={230} /></div>
        </div>
      </Panel>
      {months ? <Panel title="Monthly returns" kind="historical" note="The first and last months may be partial."><Scroll><table className="tbl"><thead><tr><th>Year</th>{['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m) => <th key={m} className="num">{m}</th>)}</tr></thead>
        <tbody>{years.map((y) => <tr key={y}><td>{y}</td>{Array.from({ length: 12 }, (_, k) => { const m = months.find((q) => q.month === `${y}-${String(k + 1).padStart(2, '0')}`); return <td key={k} className={`num ${m ? signTone(m.value) : 'text-muted'}`} style={m ? { background: `rgba(${m.value < 0 ? '165,56,47' : '31,107,74'},${(0.2 * Math.abs(m.value)) / biggest})` } : undefined}>{m ? frac(m.value) : '–'}</td>; })}</tr>)}</tbody></table></Scroll></Panel>
        : <Notice>Monthly returns need at least one price a month.</Notice>}
    </>
  );
}
