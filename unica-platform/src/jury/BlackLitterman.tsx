import { useEffect, useMemo, useState } from 'react';
import { Lines } from '../charts/charts';
import { Shifts } from '../charts/Shifts';
import { Notice, Scroll, Seg, Swatch } from '../components/ui';
import { HOLDINGS, LIMITS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED, VIEWS } from '../data/portfolio';
import { omega, posterior, PUBLISHED_VIEWS, VIEW_ROWS, type ViewSet } from '../engine/bl';
import { BL_DEFAULT, blProblem, blSetup, blStats, blUntouched, roundWeights, SWEEP, sweepProblems } from '../engine/blRun';
import { over } from '../engine/compare';
import { dot } from '../engine/linalg';
import { buildModel, IDS, ORIGINAL_VEC } from '../engine/model';
import { shortName } from '../engine/swan';
import type { Outcome } from '../optimization/optimizer';
import { eur, frac, num, pct, points, the } from '../utils/format';
import { setState, usePortfolio } from '../utils/store';
import { useTask } from '../utils/useTask';
import { Frame, Keep, Named, signed, Slide, Table, usePresenting, Working } from './kit';
import { alerts, source, useControl } from './shared';

const HELD = VIEWS.filter((v) => v.id in VIEW_ROWS);
/** The views in the few words that a chart has room for, each with the pillar it speaks of. */
const ABOUT: Record<string, { name: string; pillar: keyof typeof PILLAR }> = {
  govt: { name: 'Stato 1–3 anni', pillar: 'income' }, linkers: { name: 'Stato indicizzati', pillar: 'income' }, pqs: { name: 'Post-quantum contro azioni', pillar: 'pqs' }, gold: { name: 'Oro', pillar: 'defensive' },
  ai: { name: 'AI di qualità', pillar: 'ai' }, energy: { name: 'Energia contro azioni', pillar: 'defensive' }, copper: { name: 'Rame', pillar: 'defensive' }, fin: { name: 'Finanziari UE contro azioni', pillar: 'real' },
};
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
  const [by, setBy] = useState<'view' | 'pillar' | 'holding'>('view');
  const [open, setOpen] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | 'all'>('all');
  const base = useMemo(() => buildModel({ volOverrides: {}, muOverrides: {}, imported: p.imported }).model, [p.imported]);
  const input = useMemo(() => ({ views, prior: from, tau, mandate, aversion, uncertain }), [views, from, tau, mandate, aversion, uncertain]);
  const untouched = blUntouched(input);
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
  const sweep = useTask<Outcome[]>(), asked = useMemo(() => base && { id: moved, list: null as ReturnType<typeof sweepProblems> | null }, [base, input, moved]);
  useEffect(() => {
    if (!asked) return;
    const t = setTimeout(() => sweep.run({ kind: 'opts', list: (asked.list ??= sweepProblems(base!, input, moved)) }), 350);
    return () => clearTimeout(t);
  }, [asked, sweep.run]);
  const swept = !!asked?.list && sweep.done?.kind === 'opts' && sweep.done.list === asked.list;
  const path = useMemo(() => (sweep.result ? SWEEP.flatMap((c, k) => { const o = sweep.result![k]; return o?.ok ? [{ x: c, ...Object.fromEntries(PILLARS.map((q) => [q.id, over(o.best.w, (h) => h.pillar === q.id) * 100])) }] : []; }) : null), [sweep.result]);

  const current = untouched || (solvedFor?.kind === 'opt' && solvedFor.problem.mu === set0?.mu && solvedFor.objective.type === 'riskAversion' && solvedFor.objective.value === set0?.lambda);
  if (!base || !set0) return <Notice tone="error">{p.modelError}</Notice>;

  const { prior, mu, lambda, cov } = set0;
  const weights = untouched ? { ...ORIGINAL_WEIGHTS } : solved?.ok ? roundWeights(solved.best.w) : null;
  const w = weights ? HOLDINGS.map((h) => weights[h.id] / 100) : ORIGINAL_VEC;
  const start = blStats(cov, prior, ORIGINAL_VEC), o = blStats(cov, mu, ORIGINAL_VEC), n = blStats(cov, mu, w);
  const on = HELD.filter((v) => views[v.id].on && views[v.id].confidence > 0), trust = on.length ? on.reduce((s, v) => s + views[v.id].confidence, 0) / on.length : 0, edited = HELD.filter((v) => JSON.stringify(views[v.id]) !== JSON.stringify(PUBLISHED_VIEWS[v.id])).length;
  const label = (h: (typeof HOLDINGS)[number]) => shortName(h.id);
  const pull = (id: string) => views[id].on && views[id].confidence > 0;
  const names = by === 'view' ? HELD.map((v) => ({ id: v.id, name: show && pull(v.id) ? `${ABOUT[v.id].name}, fiducia ${pct(views[v.id].confidence, 0)}` : ABOUT[v.id].name, color: PILLAR[ABOUT[v.id].pillar].color })) : by === 'pillar' ? PILLARS : HOLDINGS.map((h) => ({ id: h.id, name: label(h), color: PILLAR[h.pillar].color }));
  // Each view against what the others, alone, would do to the same combination of holdings.
  const pulls = on.length < 2 ? [] : on.map((v) => {
    const row = VIEW_ROWS[v.id], q = views[v.id].q, from = dot(row, prior) * 100, to = dot(row, mu) * 100;
    return { id: v.id, name: ABOUT[v.id].name, q, from, to, others: dot(row, posterior(base.cov, prior, { ...views, [v.id]: { ...views[v.id], on: false } }, tau)) * 100, away: Math.abs(to - q) - Math.abs(from - q) };
  });
  const against = pulls.reduce<(typeof pulls)[number] | null>((a, x) => (x.away > Math.max(0.05, a?.away ?? 0) ? x : a), null);
  const returns = (by === 'view' ? HELD.map((v) => [dot(VIEW_ROWS[v.id], prior) * 100, dot(VIEW_ROWS[v.id], mu) * 100]) : by === 'pillar' ? PILLARS.map((x) => [inPillar(x.id, prior), inPillar(x.id, mu)]) : HOLDINGS.map((_, i) => [prior[i] * 100, mu[i] * 100])) as [number, number][];
  const shares = (by === 'pillar' ? PILLARS.map((x) => [x.weight, over(w, (h) => h.pillar === x.id) * 100]) : HOLDINGS.map((h, i) => [h.weight, w[i] * 100])) as [number, number][];
  const set = (id: string, patch: Partial<ViewSet[string]>) => setViews((s) => ({ ...s, [id]: { ...s[id], ...patch } }));
  const reset = () => { setViews(PUBLISHED_VIEWS); setAversion(null); setMandate(true); setTau(PUBLISHED.tau); setFrom('report'); setUncertain(false); };
  const applied = !!weights && IDS.every((id, i) => Math.abs(p.weights[id] - weights[id]) < 1e-9 && Math.abs((p.muOverrides[id] ?? base.mu[i] * 100) - mu[i] * 100) < 1e-3);
  /** What is bought and sold, the largest first. */
  const trades = HOLDINGS.map((h, i) => ({ h, i, d: w[i] * 100 - h.weight })).filter((x) => Math.abs(x.d) >= 0.005).sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
  const main = [1, -1].flatMap((side) => trades.find((x) => x.d * side > 0.05) ?? []).map((x) => `${label(x.h)} ${signed(x.d, num(x.d, 1))}`).join(' e ');
  const om = omega(base.cov, views), diff = (x: number, s: string) => (/[1-9]/.test(s) ? signed(x, s) : '–'), cost = n.traded * p.slippage / 1e4, still = n.traded < 1e-3;
  /** How much of the capital would move with this much of every confidence. */
  const shift = (c: number) => { const q = sweep.result?.[SWEEP.indexOf(c)]; return swept && q?.ok ? HOLDINGS.reduce((s, h, i) => s + Math.abs(q.best.w[i] - h.weight / 100), 0) / 2 : null; }, none = shift(0), half = shift(50), bare = swept && moved === 'all' && sweep.result?.[SWEEP.indexOf(0)], bareVol = bare && bare.ok ? blStats(base.cov, base.mu, bare.best.w).vol : null, /* The limit speaks of the volatility alone, whatever the optimiser was given. */ nVol = blStats(base.cov, mu, w).vol, busy = <span aria-live="off"><Working progress={sweep.progress} /></span>;

  return (
    <Frame id="bl" stale={!current}
      chain={[
        { label: 'Prior', value: frac(start.ret), sub: from === 'report' ? 'ricostruito, non pubblicato' : 'equilibrio da pesi uguali', hint: `Rendimento atteso dei pesi originali prima delle view, ${from === 'report' ? 'ricostruito perché il report non lo pubblica' : 'in equilibrio partendo da pesi uguali'}` },
        { label: 'View', value: `${on.length} su ${VIEWS.length}`, sub: edited ? `${edited} ${edited === 1 ? 'modificata' : 'modificate'} da te` : 'opinioni del team', hint: 'Opinioni sui rendimenti a 12 mesi. Due di quelle pubblicate riguardano strumenti che il portafoglio non ha' },
        { label: 'Fiducia media', value: pct(trust, 0), sub: on.length ? `da ${num(Math.min(...on.map((v) => views[v.id].confidence)), 0)} a ${pct(Math.max(...on.map((v) => views[v.id].confidence)), 0)}` : 'nessuna view attiva', hint: `La fiducia di ogni view decide quanto il prior si sposta verso di essa (τ ${num(tau, tau < 0.01 ? 3 : 2)})` },
        { label: 'Posterior', value: frac(o.ret), sub: untouched ? 'il rendimento del report' : 'rendimento dopo le view', hint: `Rendimento atteso dei pesi originali dopo le view: ${signed(o.ret - start.ret, points(o.ret - start.ret))} sul prior` },
        { label: 'Portafoglio ottimo', value: untouched ? '0%' : frac(n.traded / 2), sub: untouched ? 'da spostare' : 'del capitale da spostare', hint: `Quanto capitale passerebbe da uno strumento all’altro.${untouched ? ' Zero per costruzione: il prior è ricavato da questi pesi.' : ''} Rendimento atteso dei pesi ottimi ${frac(n.ret)}, Sharpe ${num(n.sharpe)}` },
      ]}
      title={by === 'view' || untouched ? 'Rendimenti prima e dopo le view' : 'Dalle view ai pesi'} kind="estimated" pickFor="lead" pick={<Seg label="Dettaglio" value={by} onChange={setBy} options={[{ id: 'view', label: 'View' }, { id: 'pillar', label: 'Pilastri' }, { id: 'holding', label: 'Strumenti' }]} />}
      controls={<>
        <h2>View del team<small>rendimento, fiducia</small></h2>
        <div className="views">{HELD.map((v) => { const x = views[v.id], changed = JSON.stringify(x) !== JSON.stringify(PUBLISHED_VIEWS[v.id]), isOpen = open === v.id; return (
          <div key={v.id} className={isOpen ? 'is-open' : ''}>
            <div className="view-row"><label><input type="checkbox" aria-label={`Usa la view: ${v.label}`} checked={x.on} onChange={(e) => set(v.id, { on: e.target.checked })} /></label><button type="button" className="row" aria-expanded={isOpen} title={v.label} onClick={() => setOpen(isOpen ? null : v.id)}><span className={x.on ? '' : 'text-muted line-through'}>{ABOUT[v.id].name.replace('–', '\u2060–\u2060')}</span><b className={changed ? 'text-navy' : ''}>{pct(x.q, x.q % 1 ? 1 : 0, true)}<small>{pct(x.confidence, 0)}</small></b></button></div>
            {isOpen && <div className="view-edit"><Slide label="Rendimento a 12 mesi" unit={v.relative ? '(% sulle azioni)' : '(%)'} value={x.q} min={-15} max={20} lo={-100} hi={100} step={0.5} disabled={!x.on} onChange={(q) => set(v.id, { q })} /><Slide label="Fiducia" unit="(%)" value={x.confidence} min={0} max={100} step={5} disabled={!x.on} onChange={(confidence) => set(v.id, { confidence })} />
              <p className="text-muted">Nel report {pct(v.q, 1, true)} con fiducia {pct(v.confidence, 0)}.</p></div>}
          </div>); })}</div>
        <details><summary>Parametri del modello</summary><div className="controls-in">
          <Slide label="Incertezza del prior (τ)" value={tau} min={0.01} max={0.5} lo={0.001} hi={1} step={0.01} onChange={setTau} />
          <Slide label="Avversione al rischio (δ)" value={+lambda.toFixed(2)} min={1} max={10} lo={0.2} hi={100} step={0.1} onChange={setAversion} />
          <div className="check">Prior <Seg label="Prior" value={from} onChange={setFrom} options={[{ id: 'report', label: 'Ricostruito' }, { id: 'equal', label: 'Pesi uguali' }]} /></div>
          <label className="check"><input type="checkbox" checked={mandate} onChange={(e) => setMandate(e.target.checked)} />Rispetta i limiti sui pesi</label>
          <label className="check"><input type="checkbox" checked={uncertain} onChange={(e) => setUncertain(e.target.checked)} />Somma l’incertezza dei rendimenti al rischio</label>
        </div></details>
        {(!untouched || p.modified || p.edited) && <div className="actions"><button type="button" className="btn btn-primary" disabled={!weights || !current || applied} title="I pesi e i rendimenti attesi passano a tutte le altre sezioni" onClick={() => setState({ weights: weights!, volOverrides: {}, muOverrides: untouched ? {} : Object.fromEntries(IDS.map((id, i) => [id, +(mu[i] * 100).toFixed(4)])) })}>{untouched ? 'Torna ai pesi originali' : applied ? 'Applicato' : 'Applica al portafoglio'}</button>{!untouched && <button type="button" className="btn" title="View, fiducie e parametri tornano al report; i pesi già applicati restano" onClick={reset}>Ripristina le view</button>}</div>}
      </>}
      panels={[
        ...(untouched ? [] : [{ id: 'effetto', title: 'Effetto sul portafoglio', kind: 'estimated' as const, quiet: still, answer: still ? 'I pesi ottimi restano quelli originali.' : <>Volatilità {diff(n.vol - o.vol, points(n.vol - o.vol)).replace('–', 'invariata')}, Sharpe {num(o.sharpe)} contro {num(n.sharpe)}{main && `; scambi maggiori ${main} punti`}.</>,
          body: () => still ? <p>Con queste view nessuno strumento cambia peso.</p> : <><Scroll><Table caption="Portafoglio originale e Black-Litterman con gli stessi rendimenti a posteriori" head={['', 'Originale', 'Black-Litterman', 'Differenza']} rows={[
            { key: 'r', cells: ['Rendimento atteso', frac(o.ret), frac(n.ret), diff(n.ret - o.ret, points(n.ret - o.ret, 2))] }, { key: 'v', cells: ['Volatilità attesa', frac(o.vol), frac(n.vol), diff(n.vol - o.vol, points(n.vol - o.vol, 2))] }, { key: 's', cells: ['Sharpe atteso', num(o.sharpe), num(n.sharpe), diff(n.sharpe - o.sharpe, num(n.sharpe - o.sharpe, 3))] },
            { key: 't', cells: ['Tracking error sull’originale', '–', frac(n.te), ''] }, { key: 'q', cells: ['Capitale da spostare', '–', frac(n.traded / 2), eur((n.traded / 2) * p.capital)] }, { key: 'c', cells: ['Costo degli scambi', '–', eur(cost * p.capital), `${num(cost * 1e4, 1)} punti base`] }]} /></Scroll>
            <p className="hint">Capitale da spostare: metà di acquisti più vendite. Il costo si applica a entrambi.</p>
            {!show && <Scroll><table className="tbl"><caption className="sr-only">Gli strumenti che cambiano peso, dal più scambiato</caption><thead><tr><th>Che cosa si scambia</th><th className="num">Peso originale</th><th className="num">Peso ottimo</th><th className="num">Differenza</th><th className="num">In euro</th></tr></thead><tbody>{trades.map(({ h, i, d }) => <tr key={h.id}><td><Swatch color={PILLAR[h.pillar].color} />{label(h)}</td><td className="num">{pct(h.weight, 2)}</td><td className="num">{pct(w[i] * 100, 2)}</td><td className="num">{signed(d, num(d))}</td><td className="num">{signed(d, eur((d * p.capital) / 100))}</td></tr>)}</tbody></table></Scroll>}</> }]),
        ...(pulls.length ? [{ id: 'trascino', title: 'Effetto tra view', kind: 'estimated' as const, answer: against ? `${against.name}: view ${pct(against.q)}, ma le altre lo portano da ${pct(against.from)} a ${pct(against.others)}; insieme ${pct(against.to)}.` : 'Nessun rendimento si allontana in modo visibile dalla propria view.',
          body: () => <><Scroll><Table caption="Rendimento atteso con le sole altre view, e poi aggiungendo la propria" head={show ? ['', 'Prior', 'Con le altre view', 'Propria view', 'Posterior'] : ['', 'Con le altre view', 'Anche con la propria']} rows={pulls.map((x) => ({ key: x.id, cells: show ? [x.name, pct(x.from), pct(x.others), pct(x.q), pct(x.to)] : [x.name, pct(x.others), pct(x.to)] }))} /></Scroll>{!show && <p className="hint">Una view sposta anche gli strumenti che si muovono insieme al suo. Aggiungere la propria avvicina sempre il risultato a quell’opinione, ma non sempre rispetto al prior.</p>}</> }] : []),
        { id: 'fiducia', title: 'Se la fiducia fosse un’altra', kind: 'hypothetical', answer: sweep.error ?? (none === null || half === null ? busy : moved === 'all' ? `Senza view si sposterebbe ${the('il', frac(none))} del capitale; con fiducia dimezzata ${the('il', frac(half))}.` : `Senza «${ABOUT[moved].name}» si sposterebbe ${the('il', frac(none))} del capitale.`),
          body: () => <>{!show && <select className="field w-auto" aria-label="Fiducia da variare" value={moved} onChange={(e) => setMoved(e.target.value)}><option value="all">In tutte le view</option>{HELD.map((v) => <option key={v.id} value={v.id}>{ABOUT[v.id].name}</option>)}</select>}
            <div className={`plot ${swept ? '' : 'stale'}`}>{path ? <Keep on={[path, show, moved]}><Named y="Peso ottimo dei pilastri" x={moved === 'all' ? 'Quota mantenuta di ogni fiducia' : 'Fiducia di questa view'}><Lines numericX height={250} label="Peso ottimo dei pilastri al variare della fiducia" data={path} series={PILLARS.map((x) => ({ key: x.id, name: x.name, color: x.color }))} fmt={(v) => pct(v, v % 1 ? 1 : 0)} xFmt={(x) => pct(Number(x), 0)} /></Named></Keep> : <div className="empty">{sweep.error ?? busy}</div>}</div>
            {!show && <p className="hint">{moved === 'all' ? `A 0% contano solo i rendimenti prior, a 100% le fiducie attuali.${mandate && bareVol && bareVol > LIMITS.vol / 100 + 5e-4 ? ` Senza view la volatilità arriverebbe ${the('al', frac(bareVol))}, oltre il limite: il calcolo vincola i pesi, non la volatilità.` : ''}` : 'Le altre view restano ferme.'}</p>}</> },
      ]}
      alerts={[...alerts(p).filter((x) => !x.startsWith('Settimane')), ...(p.reweighted ? ['Il calcolo parte dal portafoglio originale, non dai pesi che hai modificato.'] : []),
        ...(!untouched && nVol > LIMITS.vol / 100 + 5e-4 ? [`Con questi pesi la volatilità arriva ${the('al', frac(nVol))}, oltre il limite del ${LIMITS.vol}%${mandate ? ': il calcolo vincola i pesi, non la volatilità' : ''}.`] : [])]}
      source={`View e fiducie del report${edited ? `, ${edited} ${edited === 1 ? 'modificata' : 'modificate'} da te` : ' del team'}; prior ${from === 'report' ? 'calcolato a ritroso dai pesi e dall’8,3%: ritrovarli non è una conferma' : 'di equilibrio, da pesi uguali'}.`}
      basis={[...(from === 'report' ? [['estimated', 'Prior ricostruito in modo che le view riportino all’8,3% e ai pesi originali. Per singolo strumento è indicativo.'] as ['estimated', string]] : []), source.risk(p)]}
      notes={['Due view pubblicate (NVIDIA e titoli di Stato di tutte le scadenze) riguardano strumenti non posseduti: non possono agire.']}
      method={<>
        <p className="formula">μ = Π + τΣPᵀ(PτΣPᵀ + Ω)⁻¹(q − PΠ), Ω = diag[(1 − c) ÷ c · τ₀pΣpᵀ], w = argmax wᵀμ − (δ ÷ 2)wᵀΣw</p>
        <p>Con τ₀ = 0,05 una view da sola sposta il rendimento atteso dal prior verso il proprio valore, della quota c indicata dalla fiducia; più view insieme si influenzano; un τ più alto fa pesare meno il prior. Il team esprime le view relative rispetto alle azioni globali, senza indicare l’indice; qui il confronto è con le 19 azioni del portafoglio. δ è l’avversione al rischio per cui i pesi originali sono i migliori con i rendimenti del report ({num(blSetup(base, BL_DEFAULT).lambda)}); quello pubblicato (2,5) si riferisce a un portafoglio di mercato che il report non descrive. <b>Incertezza dei rendimenti</b>: Σ + M, con M = [(τΣ)⁻¹ + PᵀΩ⁻¹P]⁻¹. Il report usa Σ: qui è un’opzione, spenta in partenza.</p>
        <p>√Ω annua: {HELD.filter((v) => om[v.id]).map((v) => `${v.label} ${frac(Math.sqrt(om[v.id]))}`).join('; ')}.</p>
      </>}>
      {error && <Notice tone="error">{error}</Notice>}
      {solved && !solved.ok && <Notice tone="error">{solved.reason}</Notice>}
      <Shifts dense={by === 'holding'} names={names} columns={[
        { title: 'Rendimento atteso', from: 'Prior', to: 'Posterior', fmt: (v) => pct(v), values: returns, ...(by === 'view' && { aim: { title: 'View', values: HELD.map((v) => (pull(v.id) ? views[v.id].q : null)) } }) },
        // Until a view changes the best weights are the ones there are, by construction: nothing to compare.
        ...(by === 'view' || untouched ? [] : [{ title: 'Peso', from: 'Originale', to: 'Ottimo', room: by === 'holding' ? [0, 10] : [0, 40], fmt: (v: number) => pct(v), values: shares, stale: !current }]),
      ]} />
    </Frame>
  );
}
