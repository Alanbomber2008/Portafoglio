import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Bars, INK, Lines } from '../charts/charts';
import { Notice, Scroll, Seg, Swatch } from '../components/ui';
import { HOLDINGS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED, VIEWS } from '../data/portfolio';
import { omega, PUBLISHED_VIEWS, VIEW_ROWS, type ViewSet } from '../engine/bl';
import { BL_DEFAULT, blProblem, blSetup, blStats, blUntouched, roundWeights, SWEEP, sweepProblems } from '../engine/blRun';
import { over } from '../engine/compare';
import { buildModel, IDS, ORIGINAL_VEC } from '../engine/model';
import { shortName } from '../engine/swan';
import type { Outcome } from '../optimization/optimizer';
import { eur, frac, num, pct, points } from '../utils/format';
import { setState, usePortfolio } from '../utils/store';
import { useTask } from '../utils/useTask';
import { Card, Keep, Frame, Kpi, signed, Slide, Table, usePresenting, Working } from './kit';
import { cautions, source, useControl } from './shared';

const HELD = VIEWS.filter((v) => v.id in VIEW_ROWS);
/** What a holding or a pillar returns: a pillar averages its members at their original weights. */
const inPillar = (id: string, x: number[]) => (HOLDINGS.reduce((s, h, i) => s + (h.pillar === id ? x[i] * h.weight : 0), 0) / PILLAR[id as keyof typeof PILLAR].weight) * 100;

export function BlackLitterman() {
  const p = usePortfolio(), show = usePresenting();
  const [views, setViews] = useControl('views');
  const [from, setFrom] = useControl('prior');
  const [tau, setTau] = useControl('tau');
  const [mandate, setMandate] = useControl('mandate');
  const [aversion, setAversion] = useControl('aversion');
  const [uncertain, setUncertain] = useControl('uncertain');
  const [by, setBy] = useState<'pillar' | 'holding'>('pillar');
  const [open, setOpen] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | 'all'>('all');
  const base = useMemo(() => buildModel({ volOverrides: {}, muOverrides: {}, imported: p.imported }).model, [p.imported]);
  const input = useMemo(() => ({ views, prior: from, tau, mandate, aversion, uncertain }), [views, from, tau, mandate, aversion, uncertain]);
  const untouched = blUntouched(input), late = useDeferredValue(input);
  const set0 = useMemo(() => base && blSetup(base, input), [base, input]);
  // The returns follow the slider at once; the weights need an optimisation, done in the background.
  const { result: solved, error, run, clear, done: solvedFor } = useTask<Outcome>();
  useEffect(() => {
    if (!base || !set0) return;
    if (untouched) { clear(); return; }
    const t = setTimeout(() => run({ kind: 'opt', problem: blProblem(set0.cov, set0.mu, mandate), objective: { type: 'riskAversion', value: set0.lambda }, points: 1 }), 60);
    return () => clearTimeout(t);
  }, [base, set0, mandate, untouched, run, clear]);
  // Eleven more optimisations, only once the main result has settled.
  const sweep = useTask<Outcome[]>(), asked = useMemo(() => base && { list: sweepProblems(base, input, moved), id: moved }, [base, input, moved]);
  useEffect(() => {
    if (!asked) return;
    const t = setTimeout(() => sweep.run({ kind: 'opts', list: asked.list }), 350);
    return () => clearTimeout(t);
  }, [asked, sweep.run]);
  const swept = sweep.done?.kind === 'opts' && sweep.done.list === asked?.list;
  const path = useMemo(() => (sweep.result ? SWEEP.flatMap((c, k) => { const o = sweep.result![k]; return o?.ok ? [{ x: c, ...Object.fromEntries(PILLARS.map((q) => [q.id, over(o.best.w, (h) => h.pillar === q.id) * 100])) }] : []; }) : null), [sweep.result]);

  const current = untouched || (solvedFor?.kind === 'opt' && solvedFor.problem.mu === set0?.mu && solvedFor.objective.type === 'riskAversion' && solvedFor.objective.value === set0?.lambda);
  if (!base || !set0) return <Notice tone="error">{p.modelError}</Notice>;

  const { prior, mu, lambda, cov } = set0;
  const weights = untouched ? { ...ORIGINAL_WEIGHTS } : solved?.ok ? roundWeights(solved.best.w) : null;
  const w = weights ? HOLDINGS.map((h) => weights[h.id] / 100) : ORIGINAL_VEC;
  const start = blStats(cov, prior, ORIGINAL_VEC), o = blStats(cov, mu, ORIGINAL_VEC), n = blStats(cov, mu, w);
  const on = HELD.filter((v) => views[v.id].on && views[v.id].confidence > 0), trust = on.length ? on.reduce((s, v) => s + views[v.id].confidence, 0) / on.length : 0, edited = HELD.filter((v) => JSON.stringify(views[v.id]) !== JSON.stringify(PUBLISHED_VIEWS[v.id])).length;
  const label = (h: (typeof HOLDINGS)[number]) => shortName(h.id);
  const rets = by === 'pillar' ? PILLARS.map((x) => ({ name: x.name, a: inPillar(x.id, prior), b: inPillar(x.id, mu) })) : HOLDINGS.map((h, i) => ({ name: label(h), a: prior[i] * 100, b: mu[i] * 100 }));
  const wts = by === 'pillar' ? PILLARS.map((x) => ({ name: x.name, a: x.weight, b: over(w, (h) => h.pillar === x.id) * 100 })) : HOLDINGS.map((h, i) => ({ name: label(h), a: h.weight, b: w[i] * 100 }));
  const set = (id: string, patch: Partial<ViewSet[string]>) => setViews((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  const reset = () => { setViews(PUBLISHED_VIEWS); setAversion(null); setMandate(true); setTau(PUBLISHED.tau); setFrom('report'); setUncertain(false); };
  const applied = !!weights && IDS.every((id, i) => Math.abs(p.weights[id] - weights[id]) < 1e-9 && Math.abs((p.muOverrides[id] ?? base.mu[i] * 100) - mu[i] * 100) < 1e-3);
  /** The three largest purchases or sales, in words. */
  const trades = (side: 1 | -1) => {
    const list = HOLDINGS.map((h, i) => ({ h, d: w[i] * 100 - h.weight })).filter((x) => x.d * side > 0.05).sort((x, y) => (y.d - x.d) * side).slice(0, 3);
    return list.length ? `${side > 0 ? 'Acquisti' : ' Vendite'} maggiori: ${list.map((x) => `${label(x.h)} ${signed(x.d, num(x.d, 1))}`).join(', ')} punti.` : '';
  };
  const point = (v: number) => pct(v, v % 1 ? 1 : 0), om = omega(base.cov, views), diff = (x: number, s: string) => (/[1-9]/.test(s) ? signed(x, s) : '–');
  const cost = n.traded * p.slippage / 1e4;

  return (
    <Frame id="bl" pick={<Seg label="Dettaglio" value={by} onChange={setBy} options={[{ id: 'pillar', label: 'Pilastri' }, { id: 'holding', label: 'Strumenti' }]} />}
      basis={[['actual', 'View e fiducie del report del team; τ = 0,05.'], ['estimated', from === 'report' ? 'Prior non pubblicato: ricostruito in modo che le view riportino all’8,3% e ai pesi originali. Per singolo strumento è indicativo.' : 'Prior di equilibrio, partendo da pesi uguali per i 24 strumenti.'], source.risk(p)]} cautions={[...cautions(p).filter((x) => !x.startsWith('Settimane')), 'Due view pubblicate (NVIDIA e titoli di Stato di tutte le scadenze) riguardano strumenti non posseduti: non possono agire.', ...(p.reweighted ? ['Il calcolo parte dal portafoglio originale, non dai pesi che hai modificato.'] : [])]}
      kpis={<ol className="chain" aria-label="Dal prior al portafoglio" aria-live="polite">{[
        <Kpi label="Prior" value={frac(start.ret)} sub={from === 'report' ? 'ricostruito dal report' : 'equilibrio equipesato'} hint="Rendimento atteso dei pesi originali prima delle view" />,
        <Kpi label="View" value={`${on.length} su ${HELD.length}`} sub={edited ? `${edited} ${edited === 1 ? 'modificata' : 'modificate'}` : 'quelle del report'} />,
        <Kpi label="Fiducia media" value={pct(trust, 0)} sub={`τ ${num(tau, tau < 0.01 ? 3 : 2)}`} hint="La fiducia di ogni view decide quanto il prior si sposta verso di essa" />,
        <Kpi label="Posterior" value={frac(o.ret)} sub={`${signed(o.ret - start.ret, points(o.ret - start.ret))} sul prior`} hint="Rendimento atteso dei pesi originali dopo le view" />,
        <Kpi label="Portafoglio ottimo" value={frac(n.ret)} sub={untouched ? 'coincide con l’originale' : `Sharpe ${num(n.sharpe)}, rotazione ${frac(n.traded / 2)}`} hint="Rendimento atteso dei nuovi pesi" />,
      ].map((x, i) => <li key={i}><dl>{x}</dl></li>)}</ol>}
      controls={<>
        <h2>View del team</h2>
        <div className="views">{HELD.map((v) => { const x = views[v.id], changed = JSON.stringify(x) !== JSON.stringify(PUBLISHED_VIEWS[v.id]), isOpen = open === v.id; return (
          <div key={v.id} className={isOpen ? 'is-open' : ''}>
            <div className="view-row"><input type="checkbox" aria-label={`Usa la view: ${v.label}`} checked={x.on} onChange={(e) => set(v.id, { on: e.target.checked })} /><button type="button" className="row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : v.id)}><span className={x.on ? '' : 'text-muted line-through'}>{v.label}</span><b className={changed ? 'text-navy' : ''}>{pct(x.q, x.q % 1 ? 1 : 0, true)}<small>{pct(x.confidence, 0)}</small></b></button></div>
            {isOpen && <div className="view-edit"><Slide label="Rendimento a 12 mesi" unit={v.relative ? '(% sulle azioni)' : '(%)'} value={x.q} min={-15} max={20} lo={-100} hi={100} step={0.5} disabled={!x.on} onChange={(q) => set(v.id, { q })} /><Slide label="Fiducia" unit="(%)" value={x.confidence} min={0} max={100} step={5} disabled={!x.on} onChange={(confidence) => set(v.id, { confidence })} />
              <p className="text-muted">Nel report {pct(v.q, 1, true)} con fiducia {pct(v.confidence, 0)}.</p></div>}
          </div>); })}</div>
        <details><summary>Parametri del modello</summary><div className="controls-in">
          <Slide label="τ" unit="incertezza del prior" value={tau} min={0.01} max={0.5} lo={0.001} hi={1} step={0.01} onChange={setTau} />
          <Slide label="δ" unit="avversione al rischio" value={+lambda.toFixed(2)} min={1} max={10} lo={0.2} hi={100} step={0.1} onChange={setAversion} />
          <div className="check">Prior <Seg label="Prior" value={from} onChange={setFrom} options={[{ id: 'report', label: 'Dal report' }, { id: 'equal', label: 'Equipesato' }]} /></div>
          <label className="check"><input type="checkbox" checked={mandate} onChange={(e) => setMandate(e.target.checked)} />Rispetta i limiti del mandato</label>
          <label className="check"><input type="checkbox" checked={uncertain} onChange={(e) => setUncertain(e.target.checked)} />Somma l’incertezza dei rendimenti al rischio</label>
        </div></details>
        <div className="actions"><button type="button" className="btn btn-primary" disabled={!weights || !current || applied || (untouched && !p.modified && !p.edited)} title="I pesi e i rendimenti attesi passano a tutte le altre sezioni" onClick={() => setState({ weights: weights!, volOverrides: {}, muOverrides: untouched ? {} : Object.fromEntries(IDS.map((id, i) => [id, +(mu[i] * 100).toFixed(4)])) })}>{applied && !untouched ? 'Applicato' : 'Applica al portafoglio'}</button><button type="button" className="btn" disabled={untouched} onClick={reset}>Ripristina</button></div>
      </>}
      details={<>
        <p className="formula">μ = Π + τΣPᵀ(PτΣPᵀ + Ω)⁻¹(q − PΠ), Ω = diag[(1 − c) ÷ c · τ₀pΣpᵀ], w = argmax wᵀμ − (δ ÷ 2)wᵀΣw</p>
        <p>Con τ₀ = 0,05 la fiducia c sposta la view esattamente di c dal prior verso il suo valore; un τ più alto fa pesare meno il prior. Le view relative sono contro le 19 azioni del portafoglio. δ è l’avversione al rischio per cui i pesi originali sono i migliori con i rendimenti del report ({num(blSetup(base, BL_DEFAULT).lambda)}); quello pubblicato (2,5) si riferisce a un portafoglio di mercato che il report non descrive. <b>Incertezza dei rendimenti</b>: Σ + M, con M = [(τΣ)⁻¹ + PᵀΩ⁻¹P]⁻¹. Il report usa Σ: qui è un’opzione, spenta in partenza.</p>
        <Scroll className="tall"><table className="tbl stick"><thead><tr><th>Strumento</th><th className="num">Prior</th><th className="num">Posterior</th><th className="num">Peso originale</th><th className="num">Peso BL</th><th className="num">Differenza</th><th className="num">In euro</th></tr></thead><tbody>{HOLDINGS.map((h, i) => { const d = w[i] * 100 - h.weight; return <tr key={h.id}><td><Swatch color={PILLAR[h.pillar].color} />{label(h)}</td><td className="num">{frac(prior[i])}</td><td className="num">{frac(mu[i])}</td><td className="num">{pct(h.weight, 2)}</td><td className="num">{pct(w[i] * 100, 2)}</td><td className="num">{Math.abs(d) < 0.005 ? '–' : signed(d, num(d))}</td><td className="num">{Math.abs(d) < 0.005 ? '–' : signed(d, eur((d * p.capital) / 100))}</td></tr>; })}</tbody></table></Scroll>
        <p className="text-muted">√Ω annua: {HELD.filter((v) => om[v.id]).map((v) => `${v.label} ${frac(Math.sqrt(om[v.id]))}`).join('; ')}.</p>
      </>}>
      {error && <Notice tone="error">{error}</Notice>}
      {solved && !solved.ok && <Notice tone="error">{solved.reason}</Notice>}
      <div className={`split even ${current ? '' : 'stale'}`}>
        <Keep on={[late, solved, untouched, by, base]}><Card title="Rendimento atteso, prima e dopo le view" kind="estimated"><Bars vertical label="Rendimento atteso, prior e posterior" labelWidth={165} height={by === 'pillar' ? 300 : undefined} data={rets} series={[{ key: 'a', name: 'Prior', color: INK.grey }, { key: 'b', name: 'Posterior', color: INK.gold }]} fmt={point} /></Card>
          <Card title="Pesi, prima e dopo" kind="estimated"><Bars vertical label="Pesi originali e Black-Litterman" labelWidth={165} height={by === 'pillar' ? 300 : undefined} data={wts} series={[{ key: 'a', name: 'Originale', color: INK.grey }, { key: 'b', name: 'Black-Litterman', color: INK.navy }]} fmt={point} /></Card></Keep>
        {!(show && by === 'holding') && <><Card title="Che cosa cambia nel portafoglio" kind="estimated"><Scroll><Table caption="Portafoglio originale e Black-Litterman con gli stessi rendimenti a posteriori" head={['', 'Originale', 'Black-Litterman', 'Differenza']} rows={[
          { key: 'r', cells: ['Rendimento atteso', frac(o.ret), frac(n.ret), diff(n.ret - o.ret, points(n.ret - o.ret, 2))] }, { key: 'v', cells: ['Volatilità attesa', frac(o.vol), frac(n.vol), diff(n.vol - o.vol, points(n.vol - o.vol, 2))] }, { key: 's', cells: ['Sharpe atteso', num(o.sharpe), num(n.sharpe), diff(n.sharpe - o.sharpe, num(n.sharpe - o.sharpe, 3))] },
          { key: 't', cells: ['Tracking error sull’originale', '–', frac(n.te), ''] }, { key: 'q', cells: ['Rotazione del portafoglio', '–', frac(n.traded / 2), eur((n.traded / 2) * p.capital)] }, { key: 'c', cells: ['Costo degli scambi', '–', eur(cost * p.capital), `${num(cost * 1e4, 1)} p.b.`] }]} /></Scroll>
          {!show && <p className="hint">{untouched ? 'Le view del report riproducono i pesi originali. Cambia un rendimento o una fiducia per vedere che cosa si sposta.' : 'Rotazione: metà di acquisti più vendite. Il costo si applica a entrambi.'}</p>}
          {!untouched && <p className="hint">{trades(1)}{trades(-1)}</p>}</Card>
        <Card title="E se la fiducia fosse un’altra?" kind="hypothetical" right={!show && <select className="field w-auto" aria-label="Fiducia da variare" value={moved} onChange={(e) => setMoved(e.target.value)}><option value="all">In tutte le view</option>{HELD.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select>}>
          <div className={`plot ${swept ? '' : 'stale'}`}>{path ? <Keep on={[path]}><Lines numericX height={230} label="Peso ottimo dei pilastri al variare della fiducia" data={path} series={PILLARS.map((x) => ({ key: x.id, name: x.name, color: x.color }))} fmt={(v) => pct(v, v % 1 ? 1 : 0)} xFmt={(x) => pct(Number(x), 0)} /></Keep> : <div className="empty" style={{ minHeight: 230 }}>{sweep.error ?? <span><Working progress={sweep.progress} /></span>}</div>}</div>
          {!show && <p className="hint">{moved === 'all' ? 'In orizzontale: quota mantenuta di ogni fiducia. A 0% contano solo i rendimenti prior, a 100% le fiducie attuali.' : 'In orizzontale: fiducia di questa view, con le altre ferme.'} In verticale: peso ottimo dei pilastri.</p>}</Card></>}
      </div>
    </Frame>
  );
}
