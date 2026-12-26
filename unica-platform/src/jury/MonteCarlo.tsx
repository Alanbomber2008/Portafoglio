import { useEffect, useMemo } from 'react';
import { Fan, Histogram, INK } from '../charts/charts';
import { Notice, NumField, Scroll, Seg } from '../components/ui';
import { PUBLISHED_MC } from '../data/portfolio';
import { predictiveCov, PUBLISHED_VIEWS } from '../engine/bl';
import { dot, matVec } from '../engine/linalg';
import { longPanel, shape } from '../engine/market';
import { outcome } from '../engine/year';
import { PCTS } from '../simulations/montecarlo';
import { reaching, samplingError, validateMv, type McMethod, type MvInput, type MvResult } from '../simulations/multivariate';
import { both, csv, download, eur, eurM, frac, it, num, pct, stamp, the } from '../utils/format';
import { setState, usePortfolio, type Portfolio } from '../utils/store';
import { inBackground, useTask } from '../utils/useTask';
import { Facts, Frame, Keep, Money, Named, Slide, Table, usePresenting, Working, type Panel } from './kit';
import { alerts, mcInput, origin, source, useControl, withCovid } from './shared';

export const METHODS: { id: McMethod; label: string; /** What it means, for those who do not know the name. */ plain: string }[] = [{ id: 't', label: 'Student-t', plain: 'Code grasse' }, { id: 'normal', label: 'Normale', plain: 'Curva a campana' }, { id: 'bootstrap', label: 'Bootstrap', plain: 'Settimane reali' }];
/** The money a goal amounts to: growth on what is paid in, plus or minus the flows. */
export const goal = (r: { invested: number; paidIn: number }, percent: number) => r.invested + (r.paidIn * percent) / 100;
/** What the weeks on file say of the degrees of freedom. An estimate from the kurtosis can never go below four. */
export function suggested(p: Portfolio, df: number, long: number) {
  const P = p.current && p.panel, near = P ? shape(P.rets[0].map((_, k) => p.current!.w.reduce((s, x, i) => s + x * P.rets[i][k], 0))).nu : long, all = withCovid(p) ? `circa ${long} con il COVID e circa ${near} senza` : `circa ${long}`;
  return `le settimane osservate ne suggeriscono ${all}${df <= Math.min(long, near) ? `: ${df} è la scelta prudente` : ''}`;
}
export const years = (y: number) => `${num(y, y % 1 ? 2 : 0)} ${y === 1 ? 'anno' : 'anni'}`;
/** The figures shown side by side for each model. */
export const MODEL_ROWS: { label: string; of: (r: MvResult, target: number) => string }[] = [
  { label: 'Mediana', of: (r) => eurM(r.finals[3]) }, { label: 'Valore atteso (media)', of: (r) => eurM(r.mean) }, { label: 'Nove percorsi su dieci', of: (r) => both(eurM(r.finals[0], 1), eurM(r.finals[6], 1), ' – ') },
  { label: 'Probabilità di perdita', of: (r) => frac(r.probLoss) }, { label: 'Obiettivo raggiunto', of: (r, t) => frac(reaching(r, goal(r, t))) }, { label: 'CVaR 95%', of: (r) => frac(r.cvar95, 1, true) }, { label: 'Caduta massima mediana', of: (r) => frac(-r.ddMedian) },
];

/** The rows keep their place while the first simulation runs, so that nothing jumps when it ends. */
const WAITING: Panel[] = [['finale', 'Valore finale'], ['modelli', 'Confronto tra modelli'], ['report', 'Confronto con il report']].map(([id, title]) => ({ id, title, quiet: id === 'report', answer: 'Calcolo in corso…', body: () => null }));

/** What an error in the expected return would do: one standard error lower, as Black-Litterman itself measures it. */
export function lowerReturn(p: Portfolio, over: number) {
  const a = p.current, m = p.model;
  if (!a || !m) return null;
  const off = Math.sqrt(Math.max(0, dot(a.w, matVec(predictiveCov(m.cov, PUBLISHED_VIEWS), a.w)) - a.risk.vol ** 2)), ret = a.ret - off;
  return { ret, loss: outcome(ret, a.risk.vol, 't5', over).below(0) };
}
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
  const others = useMemo(() => METHODS.filter((x) => x.id !== method && (x.id !== 'bootstrap' || p.panel)).map((x) => ({ id: x.id, input: mcInput(p, { mc: f, mcMethod: method, recentre, mcReb: reb }, { method: x.id })! })), [...parts, method]);
  const side = useTask<MvResult[]>(), inputs = useMemo(() => others.map((x) => x.input), [others]), sideFresh = side.done?.kind === 'mvs' && side.done.inputs === inputs;
  const compare = () => side.run({ kind: 'mvs', inputs: inputs as MvInput[] });
  // Long runs, and browsers that would freeze meanwhile, wait for a click.
  useEffect(() => { if (fresh && !sideFresh && !problem && inBackground() && f.sims * f.years <= 60000) compare(); }, [fresh, sideFresh, problem, inputs]);
  const r = result, want = r ? goal(r, target) : 0, hit = r ? reaching(r, want) : 0;
  const observed = useMemo(() => { const P = a && longPanel(p.market, a.w); return P && a ? shape(P.rets[0].map((_, k) => a.w.reduce((s, x, i) => s + x * P.rets[i][k], 0))) : null; }, [p.panel, a]);
  const rel = (x: number) => frac((x - r!.invested) / r!.paidIn, 1, true), give = (x: number) => `± ${num(samplingError(x, r!.input.sims) * 100, 1)}`, span = `dopo ${years(r ? r.input.years : f.years)}`;
  /** Withdrawals count as money had: the threshold goes down with them. */
  const under = (r ? r.input.monthly : f.monthly) < 0 ? 'sotto il versato, contando i prelievi' : 'sotto il capitale versato';
  const lower = useMemo(() => (f.monthly ? null : lowerReturn(p, f.years)), [p.current, p.model, f.years, f.monthly]);
  const model = (id: McMethod) => (id === method ? r : sideFresh ? side.result?.[others.findIndex((x) => x.id === id)] ?? null : null);
  // Everything needed to run it again, taken from the result and not from the sliders.
  const save = () => {
    if (!r) return;
    const i = r.input, only = i.method === 't' ? [['gradi di libertà', i.df]] : i.method === 'bootstrap' ? [['blocco, settimane', i.block], ['rendimenti medi', i.recentre ? 'attesi' : 'passati']] : [];
    download(`unica-monte-carlo-${stamp()}.csv`, csv([
      ['modello', METHODS.find((x) => x.id === i.method)!.label], ...only, ['percorsi', i.sims], ['seme', i.seed], ['anni', i.years], ['capitale iniziale', i.capital], ['versamento mensile', i.monthly], ['ribilanciamento', i.rebalance === 'quarterly' ? 'trimestrale' : 'mai'],
      ['base', (i.method === 'bootstrap' ? source.weeks(p) : source.risk(p))[1]], ['valore atteso', Math.round(r.mean)], ['probabilità di perdita', +r.probLoss.toFixed(4)], ['VaR 95%', +r.var95.toFixed(4)], ['CVaR 95%', +r.cvar95.toFixed(4)],
      [], ['anno', ...PCTS.map((q) => `p${q}`)], ...r.bands.map((b) => [+b.t.toFixed(3), ...b.q.map((x) => Math.round(x))]),
    ]), 'text/csv');
  };
  /** The simulation published for the same model and horizon, if there is one. */
  const twin = r && PUBLISHED_MC.find((x) => x.years === r.input.years && (r.input.method === 't' ? x.model.startsWith('Student') : r.input.method === 'bootstrap' && !r.input.recentre && x.model.startsWith('Bootstrap')));
  const all = METHODS.map((x) => model(x.id)).filter((x) => !!x), range = (of: (x: MvResult) => number, fmt: (n: number) => string) => { const v = all.map(of), lo = fmt(Math.min(...v)), hi = fmt(Math.max(...v)); return lo === hi ? lo : `tra ${both(lo, hi, ' e ')}`; };
  const waiting = side.busy ? <Working progress={side.progress} /> : <button type="button" className="btn" disabled={!fresh} onClick={(e) => { e.stopPropagation(); compare(); }}>Calcola gli altri modelli</button>;
  return (
    <Frame id="mc" stale={!fresh}
      figures={r ? [
        { label: `Mediana ${span}`, value: eurM(r.finals[3]), sub: `media ${eurM(r.mean)}`, hint: `Metà dei percorsi finisce sopra, metà sotto: ${rel(r.finals[3])} in ${years(r.input.years)}. La media è più alta perché pochi percorsi crescono molto` },
        { label: 'Probabilità di perdita', value: frac(r.probLoss), sub: r.probRuin ? `capitale esaurito ${frac(r.probRuin)}` : under, hint: `Finire ${under}. Errore campionario ${give(r.probLoss)}` },
        { label: `Probabilità di almeno ${pct(target, 0, true)}`, value: frac(hit), sub: `almeno ${eurM(want)}`, hint: `Finire ad almeno ${eur(want)}. Errore campionario ${give(hit)}` },
      ] : [{ label: `Mediana ${span}`, value: '–', sub: problem ? undefined : <Working progress={progress} /> }, { label: 'Probabilità di perdita', value: '–', sub: under }, { label: `Probabilità di almeno ${pct(target, 0, true)}`, value: '–', sub: `almeno ${eurM(want)}` }]}
      title="Valore nel tempo" kind="simulated" pick={<Seg label="Modello" value={method} onChange={setMethod} options={METHODS.map((x) => ({ id: x.id, label: x.plain }))} />}
      controls={<>
        <Money label="Capitale (€)" value={p.capital} min={1000} max={1e11} step={100000} onChange={(capital) => setState({ capital })} />
        <Slide label="Obiettivo" unit="(% sul versato)" value={target} min={0} max={100} lo={-90} hi={1000} step={5} onChange={setTarget} />
        <Slide label="Orizzonte" unit="(anni)" value={f.years} min={1} max={10} lo={0.25} step={1} onChange={set('years')} />
        <Slide label="Versamento mensile" unit="(€)" value={f.monthly} min={-100000} max={100000} lo={-1e8} hi={1e8} step={5000} onChange={set('monthly')} />
        <details><summary>Parametri della simulazione</summary><div className="controls-in">
          <Slide label="Percorsi" value={f.sims} min={1000} max={20000} lo={100} step={1000} integer onChange={set('sims')} />
          {method === 't' && <Slide label="Gradi di libertà" unit="(meno = code più grasse)" value={f.df} min={3} max={30} integer onChange={set('df')} />}
          {method === 'bootstrap' && <><Slide label="Blocco" unit="(settimane)" value={f.block} min={1} max={26} integer onChange={set('block')} /><label className="check"><input type="checkbox" checked={recentre} onChange={(e) => setRecentre(e.target.checked)} />Usa i rendimenti attesi, non quelli passati</label></>}
          <label className="check"><input type="checkbox" checked={reb === 'quarterly'} onChange={(e) => setReb(e.target.checked ? 'quarterly' : 'never')} />Ribilancia ogni trimestre</label>
          <div className="seed"><NumField label="Seme" value={f.seed} min={0} max={4294967295} step={1} integer onChange={set('seed')} /><button type="button" className="btn" onClick={() => set('seed')(Math.floor(Math.random() * 1e6))}>Nuovo seme</button></div>
        </div></details>
        <p role="status" className={problem || error ? 'text-loss' : fresh && r ? 'opacity-0' : 'text-muted'}>{problem ?? error ?? (fresh && r ? 'Risultato aggiornato.' : <Working progress={progress} />)}</p>
      </>}
      panels={r ? [
        { id: 'finale', title: 'Valore finale', kind: 'simulated', answer: `Un percorso su venti ${r.var95 < 0 ? `perde ${the('il', frac(-r.var95))} o più; in quei casi, in media ${the('il', frac(-r.cvar95))}` : `rende ${the('il', frac(r.var95))} o meno`}.`,
          body: () => <div className={`view ${fresh ? '' : 'stale'}`}><Keep on={[r, target, show]}><Named y="Quota dei percorsi" x="Valore finale"><Histogram r={r} height={270} marks={[{ at: r.finals[3], name: 'Mediana', color: '#10243a' }, { at: want, name: 'Obiettivo', color: INK.gold }]} /></Named></Keep>
            {!show && <><Facts items={[['Caduta massima mediana', frac(-r.ddMedian)], ['Una caduta su venti oltre', frac(-r.dd95, 0)], ['Percorso peggiore', eurM(r.worst)]]} />
              <Scroll><table className="tbl"><thead><tr><th>Percentile</th>{PCTS.map((q) => <th key={q} className="num">P{q}</th>)}</tr></thead><tbody><tr><td>Valore</td>{r.finals.map((x, i) => <td key={i} className="num">{eurM(x)}</td>)}</tr><tr><td>Rendimento</td>{r.gains.map((x, i) => <td key={i} className="num">{frac(x, 1, true)}</td>)}</tr></tbody></table></Scroll>
              <p className="hint">VaR 95%: {frac(r.var95, 1, true)}, la soglia superata da un percorso su venti; CVaR 95%: {frac(r.cvar95, 1, true)}, la media di quei casi. Sono sull’intero orizzonte e sul capitale versato. La prima e l’ultima barra raccolgono anche i percorsi più estremi. <button type="button" className="link" disabled={!fresh} onClick={save}>Percentili in CSV</button></p></>}</div> },
        { id: 'modelli', title: 'Confronto tra modelli', kind: 'simulated', answer: sideFresh ? `Secondo il modello, la probabilità di perdita è ${range((x) => x.probLoss, (n) => frac(n))}.` : waiting,
          body: () => <><Scroll><Table caption="Confronto dei modelli a parità di orizzonte, percorsi e seme" head={['', ...METHODS.map((x) => x.plain)]} rows={MODEL_ROWS.map((row) => ({ key: row.label, cells: [row.label, ...METHODS.map((x) => { const q = model(x.id); return q ? row.of(q, target) : x.id === 'bootstrap' && !p.panel ? 'servono i prezzi' : '…'; })] }))} /></Scroll>
            {side.error && <p className="hint text-loss">{side.error}</p>}{show && !sideFresh && <p>{waiting}</p>}<p className="hint">Differenze di circa un punto sul CVaR sono rumore. Le settimane reali comprendono il crollo COVID.{lower && <> Più del modello conta il rendimento atteso: se fosse {frac(lower.ret)} invece di {frac(a!.ret)}, si perderebbe {the('nel', frac(lower.loss, 0))} dei casi.</>}</p></> },
        { id: 'report', title: 'Confronto con il report', kind: 'simulated', quiet: true, answer: twin ? `Nel report mediana ${pct(twin.median, 1, true)} e perdita ${the('nel', pct(twin.loss, 0))} dei casi; qui la mediana è ${rel(r.finals[3])}.` : 'Il report pubblica Student-t e bootstrap storico a 1 e 3 anni.',
          body: () => <Scroll><table className="tbl"><thead><tr><th>Pubblicato nel report</th><th className="num">Anni</th><th className="num">P5</th><th className="num">Mediana</th><th className="num">P95</th><th className="num">Prob. perdita</th><th className="num">CVaR 95%</th></tr></thead><tbody>{PUBLISHED_MC.map((x) => <tr key={x.model + x.years} className={x === twin ? 'is-now' : ''}><td>{x.model}</td><td className="num">{x.years}</td><td className="num">{pct(x.p5, 1, true)}</td><td className="num">{pct(x.median, 1, true)}</td><td className="num">{pct(x.p95, 1, true)}</td><td className="num">{pct(x.loss, 0)}</td><td className="num">{pct(x.cvar, 1, true)}</td></tr>)}
            {twin && <tr className="is-total"><td>Questa simulazione</td><td className="num">{num(r.input.years, 0)}</td><td className="num">{rel(r.finals[0])}</td><td className="num">{rel(r.finals[3])}</td><td className="num">{rel(r.finals[6])}</td><td className="num">{frac(r.probLoss, 0)}</td><td className="num">{frac(r.cvar95, 1, true)}</td></tr>}</tbody></table></Scroll> },
      ] : problem ? [] : WAITING}
      alerts={alerts(p)}
      source={`${it(f.sims)} percorsi, seme ${f.seed}. ${method === 'bootstrap' ? origin.prices(p) : origin.model(p)}`}
      basis={[['simulated', 'A parità di dati e seme il risultato è identico.'], method === 'bootstrap' ? source.weeks(p) : source.risk(p), recentre || method !== 'bootstrap' ? source.expected(p) : ['historical', 'Rendimenti medi presi dal passato, che gode del senno di poi.'], ...(method === 't' ? [['assumed', `Code grasse con ${f.df} gradi di libertà${observed ? `; ${suggested(p, f.df, observed.nu)}` : ''}.`] as ['assumed', string]] : [])]}
      notes={[`L’errore campionario${r ? ` (${give(r.probLoss)} punti sulla perdita, ${give(hit)} sull’obiettivo)` : ''} misura solo il numero di percorsi, non l’errore del modello.`]}
      method={<>
        <p className="formula">rₜ = m + L z √((ν − 2) ÷ χ²ᵥ), LLᵀ = Σ ÷ 52, m = (1 + μ)^(1/52) − 1</p>
        <p>I 24 strumenti sono estratti insieme. Un solo χ² per settimana: condividono le settimane cattive. Il rendimento annuo diventa settimanale componendo, non dividendo per 52. Il bootstrap ripesca blocchi di settimane vere e non presume alcuna distribuzione. Costi: {num(p.slippage, 0)} punti base per scambio, {pct(p.fee, 2)} l’anno. <b>Errore campionario</b>: metà intervallo di Wilson al 95%.</p>
      </>}>
      {problem && r && <Notice tone="warn">{show && `${problem} `}Cifre e grafico sono dell’ultimo calcolo riuscito.</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {r ? <div className={`view ${fresh ? '' : 'stale'}`}><Keep on={[r, target, show]}><Fan r={r} height={400} bandsOnly ends target={want} /></Keep></div> : <div className="empty">{problem}</div>}
    </Frame>
  );
}
