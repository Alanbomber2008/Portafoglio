import { useEffect, useMemo, useState } from 'react';
import { Fan, Histogram } from '../charts/charts';
import { Notice, NumField, Scroll, Seg } from '../components/ui';
import { PUBLISHED_MC } from '../data/portfolio';
import { PANEL } from '../engine/market';
import { PCTS } from '../simulations/montecarlo';
import { validateMv, type McMethod, type MvInput, type MvResult } from '../simulations/multivariate';
import { csv, download, eurM, frac, it, num, pct, stamp } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { useTask } from '../utils/useTask';
import { Card, Frame, Kpi, Kpis, Slide, useHeight } from './kit';

const METHODS: { id: McMethod; label: string }[] = [{ id: 't', label: 'Student-t' }, { id: 'normal', label: 'Normale' }, { id: 'bootstrap', label: 'Bootstrap' }];
export function MonteCarlo() {
  const p = usePortfolio(), a = p.current, m = p.model, tall = useHeight(400);
  const [method, setMethod] = useState<McMethod>('t');
  const [f, setF] = useState({ years: 3, sims: 5000, monthly: 0, df: 5, block: 8, seed: 42 });
  const [recentre, setRecentre] = useState(true);
  const [reb, setReb] = useState<'quarterly' | 'never'>('quarterly');
  const set = (k: keyof typeof f) => (x: number) => setF((s) => ({ ...s, [k]: x }));
  const input = useMemo<MvInput | null>(() => a && m && { capital: p.capital, w: a.w, mu: m.mu, cov: m.cov, rets: method === 'bootstrap' ? PANEL?.rets ?? null : null, method, ...f, recentre, rebalance: reb, cost: p.slippage / 1e4, fee: p.fee / 100 }, [a, m, p.capital, p.slippage, p.fee, method, f, recentre, reb]);
  const problem = input ? validateMv(input) : 'I pesi devono sommare a 100%.';
  const { busy, result, error, run } = useTask<MvResult>();
  // Which input the shown result belongs to. Compared by reference: any change makes a new input.
  const [ran, setRan] = useState<MvInput | null>(null);
  useEffect(() => {
    if (!input || problem || ran === input) return;
    const t = setTimeout(() => { setRan(input); run({ kind: 'mv', input }); }, 180);
    return () => clearTimeout(t);
  }, [input, problem, ran, run]);
  const fresh = ran === input && !busy, r = result;
  const rel = (x: number) => frac((x - r!.invested) / r!.paidIn, 1, true), note = (s: string) => <span className="text-muted">{s}</span>;
  const save = () => r && download(`unica-monte-carlo-${stamp()}.csv`, csv([['anni', ...PCTS.map((q) => `p${q}`)], ...r.bands.map((b) => [+b.t.toFixed(3), ...b.q.map((x) => Math.round(x))])]), 'text/csv');
  return (
    <Frame id="mc" pick={<Seg label="Modello" value={method} onChange={setMethod} options={METHODS} />}
      kpis={r ? <Kpis>
        <Kpi label="Mediana, P50" value={eurM(r.finals[3])} sub={note(rel(r.finals[3]))} />
        <Kpi label="P5" value={eurM(r.finals[0])} sub={note(rel(r.finals[0]))} /><Kpi label="P95" value={eurM(r.finals[6])} sub={note(rel(r.finals[6]))} />
        <Kpi label="VaR 95%" value={frac(r.var95, 1, true)} sub={note(`CVaR ${frac(r.cvar95, 1, true)}`)} hint="Sull’intero orizzonte, sul capitale versato" />
        <Kpi label="Drawdown massimo mediano" value={frac(-r.ddMedian)} sub={note(`uno su venti oltre ${frac(-r.dd95, 0)}`)} />
        <Kpi label={r.probRuin ? 'Capitale esaurito' : 'Rischio di perdita'} value={frac(r.probRuin || r.probLoss)} sub={note(`a ${num(r.input.years, r.input.years % 1 ? 2 : 0)} ${r.input.years === 1 ? 'anno' : 'anni'}`)} />
      </Kpis> : <Kpis><Kpi label="Simulazione" value="…" /></Kpis>}
      controls={<>
        <h2>Simulazione</h2>
        <Slide label="Orizzonte" unit="(anni)" value={f.years} min={1} max={10} lo={0.25} step={1} onChange={set('years')} />
        <Slide label="Percorsi" value={f.sims} min={1000} max={20000} lo={100} step={1000} integer onChange={set('sims')} />
        {method === 't' && <Slide label="Gradi di libertà" unit="(meno = code più grasse)" value={f.df} min={3} max={30} integer onChange={set('df')} />}
        {method === 'bootstrap' && <><Slide label="Blocco" unit="(settimane)" value={f.block} min={1} max={26} integer onChange={set('block')} /><label className="check"><input type="checkbox" checked={recentre} onChange={(e) => setRecentre(e.target.checked)} />Usa i rendimenti attesi, non quelli passati</label></>}
        <Slide label="Versamento mensile" unit="(€)" value={f.monthly} min={-100000} max={100000} lo={-1e8} hi={1e8} step={5000} onChange={set('monthly')} />
        <label className="check"><input type="checkbox" checked={reb === 'quarterly'} onChange={(e) => setReb(e.target.checked ? 'quarterly' : 'never')} />Ribilancia ogni trimestre</label>
        <div className="seed"><NumField label="Seme" value={f.seed} min={0} max={4294967295} step={1} integer onChange={set('seed')} /><button type="button" className="btn" onClick={() => set('seed')(Math.floor(Math.random() * 1e6))}>Nuovo seme</button></div>
        <p role="status" className={problem || error ? 'text-loss' : 'text-muted'}>{problem ?? error ?? (fresh && r ? `${it(r.input.sims)} percorsi, 24 strumenti.` : 'Calcolo in corso…')}</p>
      </>}
      details={<>
        <p className="formula">rₜ = μ ÷ 52 + L z √((ν − 2) ÷ χ²ᵥ), LLᵀ = Σ ÷ 52, z ~ N(0, I)</p>
        <p>Un solo χ² per settimana: gli strumenti condividono le settimane cattive. Il bootstrap ripesca blocchi di settimane vere e non presume alcuna distribuzione. Costi: {num(p.slippage, 0)} pb per scambio, {pct(p.fee, 2)} l’anno. Stesso seme, stesso risultato.</p>
        {r && <Scroll><table className="tbl"><thead><tr><th>Percentile</th>{PCTS.map((q) => <th key={q} className="num">P{q}</th>)}</tr></thead><tbody><tr><td>Valore</td>{r.finals.map((x, i) => <td key={i} className="num">{eurM(x)}</td>)}</tr><tr><td>Rendimento</td>{r.finals.map((x, i) => <td key={i} className="num">{rel(x)}</td>)}</tr></tbody></table></Scroll>}
        <Scroll><table className="tbl"><thead><tr><th>Pubblicato nel report</th><th className="num">Anni</th><th className="num">P5</th><th className="num">Mediana</th><th className="num">P95</th><th className="num">CVaR 95%</th></tr></thead><tbody>{PUBLISHED_MC.map((x) => <tr key={x.model + x.years}><td>{x.model}</td><td className="num">{x.years}</td><td className="num">{pct(x.p5, 1, true)}</td><td className="num">{pct(x.median, 1, true)}</td><td className="num">{pct(x.p95, 1, true)}</td><td className="num">{pct(x.cvar, 1, true)}</td></tr>)}</tbody></table></Scroll>
        <button type="button" className="btn" disabled={!r} onClick={save}>Percentili in CSV</button>
      </>}>
      {problem && <Notice tone="warn">{problem}</Notice>}
      {r && <div className={`split wide ${fresh ? '' : 'stale'}`}><Card title="Valore nel tempo"><Fan r={r} height={tall} /></Card><Card title="Valore finale"><Histogram r={r} height={tall} /></Card></div>}
    </Frame>
  );
}
