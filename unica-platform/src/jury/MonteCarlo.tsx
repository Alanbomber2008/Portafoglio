import { useEffect, useMemo, useState } from 'react';
import { Fan, Histogram } from '../charts/charts';
import { Notice, NumField, Scroll, Seg } from '../components/ui';
import { PUBLISHED, PUBLISHED_MC } from '../data/portfolio';
import { PCTS, validateMc, type McInput, type McResult } from '../simulations/montecarlo';
import { csv, download, eur, eurM, frac, it, num, pct, stamp } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { useTask } from '../utils/useTask';
import { Card, Kpi, Kpis, Slide } from './kit';

export function MonteCarlo() {
  const p = usePortfolio();
  const a = p.current;
  // Capital, return and volatility follow the portfolio until you set your own.
  const base = { capital: p.capital, mu: +((a?.ret ?? PUBLISHED.expectedReturn / 100) * 100).toFixed(2), vol: +((a?.risk.vol ?? PUBLISHED.expectedVol / 100) * 100).toFixed(2) };
  const [own, setOwn] = useState<Partial<typeof base>>({});
  const [f, setF] = useState({ years: 3, sims: 10000, monthly: 0, dist: 't5' as McInput['dist'], seed: 42 });
  const v = { ...base, ...own, ...f };
  const key = JSON.stringify({ ...v, mu: v.mu / 100, vol: v.vol / 100 } satisfies McInput);
  const input = useMemo(() => JSON.parse(key) as McInput, [key]);
  const problem = validateMc(input);
  const { busy, result: r, error, run } = useTask<McResult>();
  const fresh = r && JSON.stringify(r.input) === key;
  useEffect(() => {
    if (problem || fresh) return;
    const t = setTimeout(() => run({ kind: 'mc', input }), 180);
    return () => clearTimeout(t);
  }, [input, problem, fresh, run]);
  const set = <K extends keyof typeof f>(k: K) => (x: (typeof f)[K]) => setF((s) => ({ ...s, [k]: x }));
  const mine = <K extends keyof typeof base>(k: K) => (x: number) => setOwn((s) => ({ ...s, [k]: x }));
  const pc = (x: number) => frac((x - r!.invested) / r!.paidIn, 1, true);
  const usual = r && fresh && f.years === 3 && v.mu === 8.3 && v.vol === 15 && f.dist === 't5' && f.monthly === 0;
  const exportCsv = () => r && download(`unica-monte-carlo-${stamp()}.csv`, csv([['anni', ...PCTS.map((q) => `p${q}`)], ...r.bands.map((b) => [+b.t.toFixed(3), ...b.q.map((x) => Math.round(x))])]), 'text/csv');

  return (
    <div className="cols side">
      <Card title="Controlli" kind="assumed" note="Ogni settimana: μ ÷ 52 + σ ÷ √52 × estrazione casuale. Settimane indipendenti, costi e imposte esclusi. Stesso seme, stesso risultato." right={<button type="button" className="btn" disabled={!Object.keys(own).length} onClick={() => setOwn({})}>Segui il portafoglio</button>}>
        <Slide label="Orizzonte" unit="(anni)" value={f.years} min={1} max={20} lo={0.25} onChange={set('years')} />
        <Slide label="Rendimento annuo" unit="(%)" value={v.mu} min={-10} max={25} lo={-100} hi={100} step={0.1} onChange={mine('mu')} />
        <Slide label="Volatilità" unit="(%)" value={v.vol} min={0} max={50} hi={200} step={0.1} onChange={mine('vol')} />
        <Slide label="Versamento mensile" unit="(€, negativo per prelevare)" value={f.monthly} min={-100000} max={100000} lo={-1e9} hi={1e9} step={1000} onChange={set('monthly')} />
        <Slide label="Simulazioni" value={f.sims} min={1000} max={50000} lo={100} step={1000} integer onChange={set('sims')} />
        <div className="mt-2 grid grid-cols-2 gap-2"><NumField label="Capitale iniziale (€)" value={v.capital} min={1} max={1e12} step={100000} onChange={mine('capital')} /><NumField label="Seme casuale" value={f.seed} min={0} max={4294967295} step={1} integer onChange={set('seed')} /></div>
        <div className="mt-2 flex flex-wrap items-center gap-2"><Seg label="Distribuzione" value={f.dist} onChange={set('dist')} options={[{ id: 't5', label: 'Student-t, 5 gdl' }, { id: 'normal', label: 'Normale' }]} /><button type="button" className="btn" onClick={() => set('seed')(Math.floor(Math.random() * 1e6))}>Nuovo seme</button></div>
        <p role="status" className="mt-2 min-h-5 text-muted">{problem ? <span className="text-loss">{problem}</span> : error ? <span className="text-loss">{error}</span> : busy || !fresh ? 'Calcolo in corso…' : `${it(r.input.sims)} percorsi calcolati.`}</p>
      </Card>
      {r ? <div className={`cols ${fresh ? '' : 'opacity-70'}`}>
        <Kpis>
          <Kpi label="Mediana finale" value={eurM(r.finals[3])} sub={<span className="text-muted">{pc(r.finals[3])}</span>} hint={`Intervallo al 95%: da ${eurM(r.medianCI[0])} a ${eurM(r.medianCI[1])}`} />
          <Kpi label="Caso negativo, P5" value={eurM(r.finals[0])} sub={<span className="text-muted">{pc(r.finals[0])}</span>} />
          <Kpi label="Caso positivo, P95" value={eurM(r.finals[6])} sub={<span className="text-muted">{pc(r.finals[6])}</span>} />
          <Kpi label="Rischio di perdita" value={frac(r.probLoss)} sub={<span className="text-muted">da {frac(r.probLossCI[0])} a {frac(r.probLossCI[1])}</span>} hint="Percorsi che finiscono sotto il capitale versato" />
          <Kpi label="VaR 95%" value={frac(r.var95, 1, true)} sub={<span className="text-muted">CVaR {frac(r.cvar95, 1, true)}</span>} hint="Sull’intero orizzonte" />
          <Kpi label="Drawdown >20%" value={frac(r.probDD20)} sub={<span className="text-muted">probabilità</span>} />
          {r.input.monthly < 0 ? <Kpi label="Capitale esaurito" value={frac(r.probRuin)} sub={<span className="text-muted">probabilità</span>} /> : <Kpi label="Media finale" value={eurM(r.mean)} sub={<span className="text-muted">{pc(r.mean)}</span>} />}
        </Kpis>
        <div className="cols mc">
          <Card title={`Valore in ${num(r.input.years, r.input.years % 1 ? 2 : 0)} ${r.input.years === 1 ? 'anno' : 'anni'}`} kind="simulated" right={<button type="button" className="btn" onClick={exportCsv}>Percentili in CSV</button>}><Fan r={r} height={300} /></Card>
          <Card title="Valore finale" kind="simulated" note={`Rendimenti misurati su ${eur(r.paidIn)} versati. L’1% dei risultati più alti non è disegnato.`}><Histogram r={r} height={300} /></Card>
        </div>
        <Card title="Percentili e simulazioni pubblicate" kind="simulated" note="Il bootstrap rimescola il 2020–2026 in blocchi di otto settimane. Usa rendimenti settimanali non pubblicati: qui non si può ripetere.">
          <Scroll><table className="tbl"><thead><tr><th>Percentile</th>{PCTS.map((q) => <th key={q} className="num">P{q}</th>)}</tr></thead><tbody><tr><td>Valore</td>{r.finals.map((x, i) => <td key={i} className="num font-medium">{eurM(x)}</td>)}</tr><tr><td>Rendimento totale</td>{r.finals.map((x, i) => <td key={i} className="num">{pc(x)}</td>)}</tr></tbody></table></Scroll>
          <Scroll className="mt-3"><table className="tbl"><thead><tr><th>Modello del team</th><th className="num">Anni</th><th className="num">P5</th><th className="num">Mediana</th><th className="num">P95</th><th className="num">Perdita</th><th className="num">CVaR 95%</th><th className="num">Drawdown &gt;20%</th></tr></thead><tbody>
            {PUBLISHED_MC.map((m) => <tr key={m.model + m.years}><td>{m.model}</td><td className="num">{m.years}</td><td className="num">{pct(m.p5, 1, true)}</td><td className="num">{pct(m.median, 1, true)}</td><td className="num">{pct(m.p95, 1, true)}</td><td className="num">{m.loss}%</td><td className="num">{pct(m.cvar, 1, true)}</td><td className="num">{m.dd20}%</td></tr>)}
            {usual && <tr className="bg-ivory"><td className="font-medium">Questa simulazione</td><td className="num">3</td><td className="num">{pc(r.finals[0])}</td><td className="num">{pc(r.finals[3])}</td><td className="num">{pc(r.finals[6])}</td><td className="num">{frac(r.probLoss, 0)}</td><td className="num">{frac(r.cvar95, 1, true)}</td><td className="num">{frac(r.probDD20, 0)}</td></tr>}
          </tbody></table></Scroll>
        </Card>
      </div> : <Notice>{error ?? 'Calcolo in corso…'}</Notice>}
    </div>
  );
}
