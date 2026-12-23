import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Bars, INK } from '../charts/charts';
import { Notice, Scroll, Seg, Swatch } from '../components/ui';
import { HOLDINGS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED, VIEWS } from '../data/portfolio';
import { omega, PUBLISHED_VIEWS, VIEW_ROWS, type ViewSet } from '../engine/bl';
import { blProblem, blSetup, blStats, blUntouched, roundWeights } from '../engine/blRun';
import { buildModel, IDS, ORIGINAL_VEC } from '../engine/model';
import type { Outcome } from '../optimization/optimizer';
import { eur, frac, num, pct } from '../utils/format';
import { setState, usePortfolio } from '../utils/store';
import { useControl } from './shared';
import { useTask } from '../utils/useTask';
import { Card, Keep, Frame, Kpi, Kpis, signed, Slide, useHeight } from './kit';

export function BlackLitterman() {
  const p = usePortfolio(), tall = useHeight(400);
  const [views, setViews] = useControl('views');
  const [from, setFrom] = useControl('prior');
  const [tau, setTau] = useControl('tau');
  const [mandate, setMandate] = useControl('mandate');
  const [aversion, setAversion] = useControl('aversion');
  const [by, setBy] = useState<'pillar' | 'holding'>('pillar');
  const [done, setDone] = useState(false);
  const base = useMemo(() => buildModel({ volOverrides: {}, muOverrides: {}, imported: p.imported }).model, [p.imported]);
  const input = useMemo(() => ({ views, prior: from, tau, mandate, aversion }), [views, from, tau, mandate, aversion]);
  const untouched = blUntouched(input), late = useDeferredValue(input);
  const set0 = useMemo(() => base && blSetup(base, input), [base, input]);
  // The returns follow the slider at once; the weights need an optimisation, done in the background.
  const { result: solved, error, run, clear, done: solvedFor } = useTask<Outcome>();
  useEffect(() => {
    if (!base || !set0) return;
    if (untouched) { clear(); return; }
    const t = setTimeout(() => run({ kind: 'opt', problem: blProblem(base, set0.mu, mandate), objective: { type: 'riskAversion', value: set0.lambda }, points: 1 }), 60);
    return () => clearTimeout(t);
  }, [base, set0, mandate, untouched, run, clear]);
  const current = untouched || (solvedFor?.kind === 'opt' && solvedFor.problem.mu === set0?.mu && solvedFor.objective.type === 'riskAversion' && solvedFor.objective.value === set0?.lambda);
  if (!base || !set0) return <Notice tone="error">{p.modelError}</Notice>;

  const { prior, mu, lambda } = set0;
  const weights = untouched ? { ...ORIGINAL_WEIGHTS } : solved?.ok ? roundWeights(solved.best.w) : null;
  const w = weights ? HOLDINGS.map((h) => weights[h.id] / 100) : ORIGINAL_VEC;
  const o = blStats(base, mu, ORIGINAL_VEC), n = blStats(base, mu, w), traded = n.traded;
  const inPillar = (id: string, x: number[]) => { const t = PILLAR[id as keyof typeof PILLAR].weight; return HOLDINGS.reduce((s, h, i) => s + (h.pillar === id ? x[i] * h.weight : 0), 0) / t * 100; };
  const label = (h: (typeof HOLDINGS)[number]) => h.name.replace(' (iShares)', '').replace('EUR Inflation-Linked Govt', 'EUR Inflazione');
  const rets = by === 'pillar' ? PILLARS.map((x) => ({ name: x.name, a: inPillar(x.id, prior), b: inPillar(x.id, mu) })) : HOLDINGS.map((h, i) => ({ name: label(h), a: prior[i] * 100, b: mu[i] * 100 }));
  const wts = by === 'pillar' ? PILLARS.map((x) => ({ name: x.name, a: x.weight, b: HOLDINGS.reduce((s, h, i) => s + (h.pillar === x.id ? w[i] * 100 : 0), 0) })) : HOLDINGS.map((h, i) => ({ name: label(h), a: h.weight, b: w[i] * 100 }));
  const set = (id: string, patch: Partial<ViewSet[string]>) => { setDone(false); setViews((s) => ({ ...s, [id]: { ...s[id], ...patch } })); };
  const reset = () => { setViews(PUBLISHED_VIEWS); setAversion(null); setMandate(true); setTau(PUBLISHED.tau); setFrom('report'); setDone(false); };
  const point = (v: number) => pct(v, v % 1 ? 1 : 0), om = omega(base.cov, views), note = (s: string) => <span className="text-muted">{s}</span>;

  return (
    <Frame id="bl" pick={<Seg label="Dettaglio" value={by} onChange={setBy} options={[{ id: 'pillar', label: 'Pilastri' }, { id: 'holding', label: 'Strumenti' }]} />}
      kpis={<Kpis>
        <Kpi label="Rendimento a posteriori" value={frac(n.ret)} sub={note(`pesi originali ${frac(o.ret)}`)} />
        <Kpi label="Volatilità" value={frac(n.vol)} sub={note(`originale ${frac(o.vol)}`)} />
        <Kpi label="Sharpe" value={num(n.sharpe)} sub={note(`originale ${num(o.sharpe)}`)} />
        <Kpi label="Tracking error" value={frac(n.te)} sub={note('contro l’originale')} />
        <Kpi label="Da scambiare" value={frac(traded)} sub={note(`costo ${eur(traded * p.capital * p.slippage / 1e4)}`)} />
      </Kpis>}
      controls={<>
        <div className="view-head"><span>View</span><span>Rend. %</span><span>Fiducia %</span></div>
        {VIEWS.filter((v) => v.id in VIEW_ROWS).map((v) => { const x = views[v.id]; return (
          <fieldset key={v.id} className="bl-view"><label><input type="checkbox" checked={x.on} onChange={(e) => set(v.id, { on: e.target.checked })} />{v.label}</label>
            <Slide label={`${v.label}, rendimento`} value={x.q} min={-15} max={20} lo={-100} hi={100} step={0.5} disabled={!x.on} onChange={(q) => set(v.id, { q })} /><Slide label={`${v.label}, fiducia`} value={x.confidence} min={0} max={100} step={5} disabled={!x.on} onChange={(confidence) => set(v.id, { confidence })} /></fieldset>); })}
        <Slide label="τ" unit="incertezza del prior" value={tau} min={0.01} max={0.5} lo={0.001} hi={1} step={0.01} onChange={(v) => { setTau(v); setDone(false); }} />
        <Slide label="δ" unit="avversione al rischio" value={+lambda.toFixed(2)} min={1} max={10} lo={0.2} hi={100} step={0.1} onChange={(v) => { setAversion(v); setDone(false); }} />
        <label className="check"><input type="checkbox" checked={mandate} onChange={(e) => setMandate(e.target.checked)} />Rispetta il mandato</label>
        <div className="actions"><button type="button" className="btn btn-primary" disabled={untouched || !weights || !current || done} onClick={() => { setState({ weights: weights!, volOverrides: {}, muOverrides: Object.fromEntries(IDS.map((id, i) => [id, +(mu[i] * 100).toFixed(4)])) }); setDone(true); }}>{done ? 'Applicato' : 'Applica al portafoglio'}</button><button type="button" className="btn" disabled={untouched} onClick={reset}>Ripristina</button></div>
      </>}
      details={<>
        <p className="formula">μ = Π + τΣPᵀ(PτΣPᵀ + Ω)⁻¹(q − PΠ), Ω = diag[(1 − c) ÷ c · τ₀pΣpᵀ], w = argmax wᵀμ − (δ ÷ 2)wᵀΣw</p>
        <label className="check">Prior Π <Seg label="Prior" value={from} onChange={(v) => { setFrom(v); setDone(false); }} options={[{ id: 'report', label: 'Ricostruito dal report' }, { id: 'equal', label: 'Equilibrio equipesato' }]} /></label>
        <p>Il prior del team non è pubblicato. Quello ricostruito è l’unico che, con le view pubblicate, riporta all’8,3% e ai pesi originali; per singolo strumento è indicativo. Con τ₀ = 0,05 la fiducia c sposta la view esattamente di c. Le view relative sono contro le 19 azioni del portafoglio. Due view pubblicate (NVIDIA e titoli di Stato di tutte le scadenze) riguardano strumenti non posseduti e non possono agire.</p>
        <Scroll className="tall"><table className="tbl stick"><thead><tr><th>Strumento</th><th className="num">Prior</th><th className="num">Posterior</th><th className="num">Peso originale</th><th className="num">Peso BL</th><th className="num">Differenza</th></tr></thead><tbody>{HOLDINGS.map((h, i) => { const d = w[i] * 100 - h.weight; return <tr key={h.id}><td><Swatch color={PILLAR[h.pillar].color} />{label(h)}</td><td className="num">{frac(prior[i])}</td><td className="num">{frac(mu[i])}</td><td className="num">{pct(h.weight, 2)}</td><td className="num">{pct(w[i] * 100, 2)}</td><td className="num">{Math.abs(d) < 0.005 ? '–' : signed(d, num(d))}</td></tr>; })}</tbody></table></Scroll>
        <p className="text-muted">√Ω annua: {VIEWS.filter((v) => om[v.id]).map((v) => `${v.label} ${frac(Math.sqrt(om[v.id]))}`).join('; ')}.</p>
      </>}>
      {error && <Notice tone="error">{error}</Notice>}
      {solved && !solved.ok && <Notice tone="error">{solved.reason}</Notice>}
      <div className={`split even ${current ? '' : 'stale'}`}><Keep on={[late, solved, untouched, by, tall]}><Card title="Rendimento atteso"><Bars vertical label="Rendimento atteso, prior e posterior" labelWidth={150} height={by === 'pillar' ? tall : undefined} data={rets} series={[{ key: 'a', name: 'Prior', color: INK.grey }, { key: 'b', name: 'Posterior', color: INK.gold }]} fmt={point} /></Card>
        <Card title="Pesi"><Bars vertical label="Pesi originali e Black-Litterman" labelWidth={150} height={by === 'pillar' ? tall : undefined} data={wts} series={[{ key: 'a', name: 'Originale', color: INK.grey }, { key: 'b', name: 'Black-Litterman', color: INK.navy }]} fmt={point} /></Card></Keep></div>
    </Frame>
  );
}
