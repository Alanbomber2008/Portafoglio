import { useDeferredValue, useMemo, useState } from 'react';
import { Bars, INK } from '../charts/charts';
import { Notice, Scroll, Seg, Swatch } from '../components/ui';
import { HOLDINGS, LIMITS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED, VIEWS } from '../data/portfolio';
import { impliedAversion, posterior, PUBLISHED_VIEWS, reconstructPrior, VIEW_ROWS, type ViewSet } from '../engine/bl';
import { dot, matVec } from '../engine/linalg';
import { buildModel, IDS, ORIGINAL_VEC } from '../engine/model';
import { optimise } from '../optimization/optimizer';
import { Optimizer } from '../pages/Optimizer';
import { CLASSES } from '../pages/shared';
import { frac, num, pct } from '../utils/format';
import { saveScenario, setState, usePortfolio } from '../utils/store';
import type { ModuleProps } from './App';
import { Card, Kpi, Kpis, signed, Slide } from './kit';

export const BlackLitterman = ({ tab }: ModuleProps) => (tab === 'ottimizzatore' ? <Optimizer /> : <Views />);

function Views() {
  const p = usePortfolio();
  const [views, setViews] = useState<ViewSet>(PUBLISHED_VIEWS);
  const [mandate, setMandate] = useState(true);
  const [aversion, setAversion] = useState<number | null>(null);
  const [by, setBy] = useState<'pillar' | 'holding'>('pillar');
  const [msg, setMsg] = useState('');
  // The prior belongs to the published portfolio, so your own return and volatility edits do not enter here.
  const base = useMemo(() => buildModel({ volOverrides: {}, muOverrides: {}, imported: p.imported }).model, [p.imported]);
  const prior = useMemo(() => base && reconstructPrior(base.cov, base.mu), [base]);
  const implied = base ? impliedAversion(base) : 0;
  const lambda = aversion ?? implied;
  const mu = useMemo(() => base && prior && posterior(base.cov, prior, views), [base, prior, views]);
  const job = useDeferredValue(useMemo(() => ({ mu, lambda, mandate }), [mu, lambda, mandate]));
  const solved = useMemo(() => {
    if (!base || !job.mu) return null;
    const pick = (f: (h: (typeof HOLDINGS)[number]) => boolean, lo: number, hi: number) => ({ a: HOLDINGS.map((h) => (f(h) ? 1 : 0)), lo: lo / 100, hi: hi / 100 });
    return optimise({
      cov: base.cov, mu: job.mu, rf: PUBLISHED.riskFree / 100, lo: HOLDINGS.map(() => 0), hi: HOLDINGS.map((h) => (!job.mandate ? 1 : h.assetClass === 'Equity' ? LIMITS.stock / 100 : 0.1)),
      groups: job.mandate ? [...CLASSES.map((c) => pick((h) => h.assetClass === c.id, LIMITS[c.id][0], LIMITS[c.id][1])), ...(['ai', 'pqs'] as const).map((t) => pick((h) => h.pillar === t, 0, LIMITS.theme))] : [],
    }, { type: 'riskAversion', value: job.lambda }, 1);
  }, [base, job]);
  if (!base || !prior || !mu) return <Notice tone="error">{p.modelError}</Notice>;

  const same = VIEWS.every((v) => { const x = views[v.id], y = PUBLISHED_VIEWS[v.id]; return x.on === y.on && x.q === y.q && x.confidence === y.confidence; });
  const untouched = same && aversion === null && mandate;
  const weights = (() => {
    if (!solved?.ok) return null;
    if (untouched) return { ...ORIGINAL_WEIGHTS };
    const r = solved.best.w.map((x) => Math.round(x * 1e4) / 100), big = r.indexOf(Math.max(...r));
    r[big] = +(r[big] + 100 - r.reduce((a, b) => a + b, 0)).toFixed(2);
    return Object.fromEntries(IDS.map((id, i) => [id, r[i]]));
  })();
  const w = weights && HOLDINGS.map((h) => weights[h.id] / 100);
  const stat = (x: number[], r: number[]) => { const ret = dot(x, r), vol = Math.sqrt(dot(x, matVec(base.cov, x))); return { ret, vol, sharpe: (ret - PUBLISHED.riskFree / 100) / vol }; };
  const o = stat(ORIGINAL_VEC, mu), n = w && stat(w, mu), start = dot(ORIGINAL_VEC, prior);
  const inPillar = (id: string, x: number[]) => { const ix = HOLDINGS.flatMap((h, i) => (h.pillar === id ? [i] : [])); const t = ix.reduce((s, i) => s + ORIGINAL_VEC[i], 0); return ix.reduce((s, i) => s + (x[i] * ORIGINAL_VEC[i]) / t, 0) * 100; };
  const name = (h: (typeof HOLDINGS)[number]) => h.name.replace(' (iShares)', '').replace('EUR Inflation-Linked Govt', 'EUR Inflazione');
  const rets = by === 'pillar' ? PILLARS.map((x) => ({ name: x.name, a: inPillar(x.id, prior), b: inPillar(x.id, mu) })) : HOLDINGS.map((h, i) => ({ name: name(h), a: prior[i] * 100, b: mu[i] * 100 }));
  const wts = by === 'pillar' ? PILLARS.map((x) => ({ name: x.name, a: x.weight, b: w ? HOLDINGS.reduce((s, h, i) => s + (h.pillar === x.id ? w[i] * 100 : 0), 0) : 0 })) : HOLDINGS.map((h, i) => ({ name: name(h), a: h.weight, b: w ? w[i] * 100 : 0 }));
  const set = (id: string, patch: Partial<ViewSet[string]>) => { setMsg(''); setViews((s) => ({ ...s, [id]: { ...s[id], ...patch } })); };
  const store = () => setState({ weights: weights!, muOverrides: same ? {} : Object.fromEntries(IDS.map((id, i) => [id, +(mu[i] * 100).toFixed(4)])), volOverrides: {} });
  const point = (v: number) => pct(v, v % 1 ? 1 : 0);

  return (
    <div className="cols bl">
      <Card title="View del team" kind={same ? 'assumed' : 'hypothetical'} right={<button type="button" className="btn" disabled={untouched} onClick={() => { setViews(PUBLISHED_VIEWS); setAversion(null); setMandate(true); setMsg(''); }}>View pubblicate</button>}
        note="Rendimento a 12 mesi e fiducia. Le view relative sono contro le 19 azioni del portafoglio, perché il riferimento globale non è pubblicato.">
        <div className="view-head"><span>View</span><span>Rendimento %</span><span>Fiducia %</span></div>
        {VIEWS.map((v) => { const x = views[v.id], acts = v.id in VIEW_ROWS; return (
          <fieldset key={v.id} className="view" disabled={!acts} title={acts ? undefined : 'Riguarda titoli che non sono tra i 24: non può cambiarne i pesi'}>
            <label className="flex gap-2"><input type="checkbox" checked={acts && x.on} onChange={(e) => set(v.id, { on: e.target.checked })} /><span>{v.label}{!acts && <span className="text-muted"> (non in portafoglio)</span>}</span></label>
            {acts ? <><Slide label={`${v.label}, rendimento`} value={x.q} min={-15} max={20} lo={-100} hi={100} step={0.5} disabled={!x.on} onChange={(q) => set(v.id, { q })} /><Slide label={`${v.label}, fiducia`} value={x.confidence} min={0} max={100} step={5} disabled={!x.on} onChange={(confidence) => set(v.id, { confidence })} /></> : <><span className="num">{pct(v.q, 1, true)}</span><span className="num">{v.confidence}%</span></>}
          </fieldset>); })}
        <div className="mt-2 grid gap-x-5 border-t border-line pt-2 sm:grid-cols-2">
          <Slide label="Avversione al rischio δ" value={+lambda.toFixed(2)} min={1} max={10} lo={0.2} hi={100} step={0.1} onChange={setAversion} />
          <label className="flex gap-2 self-center"><input type="checkbox" checked={mandate} onChange={(e) => setMandate(e.target.checked)} />Rispetta i limiti del mandato</label>
        </div>
      </Card>
      <div className="cols">
        <Card title="Prior, posterior e pesi" kind={untouched ? 'estimated' : 'hypothetical'} note={`Il prior del team non è pubblicato: qui è ricostruito, è quello che con le view pubblicate porta all’8,3% e ai pesi originali. δ implicito ${num(implied)}, pubblicato 2,5; τ 0,05 si semplifica. Per singolo strumento è indicativo: ogni view muove anche i titoli correlati.`}
          right={<div className="flex flex-wrap items-center gap-1.5"><Seg label="Dettaglio" value={by} onChange={setBy} options={[{ id: 'pillar', label: 'Pilastri' }, { id: 'holding', label: 'Strumenti' }]} /><button type="button" className="btn btn-primary" disabled={!weights || untouched} onClick={() => { store(); setMsg('Applicato a tutti i moduli.'); }}>Applica al portafoglio</button><button type="button" className="btn" disabled={!weights || untouched} onClick={() => { store(); saveScenario('Black-Litterman, mie view'); setMsg('Applicato e salvato tra gli scenari.'); }}>Applica e salva</button></div>}>
          <Kpis>
            <Kpi label="Prior" value={frac(start)} sub={<span className="text-muted">pesi originali</span>} /><Kpi label="Posterior" value={frac(o.ret)} sub={<span className="text-muted">pesi originali</span>} />
            <Kpi label="Rendimento BL" value={n ? frac(n.ret) : '–'} sub={n && <span className="text-muted">{signed(n.ret - o.ret, num((n.ret - o.ret) * 100))} p.p.</span>} /><Kpi label="Volatilità BL" value={n ? frac(n.vol) : '–'} sub={<span className="text-muted">originale {frac(o.vol)}</span>} />
            <Kpi label="Sharpe BL" value={n ? num(n.sharpe) : '–'} sub={<span className="text-muted">originale {num(o.sharpe)}</span>} /><Kpi label="Pesi da scambiare" value={w ? frac(w.reduce((s, x, i) => s + Math.abs(x - ORIGINAL_VEC[i]), 0) / 2) : '–'} sub={<span className="text-muted">prima dei costi</span>} />
          </Kpis>
          <p role="status" className={msg ? 'text-gain' : 'text-muted'}>{msg || (untouched ? 'Con le view pubblicate si ottiene il portafoglio originale. Muovi una view per vedere come cambia.' : '')}</p>
          {solved && !solved.ok && <Notice tone="error">{solved.reason}</Notice>}
          <div className="cols two mt-1">
            <div><h3>Rendimento atteso</h3><Bars vertical label="Rendimento atteso, prior e posterior" labelWidth={148} data={rets} series={[{ key: 'a', name: 'Prior', color: INK.grey }, { key: 'b', name: 'Posterior', color: INK.gold }]} fmt={point} /></div>
            <div><h3>Pesi</h3><Bars vertical label="Pesi originali e Black-Litterman" labelWidth={148} data={wts} series={[{ key: 'a', name: 'Originale', color: INK.grey }, { key: 'b', name: 'Black-Litterman', color: INK.navy }]} fmt={point} /></div>
          </div>
        </Card>
        <Card title="Per strumento"><Scroll className="max-h-[330px] overflow-y-auto"><table className="tbl stick"><thead><tr><th>Strumento</th><th className="num">Prior</th><th className="num">Posterior</th><th className="num">Effetto view</th><th className="num">Peso originale</th><th className="num">Peso BL</th><th className="num">Variazione</th></tr></thead>
          <tbody>{HOLDINGS.map((h, i) => { const d = w ? w[i] * 100 - h.weight : 0, e = (mu[i] - prior[i]) * 100; return <tr key={h.id}><td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} />{name(h)}</td><td className="num">{frac(prior[i])}</td><td className="num font-medium">{frac(mu[i])}</td><td className={`num ${e > 0.005 ? 'text-gain' : e < -0.005 ? 'text-loss' : 'text-muted'}`}>{signed(e, num(e))}</td><td className="num">{pct(h.weight, 2)}</td><td className="num font-medium">{w ? pct(w[i] * 100, 2) : '–'}</td><td className={`num ${d > 0.005 ? 'text-gain' : d < -0.005 ? 'text-loss' : 'text-muted'}`}>{Math.abs(d) < 0.005 ? '–' : signed(d, num(d))}</td></tr>; })}</tbody></table></Scroll></Card>
      </div>
    </div>
  );
}
