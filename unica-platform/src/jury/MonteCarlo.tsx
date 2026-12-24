import { useEffect, useMemo } from 'react';
import { Fan, Histogram, INK } from '../charts/charts';
import { Notice, NumField, Scroll, Seg } from '../components/ui';
import { PUBLISHED_MC } from '../data/portfolio';
import { shape } from '../engine/market';
import { PCTS } from '../simulations/montecarlo';
import { reaching, samplingError, validateMv, type McMethod, type MvInput, type MvResult } from '../simulations/multivariate';
import { csv, download, eur, eurM, frac, it, num, pct, stamp } from '../utils/format';
import { setState, usePortfolio } from '../utils/store';
import { inBackground, useTask } from '../utils/useTask';
import { Card, Keep, Frame, Kpi, Kpis, Slide, Table, usePresenting, Working } from './kit';
import { cautions, mcInput, source, useControl } from './shared';

export const METHODS: { id: McMethod; label: string }[] = [{ id: 't', label: 'Student-t' }, { id: 'normal', label: 'Normale' }, { id: 'bootstrap', label: 'Bootstrap' }];
/** The money a goal amounts to: growth on what is paid in, plus or minus the flows. */
export const goal = (r: { invested: number; paidIn: number }, percent: number) => r.invested + (r.paidIn * percent) / 100;
export const years = (y: number) => `${num(y, y % 1 ? 2 : 0)} ${y === 1 ? 'anno' : 'anni'}`;
/** The figures shown side by side for each model. */
export const MODEL_ROWS: { label: string; of: (r: MvResult, target: number) => string }[] = [
  { label: 'Mediana', of: (r) => eurM(r.finals[3]) }, { label: 'Valore atteso (media)', of: (r) => eurM(r.mean) }, { label: 'P5 – P95', of: (r) => `${eurM(r.finals[0], 1).replace(/\s.*/, '')} – ${eurM(r.finals[6], 1)}` },
  { label: 'Probabilità di perdita', of: (r) => frac(r.probLoss) }, { label: 'Obiettivo raggiunto', of: (r, t) => frac(reaching(r, goal(r, t))) }, { label: 'CVaR 95%', of: (r) => frac(r.cvar95, 1, true) }, { label: 'Drawdown mediano', of: (r) => frac(-r.ddMedian) },
];

export function MonteCarlo() {
  const p = usePortfolio(), show = usePresenting(), a = p.current, m = p.model;
  const [method, setMethod] = useControl('mcMethod');
  const [f, setF] = useControl('mc');
  const [recentre, setRecentre] = useControl('recentre');
  const [reb, setReb] = useControl('mcReb');
  const [target, setTarget] = useControl('target');
  const set = (k: keyof typeof f) => (x: number) => setF((s) => ({ ...s, [k]: x }));
  const parts = [a, m, p.panel, p.capital, p.slippage, p.fee, f, recentre, reb];
  const input = useMemo(() => mcInput(p, { mc: f, mcMethod: method, recentre, mcReb: reb }), [...parts, method]);
  const problem = input ? validateMv(input) : 'I pesi devono sommare a 100%.';
  const { result, error, done, progress, run } = useTask<MvResult>();
  // Compared by reference: any change makes a new input.
  const fresh = done?.kind === 'mv' && done.input === input;
  useEffect(() => {
    if (!input || problem || fresh) return;
    const t = setTimeout(() => run({ kind: 'mv', input }), 180);
    return () => clearTimeout(t);
  }, [input, problem, fresh, run]);
  // The other models start once this one is ready, with the same paths, horizon and seed.
  const others = useMemo(() => METHODS.filter((x) => x.id !== method && (x.id !== 'bootstrap' || p.panel)).map((x) => ({ id: x.id, input: mcInput(p, { mc: f, mcMethod: method, recentre, mcReb: reb }, { method: x.id, rets: x.id === 'bootstrap' ? p.panel!.rets : null })! })), [...parts, method]);
  const side = useTask<MvResult[]>(), inputs = useMemo(() => others.map((x) => x.input), [others]), sideFresh = side.done?.kind === 'mvs' && side.done.inputs === inputs;
  const compare = () => side.run({ kind: 'mvs', inputs: inputs as MvInput[] });
  // Long runs, and browsers that would freeze meanwhile, wait for a click.
  useEffect(() => { if (fresh && !show && !sideFresh && !problem && inBackground() && f.sims * f.years <= 60000) compare(); }, [fresh, show, sideFresh, problem, inputs]);
  const r = result, want = r ? goal(r, target) : 0, hit = r ? reaching(r, want) : 0;
  const observed = useMemo(() => { const P = p.panel; return P && a ? shape(P.rets[0].map((_, k) => a.w.reduce((s, x, i) => s + x * P.rets[i][k], 0))) : null; }, [p.panel, a]);
  const rel = (x: number) => frac((x - r!.invested) / r!.paidIn, 1, true), give = (x: number) => `± ${num(samplingError(x, r!.input.sims) * 100, 1)} di errore campionario`;
  const model = (id: McMethod) => (id === method ? r : sideFresh ? side.result?.[others.findIndex((x) => x.id === id)] ?? null : null);
  // Everything needed to run it again, taken from the result and not from the sliders.
  const save = () => {
    if (!r) return;
    const i = r.input, only = i.method === 't' ? [['gradi di libertà', i.df]] : i.method === 'bootstrap' ? [['blocco, settimane', i.block], ['rendimenti medi', i.recentre ? 'attesi' : 'passati']] : [];
    download(`unica-monte-carlo-${stamp()}.csv`, csv([
      ['modello', METHODS.find((x) => x.id === i.method)!.label], ...only, ['percorsi', i.sims], ['seme', i.seed], ['anni', i.years], ['capitale iniziale', i.capital], ['versamento mensile', i.monthly], ['ribilanciamento', i.rebalance === 'quarterly' ? 'trimestrale' : 'mai'],
      ['base', (i.method === 'bootstrap' ? source.prices(p) : source.risk(p))[1]], ['valore atteso', Math.round(r.mean)], ['probabilità di perdita', +r.probLoss.toFixed(4)], ['VaR 95%', +r.var95.toFixed(4)], ['CVaR 95%', +r.cvar95.toFixed(4)],
      [], ['anno', ...PCTS.map((q) => `p${q}`)], ...r.bands.map((b) => [+b.t.toFixed(3), ...b.q.map((x) => Math.round(x))]),
    ]), 'text/csv');
  };
  return (
    <Frame id="mc" pick={<Seg label="Modello" value={method} onChange={setMethod} options={METHODS} />}
      basis={[['simulated', `${it(f.sims)} percorsi settimanali, seme ${f.seed}: a parità di dati e seme il risultato è identico.`], method === 'bootstrap' ? source.prices(p) : source.risk(p), recentre || method !== 'bootstrap' ? source.expected(p) : ['historical', 'Rendimenti medi presi dal passato, che gode del senno di poi.'], ...(method === 't' ? [['assumed', `Code grasse con ${f.df} gradi di libertà${observed ? `; le settimane osservate ne suggeriscono circa ${observed.nu}` : ''}.`] as ['assumed', string]] : [])]}
      cautions={[...cautions(p), 'Sono stime condizionate alle ipotesi, non previsioni: l’errore campionario misura solo il numero di percorsi, non l’errore del modello.']}
      kpis={r ? <Kpis stale={!fresh}>
        <Kpi label="Valore mediano" value={eurM(r.finals[3])} sub={`${rel(r.finals[3])} in ${years(r.input.years)}`} hint="Metà dei percorsi finisce sopra, metà sotto" />
        <Kpi label="Valore atteso" value={eurM(r.mean)} sub={`${rel(r.mean)}, la media dei percorsi`} hint="Supera la mediana perché pochi percorsi crescono molto" />
        <Kpi label="Da P5 a P95" value={`${eurM(r.finals[0], 1).replace(/\s.*/, '')} – ${eurM(r.finals[6], 1)}`} sub="nove percorsi su dieci" />
        <Kpi label="Probabilità di perdita" value={frac(r.probLoss)} sub={r.probRuin ? `capitale esaurito ${frac(r.probRuin)}` : give(r.probLoss)} hint="Finire sotto il capitale versato" />
        <Kpi label={`Obiettivo ${pct(target, 0, true)}`} value={frac(hit)} sub={give(hit)} hint={`Finire ad almeno ${eur(want)}`} />
        <Kpi label="VaR 95%" value={frac(r.var95, 1, true)} sub={`CVaR ${frac(r.cvar95, 1, true)}`} hint="Sull’intero orizzonte, sul capitale versato" />
      </Kpis> : <Kpis><Kpi label="Simulazione" value={problem ? '–' : pct(progress, 0)} sub={problem ?? 'in corso'} /></Kpis>}
      controls={<>
        <h2>Capitale e obiettivo</h2>
        <NumField label="Capitale iniziale (€)" value={p.capital} min={1000} max={1e11} step={100000} onChange={(capital) => setState({ capital })} />
        <Slide label="Obiettivo" unit={`(% sul versato${r ? `, ${eurM(want)}` : ''})`} value={target} min={0} max={100} lo={-90} hi={1000} step={5} onChange={setTarget} />
        <Slide label="Orizzonte" unit="(anni)" value={f.years} min={1} max={10} lo={0.25} step={1} onChange={set('years')} />
        <Slide label="Versamento mensile" unit="(€)" value={f.monthly} min={-100000} max={100000} lo={-1e8} hi={1e8} step={5000} onChange={set('monthly')} />
        <h2>Simulazione</h2>
        <Slide label="Percorsi" value={f.sims} min={1000} max={20000} lo={100} step={1000} integer onChange={set('sims')} />
        {method === 't' && <Slide label="Gradi di libertà" unit="(meno = code più grasse)" value={f.df} min={3} max={30} integer onChange={set('df')} />}
        {method === 'bootstrap' && <><Slide label="Blocco" unit="(settimane)" value={f.block} min={1} max={26} integer onChange={set('block')} /><label className="check"><input type="checkbox" checked={recentre} onChange={(e) => setRecentre(e.target.checked)} />Usa i rendimenti attesi, non quelli passati</label></>}
        <label className="check"><input type="checkbox" checked={reb === 'quarterly'} onChange={(e) => setReb(e.target.checked ? 'quarterly' : 'never')} />Ribilancia ogni trimestre</label>
        <div className="seed"><NumField label="Seme" value={f.seed} min={0} max={4294967295} step={1} integer onChange={set('seed')} /><button type="button" className="btn" onClick={() => set('seed')(Math.floor(Math.random() * 1e6))}>Nuovo seme</button></div>
        <p role="status" className={problem || error ? 'text-loss' : 'text-muted'}>{problem ?? error ?? (fresh && r ? 'Risultato aggiornato.' : <Working progress={progress} />)}</p>
      </>}
      details={<>
        <p className="formula">rₜ = m + L z √((ν − 2) ÷ χ²ᵥ), LLᵀ = Σ ÷ 52, m = (1 + μ)^(1/52) − 1</p>
        <p>I 24 strumenti sono estratti insieme. Un solo χ² per settimana: condividono le settimane cattive. Il rendimento annuo diventa settimanale componendo, non dividendo per 52. Il bootstrap ripesca blocchi di settimane vere e non presume alcuna distribuzione. Costi: {num(p.slippage, 0)} punti base per scambio, {pct(p.fee, 2)} l’anno. <b>Errore campionario</b>: metà intervallo di Wilson al 95%.</p>
        {r && <Scroll><table className="tbl"><thead><tr><th>Percentile</th>{PCTS.map((q) => <th key={q} className="num">P{q}</th>)}</tr></thead><tbody><tr><td>Valore</td>{r.finals.map((x, i) => <td key={i} className="num">{eurM(x)}</td>)}</tr><tr><td>Rendimento</td>{r.finals.map((x, i) => <td key={i} className="num">{rel(x)}</td>)}</tr></tbody></table></Scroll>}
        <Scroll><table className="tbl"><thead><tr><th>Pubblicato nel report</th><th className="num">Anni</th><th className="num">P5</th><th className="num">Mediana</th><th className="num">P95</th><th className="num">CVaR 95%</th></tr></thead><tbody>{PUBLISHED_MC.map((x) => <tr key={x.model + x.years}><td>{x.model}</td><td className="num">{x.years}</td><td className="num">{pct(x.p5, 1, true)}</td><td className="num">{pct(x.median, 1, true)}</td><td className="num">{pct(x.p95, 1, true)}</td><td className="num">{pct(x.cvar, 1, true)}</td></tr>)}</tbody></table></Scroll>
        <button type="button" className="btn" disabled={!fresh} onClick={save}>Percentili in CSV</button>
      </>}>
      {problem && <Notice tone="warn">{problem}{r && ' Le cifre qui sotto sono dell’ultimo calcolo riuscito.'}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {r && <div className={`view ${fresh ? '' : 'stale'}`}>
        <Keep on={[r, target, show]}><div className="split wide">
          <Card title="Valore nel tempo" kind="simulated"><Fan r={r} height={410} bandsOnly target={want} /></Card>
          <Card title="Valore finale" kind="simulated"><Histogram r={r} height={330} marks={[{ at: r.finals[3], name: 'Mediana', color: '#10243a' }, { at: want, name: 'Obiettivo', color: INK.gold }]} />{!show && <p className="hint">Fuori dal grafico lo 0,2% peggiore e l’1% migliore. Percorso peggiore: {eurM(r.worst)}. Drawdown mediano lungo il percorso: {frac(-r.ddMedian)}; uno su venti oltre {frac(-r.dd95, 0)}.</p>}</Card>
        </div></Keep>
        {!show && <Card title="Lo stesso portafoglio con tre modelli" kind="simulated" right={!sideFresh && (side.busy ? <span className="text-muted"><Working progress={side.progress} /></span> : <button type="button" className="btn" disabled={!fresh} onClick={compare}>Calcola gli altri modelli</button>)}>
          <Scroll><Table caption="Confronto dei tre modelli a parità di orizzonte, percorsi e seme" head={['', ...METHODS.map((x) => x.label)]} rows={MODEL_ROWS.map((row) => ({ key: row.label, cells: [row.label, ...METHODS.map((x) => { const q = model(x.id); return q ? row.of(q, target) : x.id === 'bootstrap' && !p.panel ? 'servono i prezzi' : '…'; })] }))} /></Scroll>
          {side.error && <p className="hint text-loss">{side.error}</p>}
        </Card>}
      </div>}
    </Frame>
  );
}
