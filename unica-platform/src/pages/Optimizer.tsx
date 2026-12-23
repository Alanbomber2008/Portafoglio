import { useMemo, useState } from 'react';
import { Bars, INK, RiskReturn } from '../charts/charts';
import { CompareTable } from '../components/Compare';
import { Notice, NumField, Page, Panel, Scroll, Swatch } from '../components/ui';
import { HOLDINGS, LIMITS, PILLARS, PUBLISHED } from '../data/portfolio';
import { IDS } from '../engine/model';
import { analyse, type Weights } from '../engine/portfolio';
import type { Objective, Outcome, Problem } from '../optimization/optimizer';
import { frac, num, pct } from '../utils/format';
import { saveScenario, setState, usePortfolio } from '../utils/store';
import { useTask } from '../utils/useTask';
import { go } from '../utils/router';
import { CLASSES } from './shared';

type Goal = Objective['type'];
const GOALS: { id: Goal; label: string; help: string }[] = [
  { id: 'minVol', label: 'Lowest volatility', help: 'Uses the covariance only. Expected returns do not affect the answer.' },
  { id: 'maxSharpe', label: 'Highest Sharpe ratio', help: 'The best expected return above the risk-free rate per unit of volatility.' },
  { id: 'targetReturn', label: 'Target return', help: 'The least risky portfolio that is expected to reach a return.' },
  { id: 'volCap', label: 'Volatility ceiling', help: 'The highest expected return without exceeding a volatility.' },
  { id: 'riskAversion', label: 'Risk tolerance', help: 'Balances return against risk: maximises μ − ½·λ·σ². A higher λ is more cautious.' },
];

export function Optimizer() {
  const p = usePortfolio();
  const [goal, setGoal] = useState<Goal>('maxSharpe');
  const [target, setTarget] = useState(8);
  const [cap, setCap] = useState<number>(14);
  const [lambda, setLambda] = useState(4);
  const [stock, setStock] = useState<[number, number]>([0, LIMITS.stock]);
  const [other, setOther] = useState<[number, number]>([0, 10]);
  const [pil, setPil] = useState<Record<string, [number, number]>>(() => Object.fromEntries(PILLARS.map((x) => [x.id, [0, x.id === 'ai' || x.id === 'pqs' ? LIMITS.theme : 40]])));
  const [mandate, setMandate] = useState(true);
  const task = useTask<Outcome>();
  const [ran, setRan] = useState<unknown>(null);

  const key = useMemo(() => JSON.stringify([goal, target, cap, lambda, stock, other, pil, mandate, p.volOverrides, p.muOverrides, p.useImported]), [goal, target, cap, lambda, stock, other, pil, mandate, p.volOverrides, p.muOverrides, p.useImported]);
  const run = () => {
    if (!p.model) return;
    const pick = (f: (h: (typeof HOLDINGS)[number]) => boolean, lo: number, hi: number) => ({ a: HOLDINGS.map((h) => (f(h) ? 1 : 0)), lo: lo / 100, hi: hi / 100 });
    const problem: Problem = {
      cov: p.model.cov, mu: p.model.mu, rf: PUBLISHED.riskFree / 100,
      lo: HOLDINGS.map((h) => (h.assetClass === 'Equity' ? stock[0] : other[0]) / 100),
      hi: HOLDINGS.map((h) => (h.assetClass === 'Equity' ? stock[1] : other[1]) / 100),
      groups: [...PILLARS.map((x) => pick((h) => h.pillar === x.id, ...pil[x.id])), ...(mandate ? CLASSES.map((c) => pick((h) => h.assetClass === c.id, LIMITS[c.id][0], LIMITS[c.id][1])) : [])],
    };
    const objective: Objective = goal === 'targetReturn' ? { type: goal, value: target / 100 } : goal === 'volCap' ? { type: goal, value: cap / 100 } : goal === 'riskAversion' ? { type: goal, value: lambda } : { type: goal };
    setRan(key);
    task.run({ kind: 'opt', problem, objective });
  };

  const out = task.result;
  const stale = ran !== key;
  const weights: Weights | null = useMemo(() => {
    if (!out?.ok) return null;
    // Round to 0.01% and put the rounding difference on the largest holding.
    const r = out.best.w.map((w) => Math.round(w * 1e4) / 100);
    const big = r.indexOf(Math.max(...r));
    r[big] = +(r[big] + 100 - r.reduce((a, b) => a + b, 0)).toFixed(2);
    return Object.fromEntries(IDS.map((id, i) => [id, r[i]]));
  }, [out]);
  const best = weights && p.model && !stale && !task.busy ? analyse(weights, p.model) : null;
  const o = p.original;
  const implied = p.model && p.model.userMu.length === 0;
  const backToOriginal = best && o && HOLDINGS.every((h) => Math.abs(weights![h.id] - h.weight) < 1);
  const pair = (v: [number, number], set: (v: [number, number]) => void, label: string) => (
    <div className="grid grid-cols-[minmax(0,1fr)_78px_78px] items-center gap-2 py-1"><span>{label}</span><NumField hideLabel label={`${label}, minimum percent`} value={v[0]} min={0} max={100} step={0.5} onChange={(n) => set([n, v[1]])} /><NumField hideLabel label={`${label}, maximum percent`} value={v[1]} min={0} max={100} step={0.5} onChange={(n) => set([v[0], n])} /></div>);

  return (
    <Page title="Optimizer" lede="Mean-variance optimisation inside limits you set. It shows what the assumptions imply, not what to buy.">
      {p.modelError && <Notice tone="error" title="The optimizer needs a usable risk model">{p.modelError} <a href="#/data">Review the assumptions</a>.</Notice>}
      {implied && <Notice tone="warn" title="These returns were worked out from the original portfolio">The source gives no expected return per instrument, so the platform uses the returns that would make the original portfolio the best trade-off. Highest Sharpe therefore leads back to it when your limits allow. To test a different opinion, <a href="#/data">enter your own expected returns</a>. Lowest volatility does not depend on returns.</Notice>}
      <div className="grid items-start gap-5 lg:grid-cols-[350px_minmax(0,1fr)]">
        <Panel title="Goal and limits">
          <form noValidate onSubmit={(e) => { e.preventDefault(); run(); }}>
            <fieldset><legend className="sr-only">Goal</legend>
              {GOALS.map((g) => <label key={g.id} className="flex cursor-pointer gap-2 py-1"><input type="radio" name="goal" checked={goal === g.id} onChange={() => setGoal(g.id)} /><span>{g.label}{goal === g.id && <span className="block text-[0.86rem] text-muted">{g.help}</span>}</span></label>)}
            </fieldset>
            <div className="mt-2">
              {goal === 'targetReturn' && <NumField label="Target return" suffix="%" value={target} min={-20} max={60} onChange={setTarget} />}
              {goal === 'volCap' && <NumField label="Highest volatility allowed" suffix="%" value={cap} min={0.1} max={100} onChange={setCap} />}
              {goal === 'riskAversion' && <NumField label="Risk aversion λ" value={lambda} min={0.1} max={100} onChange={setLambda} />}
            </div>
            <div className="mt-5 grid grid-cols-[minmax(0,1fr)_78px_78px] gap-2 border-b border-[#aab3c2] pb-1 text-[0.84rem] text-muted"><span>Weight limits</span><span className="text-right">Min %</span><span className="text-right">Max %</span></div>
            {pair(stock, setStock, 'Each stock')}{pair(other, setOther, 'Each bond or metal')}
            {PILLARS.map((x) => <div key={x.id}>{pair(pil[x.id], (v) => setPil((s) => ({ ...s, [x.id]: v })), x.name)}</div>)}
            <label className="mt-3 flex gap-2"><input type="checkbox" checked={mandate} onChange={(e) => setMandate(e.target.checked)} /><span>Keep the mandate’s asset-class ranges<span className="block text-[0.86rem] text-muted">Equities 65–75%, bonds 10–15%, commodities 6–12%</span></span></label>
            <button className="btn btn-primary mt-4 w-full" disabled={!p.model || task.busy}>{task.busy ? 'Calculating…' : 'Find the portfolio'}</button>
          </form>
        </Panel>
        <div className="grid gap-5" aria-live="polite">
          {task.error && <Notice tone="error">{task.error}</Notice>}
          {!out && !task.error && !task.busy && <Notice>Choose a goal and limits, then select “Find the portfolio”.</Notice>}
          {task.busy && <p className="text-muted">Calculating the frontier…</p>}
          {out && !task.busy && stale && <Notice tone="warn">Something changed since the last run. Select “Find the portfolio” to update the result.</Notice>}
          {out && !out.ok && !stale && <Notice tone="error" title="No portfolio to show">{out.reason}</Notice>}
          {out?.ok && best && o && weights && p.model && (
            <>
              {backToOriginal && <Notice>This is the original portfolio, give or take 1% per holding. That is expected with these returns and limits.</Notice>}
              <Panel title="Efficient frontier" kind="hypothetical" note="Each point is the least risky portfolio for its expected return, inside your limits. It is as uncertain as the inputs.">
                <RiskReturn line={out.frontier} dots={[{ name: 'Original', x: o.risk.vol, y: o.ret, color: INK.gold }, { name: 'Optimised', x: best.risk.vol, y: best.ret, color: INK.navy }, ...(p.modified && p.current ? [{ name: 'Current', x: p.current.risk.vol, y: p.current.ret, color: '#7a4fb5' }] : [])]} />
              </Panel>
              <Panel title="Original and optimised" kind="hypothetical" right={<div className="flex flex-wrap gap-2"><button type="button" className="btn" onClick={() => { setState({ weights }); saveScenario(`Optimised: ${GOALS.find((g) => g.id === goal)!.label.toLowerCase()}`); go('scenarios'); }}>Save as scenario</button><button type="button" className="btn btn-primary" onClick={() => { setState({ weights }); go('allocation'); }}>Open in Allocation</button></div>}>
                <CompareTable a={o} b={best} bn="Optimised" />
                <p className="mt-3 text-muted">Moving from the original would trade {pct(HOLDINGS.reduce((s, h) => s + Math.abs(weights[h.id] - h.weight), 0) / 2)} of the portfolio. Trading costs are not included.</p>
              </Panel>
              <Panel title="What changes" kind="hypothetical">
                <Bars label="Pillar weights" vertical labelWidth={150} data={PILLARS.map((x) => ({ name: x.name, o: x.weight, n: HOLDINGS.reduce((s, h) => s + (h.pillar === x.id ? weights[h.id] : 0), 0) }))} series={[{ key: 'o', name: 'Original', color: INK.grey }, { key: 'n', name: 'Optimised', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
                <Scroll className="mt-4"><table className="tbl"><thead><tr><th>Instrument</th><th className="num">Original</th><th className="num">Optimised</th><th className="num">Change</th><th className="num">Risk, original</th><th className="num">Risk, optimised</th></tr></thead>
                  <tbody>{HOLDINGS.map((h, i) => ({ h, i, d: weights[h.id] - h.weight })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).map(({ h, i, d }) => <tr key={h.id}><td className="whitespace-nowrap"><Swatch color={PILLARS.find((x) => x.id === h.pillar)!.color} />{h.name}</td><td className="num">{pct(h.weight, 2)}</td><td className="num">{pct(weights[h.id], 2)}</td><td className="num">{Math.abs(d) < 0.005 ? 'none' : num(d).replace(/^(\d)/, '+$1') + ' pp'}</td><td className="num">{frac(o.risk.share[i])}</td><td className="num">{frac(best.risk.share[i])}</td></tr>)}</tbody></table></Scroll>
              </Panel>
              <Panel title="How to read this"><div className="prose"><p>The optimizer takes the expected returns and the covariance matrix as if they were certain. They are not. Small changes in expected returns can move the answer a lot, which is why the team rejected plain Markowitz on historical averages and set limits on every position.</p><p>Holdings that reach a minimum or maximum are there because of your limits, not because the model is sure about them.</p></div></Panel>
            </>)}
        </div>
      </div>
    </Page>
  );
}
