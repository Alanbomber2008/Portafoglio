import { useEffect, useState } from 'react';
import { Fan, Histogram } from '../charts/charts';
import { Metric, Notice, NumField, Page, Panel, Scroll, Seg } from '../components/ui';
import { PUBLISHED, PUBLISHED_MC } from '../data/portfolio';
import { PCTS, validateMc, type McInput, type McResult } from '../simulations/montecarlo';
import { csv, download, eur, eurM, frac, num, pct, stamp } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { useTask } from '../utils/useTask';

export function MonteCarlo() {
  const p = usePortfolio();
  const a = p.current;
  const base = { mu: +((a?.ret ?? PUBLISHED.expectedReturn / 100) * 100).toFixed(2), vol: +((a?.risk.vol ?? PUBLISHED.expectedVol / 100) * 100).toFixed(2) };
  const [f, setF] = useState({ capital: p.capital, mu: base.mu, vol: base.vol, years: 3, sims: 10000, monthly: 0, dist: 't5' as McInput['dist'], seed: 42 });
  const { busy, result: r, error, run } = useTask<McResult>();
  const input: McInput = { ...f, mu: f.mu / 100, vol: f.vol / 100 };
  const problem = validateMc(input);
  const start = () => !problem && run({ kind: 'mc', input });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!problem) run({ kind: 'mc', input }); }, []);
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const stale = r && JSON.stringify(r.input) !== JSON.stringify(input);
  const usual = r && !stale && f.years === 3 && f.mu === 8.3 && f.vol === 15 && f.dist === 't5' && f.monthly === 0;
  const pc = (v: number) => frac((v - r!.invested) / r!.paidIn, 1, true);
  const exportCsv = () => r && download(`unica-monte-carlo-${stamp()}.csv`, csv([['years', ...PCTS.map((q) => `p${q}`)], ...r.bands.map((b) => [+b.t.toFixed(3), ...b.q.map((x) => Math.round(x))])]), 'text/csv');

  return (
    <Page title="Monte Carlo" lede="Thousands of possible paths for the portfolio’s value. A way to see the range, not a forecast." actions={<button type="button" className="btn" disabled={!r} onClick={exportCsv}>Export percentiles (CSV)</button>}>
      <div className="grid items-start gap-5 lg:grid-cols-[310px_minmax(0,1fr)]">
        <Panel title="Inputs" kind="assumed">
          <form noValidate className="grid gap-3" onSubmit={(e) => { e.preventDefault(); start(); }}>
            <NumField label="Starting capital" suffix="€" value={f.capital} min={1} max={1e12} step={100000} onChange={set('capital')} />
            <div className="grid grid-cols-2 gap-3"><NumField label="Return a year" suffix="%" value={f.mu} min={-100} max={100} onChange={set('mu')} /><NumField label="Volatility" suffix="%" value={f.vol} min={0} max={200} onChange={set('vol')} /></div>
            {(f.mu !== base.mu || f.vol !== base.vol) && <button type="button" className="justify-self-start text-navy underline" onClick={() => setF((s) => ({ ...s, ...base }))}>Use the current portfolio: {num(base.mu)}% and {num(base.vol)}%</button>}
            <NumField label="Horizon" suffix="years" value={f.years} min={0.25} max={20} step={1} onChange={set('years')} />
            <NumField label="Added each month" suffix="€, negative to withdraw" value={f.monthly} step={1000} onChange={set('monthly')} />
            <NumField label="Simulations" value={f.sims} min={100} max={50000} step={1000} integer onChange={set('sims')} />
            <div><span className="mb-1 block text-[0.86rem] text-muted">Weekly returns follow</span><Seg label="Distribution" value={f.dist} onChange={set('dist')} options={[{ id: 't5', label: 'Student-t, 5 df' }, { id: 'normal', label: 'Normal' }]} /></div>
            <div className="flex items-end gap-2"><NumField className="flex-1" label="Seed" value={f.seed} min={0} max={4294967295} step={1} integer onChange={set('seed')} /><button type="button" className="btn" onClick={() => setF((s) => ({ ...s, seed: Math.floor(Math.random() * 1e6) }))}>New seed</button></div>
            {problem && <Notice tone="error">{problem}</Notice>}
            <button className="btn btn-primary" disabled={busy || !!problem}>{busy ? 'Running…' : 'Run the simulation'}</button>
            <p className="text-[0.86rem] text-muted">The same inputs and seed always give the same result.</p>
          </form>
        </Panel>
        <div className="grid gap-5">
          {error && <Notice tone="error">{error}</Notice>}
          {stale && !busy && <Notice tone="warn">The inputs changed. Run the simulation to update these results.</Notice>}
          {!r && busy && <p className="text-muted" role="status">Running…</p>}
          {r && (
            <>
              <Panel title={`Portfolio value over ${num(r.input.years, r.input.years % 1 ? 2 : 0)} ${r.input.years === 1 ? 'year' : 'years'}`} kind="simulated"><Fan r={r} /></Panel>
              <Panel title="Final value" kind="simulated" note={r.input.monthly ? r.input.monthly > 0 ? `Returns are measured on the ${eur(r.paidIn)} paid in. The highest 1% of outcomes is not drawn.` : `Returns are measured on the ${eur(r.paidIn)} paid in and count planned withdrawals as received, so they flatter the paths that run out of money. The highest 1% of outcomes is not drawn.` : 'The highest 1% of outcomes is not drawn.'}>
                <Scroll><table className="tbl"><thead><tr><th>Percentile</th>{PCTS.map((q) => <th key={q} className="num">P{q}</th>)}</tr></thead><tbody><tr><td>Value</td>{r.finals.map((v, i) => <td key={i} className="num font-medium">{eurM(v)}</td>)}</tr><tr><td>Total return</td>{r.finals.map((v, i) => <td key={i} className="num">{pc(v)}</td>)}</tr></tbody></table></Scroll>
                <div className="mt-5"><Histogram r={r} /></div>
              </Panel>
              <Panel title="Risk over the horizon">
                <div className="grid gap-x-10 md:grid-cols-2">
                  <div><Metric label="Probability of loss" value={frac(r.probLoss)} compare={`95% interval ${frac(r.probLossCI[0])} to ${frac(r.probLossCI[1])}`} kind="simulated" source="platform" method="Share of paths that end below the money put in. The interval reflects the number of simulations only, not doubt about the inputs." />
                    <Metric label="Median" value={eurM(r.finals[3])} compare={`95% interval ${eurM(r.medianCI[0])} to ${eurM(r.medianCI[1])}`} kind="simulated" source="platform" method="Half the paths end above it. Interval from order statistics." />
                    <Metric label="Average" value={eurM(r.mean)} kind="simulated" source="platform" method="Above the median, because gains can be larger than losses." /></div>
                  <div><Metric label="VaR 95%" value={frac(r.var95, 1, true)} kind="simulated" source="platform" method="Total return at the 5th percentile, over the whole horizon." />
                    <Metric label="CVaR 95%" value={frac(r.cvar95, 1, true)} kind="simulated" source="platform" method="Average total return of the worst 5% of paths." />
                    <Metric label="Probability of a drawdown above 20%" value={frac(r.probDD20)} kind="simulated" source="platform" method="Share of paths that fall more than 20% from a previous peak at some point, measured weekly and excluding cash flows." />
                    {r.input.monthly < 0 && <Metric label="Probability of running out" value={frac(r.probRuin)} kind="simulated" source="platform" method="Share of paths where withdrawals exhaust the capital." />}</div>
                </div>
              </Panel>
            </>)}
          <Panel title="The team’s published simulations" kind="simulated" note="The bootstrap reshuffles 2020–2026 in blocks of eight weeks, so it inherits that period’s optimism. It needs the original weekly returns, which are not published, and cannot be rerun here.">
            <Scroll><table className="tbl"><thead><tr><th>Model</th><th className="num">Years</th><th className="num">P5</th><th className="num">Median</th><th className="num">P95</th><th className="num">Loss</th><th className="num">CVaR 95%</th><th className="num">Drawdown &gt;20%</th></tr></thead><tbody>
              {PUBLISHED_MC.map((m) => <tr key={m.model + m.years}><td>{m.model}</td><td className="num">{m.years}</td><td className="num">{pct(m.p5, 1, true)}</td><td className="num">{pct(m.median, 1, true)}</td><td className="num">{pct(m.p95, 1, true)}</td><td className="num">{m.loss}%</td><td className="num">{pct(m.cvar, 1, true)}</td><td className="num">{m.dd20}%</td></tr>)}
              {usual && r && <tr className="bg-[#f0f4fa]"><td className="font-medium">This platform, inputs above</td><td className="num">3</td><td className="num">{pc(r.finals[0])}</td><td className="num">{pc(r.finals[3])}</td><td className="num">{pc(r.finals[6])}</td><td className="num">{frac(r.probLoss, 0)}</td><td className="num">{frac(r.cvar95, 1, true)}</td><td className="num">{frac(r.probDD20, 0)}</td></tr>}
            </tbody></table></Scroll>
          </Panel>
          <Panel title="How it works, and what it leaves out"><div className="prose"><p>Each week the value changes by μ ÷ 52 + σ ÷ √52 × a random draw. The Student-t with 5 degrees of freedom is rescaled to the same volatility as the normal, but extreme weeks are far more common.</p></div>
            <ul className="bullets mt-3"><li>Return and volatility are held constant. In reality volatility arrives in clusters.</li><li>Weeks are independent, so a long, grinding bear market is rarer here than in life.</li><li>Over long horizons the total drifts towards a normal shape even with fat-tailed weeks.</li><li>Costs of roughly 0.2–0.3% a year and taxes are not included.</li><li>If the expected return is wrong, every path is wrong with it.</li></ul></Panel>
        </div>
      </div>
    </Page>
  );
}
