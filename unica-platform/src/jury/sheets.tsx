import type { ReactNode } from 'react';
import { Bars, Core, Donut, Fan, Histogram, INK, Lines } from '../charts/charts';
import { Heatmap } from '../charts/special';
import { SwanFlow } from '../charts/SwanFlow';
import { Waterfall } from '../charts/Waterfall';
import { YearsField } from '../charts/YearsField';
import { Notice, Swatch } from '../components/ui';
import { CAPITAL, EPISODES, HOLDING, HOLDINGS, LIMITS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED, PUBLISHED_MC, VIEWS } from '../data/portfolio';
import { omega, PUBLISHED_VIEWS, VIEW_ROWS, type ViewSet } from '../engine/bl';
import { BL_DEFAULT, blProblem, blSetup, blStats, blUntouched, type BlInput } from '../engine/blRun';
import { lossSteps, measure, over, type Setup } from '../engine/compare';
import { covFrom, dot } from '../engine/linalg';
import { betas, COV_NAME, crashQuarter, CRISES, ownFall, rebound, replay, rollingCorrelation } from '../engine/market';
import { ORIGINAL_VEC, type RiskModel } from '../engine/model';
import { checkLimits, classWeight, pillarWeight, type Analysis } from '../engine/portfolio';
import { pairs, regimes } from '../engine/regimes';
import { outcome } from '../engine/year';
import { decompose, meanCorrelation, shockAt, stressCorrelation, tailProbability, volAt } from '../engine/risk';
import { BUCKETS, FACTORS, instrumentMoves, SCENARIOS } from '../engine/stress';
import { hedge, recovery, shortName } from '../engine/swan';
import { optimise } from '../optimization/optimizer';
import { CLASS_NAME, pillarRisk, pillarSlices } from '../pages/shared';
import { samplingError, reaching, type McMethod, type MvResult } from '../simulations/multivariate';
import { both, day, eur, eurC, eurM, frac, it, itText, month, num, pct, points, the } from '../utils/format';
import type { Portfolio } from '../utils/store';
import { LOSS_YEARS_HEAD, lossYears, rarity, tails } from './BlackSwan';
import { signed } from './kit';
import { REGIME_NAME } from './Matrice';
import { Published } from './Method';
import { goal, lowerReturn, METHODS, years } from './MonteCarlo';
import { covidLine, history, LOSS_HEAD, lossRows } from './Rischio';
import { SLIDES } from './routes';
import { measures } from './Scenari';
import { benchName, cautions, CONTROLS, COVID_LOW, covidVol, type Controls } from './shared';
import { crises } from './Stress';
import { TECH } from './Struttura';

export const DISCLAIMER = 'Progetto didattico, non consulenza finanziaria.';
const MODEL = Object.fromEntries(METHODS.map((m) => [m.id, m.label])) as Record<McMethod, string>;
const thesis = (id: string) => SLIDES.find((s) => s.id === id)!.thesis;
const yn = (b: boolean) => (b ? 'sì' : 'no');
const brief = (name: string) => name.replace('Post-Quantum Security', 'Post-Quantum').replace(' e coperture', '').replace(' e liquidità', '');

type Cell = ReactNode;
const Kpi = ({ label, value, sub }: { label: string; value: string; sub?: string }) => <div className="kpi"><dt>{label}</dt><dd>{value}</dd>{sub && <dd className="kpi-sub">{sub}</dd>}</div>;
const Kpis = ({ children }: { children: ReactNode }) => <dl className="kpis">{children}</dl>;
/** `n` marks how many leading columns are text; the others are right-aligned figures. */
export const T = ({ head, rows, n = 1, foot, className = '' }: { head: Cell[]; rows: Cell[][]; n?: number; foot?: Cell[]; className?: string }) => (
  <table className={`tbl ${className}`}><thead><tr>{head.map((h, i) => <th key={i} scope="col" className={i < n ? '' : 'num'}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, k) => <tr key={k}>{r.map((c, i) => <td key={i} className={i < n ? '' : 'num'}>{c}</td>)}</tr>)}</tbody>
    {foot && <tfoot><tr>{foot.map((c, i) => <td key={i} className={i < n ? '' : 'num'}>{c}</td>)}</tr></tfoot>}</table>
);
/** What the sliders were set to. On paper this replaces the controls. */
const Params = ({ rows, original }: { rows: [string, Cell][]; original: boolean }) => (
  <section className="params"><h3>Parametri usati <span>{original ? 'valori iniziali' : 'modificati nella pagina interattiva'}</span></h3><dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
);
export const Box = ({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) => <section className={`panel ${className}`}><h3>{title}</h3>{children}</section>;
const Points = ({ list }: { list: Cell[] }) => <ul className="points">{list.map((x, i) => <li key={i}>{x}</li>)}</ul>;
const Named = ({ i }: { i: number }) => <><Swatch color={PILLAR[HOLDINGS[i].pillar].color} />{HOLDINGS[i].name}</>;
const heads = PILLARS.map((x) => <><Swatch color={x.color} />{brief(x.name)}</>);

type Line = NonNullable<ReturnType<typeof history>>['now'];
export interface Page { section: string; title: string; lede?: string; body: ReactNode }

/** Horizons compared for each model. */
export const YEARS = [1, 3, 5];
/** Black-Litterman again with one choice changed at a time, always through the optimiser. */
export function sensitivity(base: RiskModel) {
  const conf = (f: (c: number) => number): ViewSet => Object.fromEntries(Object.entries(PUBLISHED_VIEWS).map(([k, v]) => [k, { ...v, confidence: f(v.confidence) }]));
  const without = (id: string): ViewSet => ({ ...PUBLISHED_VIEWS, [id]: { ...PUBLISHED_VIEWS[id], on: false } });
  const cases: [string, Partial<BlInput>][] = [
    ['Impostazione del report', {}], ['Nessuna view, solo prior', { views: conf(() => 0) }], ['Fiducia dimezzata', { views: conf((c) => c / 2) }], ['Fiducia portata a metà strada verso 100%', { views: conf((c) => (c + 100) / 2) }],
    ['τ = 0,01', { tau: 0.01 }], ['τ = 0,25', { tau: 0.25 }], ['Senza la view post-quantistica', { views: without('pqs') }], ['Senza la view sull’oro', { views: without('gold') }],
    [`δ = ${num(PUBLISHED.delta, 1)}, come nel report`, { aversion: PUBLISHED.delta }], ['Prior di equilibrio equipesato', { prior: 'equal' }], ['Rischio con l’incertezza della media, Σ + M', { uncertain: true }],
  ];
  return cases.map(([name, x]) => {
    const s = blSetup(base, { ...BL_DEFAULT, ...x }), r = optimise(blProblem(s.cov, s.mu, true), { type: 'riskAversion', value: s.lambda }, 1);
    return r.ok ? { name, w: r.best.w, ...blStats(s.cov, s.mu, r.best.w) } : null;
  }).filter((x) => x !== null);
}
export type Sensitivity = ReturnType<typeof sensitivity>;

/** Every sheet after the summary. The figures come from the same functions as the sections, so paper and screen cannot disagree. */
export function sheets(p: Portfolio, a: Analysis, m: RiskModel, o: Analysis, c: Controls, mc: MvResult[], base: RiskModel, sens: Sensitivity): Page[] {
  const cost = p.slippage / 1e4, bench = benchName(p), P = p.panel, M = p.market, notes = cautions(p), changed = p.reweighted || p.edited;
  const risk = pillarRisk(a), checks = checkLimits(p.weights, a.risk.vol), order = HOLDINGS.map((_, i) => i);
  const byPillar = (v: number[]) => PILLARS.map((x) => over(v, (h) => h.pillar === x.id));
  const out: Page[] = [];

  /* Structure */
  const volCovid = covidVol(p), techs = over(a.w, TECH);
  out.push({ section: 'Struttura', title: 'Struttura del portafoglio', lede: checks.every((x) => x.ok) ? thesis('struttura') : 'Con questi pesi almeno un limite del mandato è superato.', body: <>
    <Kpis><Kpi label="Capitale" value={eurC(p.capital)} sub={`${HOLDINGS.filter((h) => p.weights[h.id] > 0).length} strumenti`} /><Kpi label="Rendimento atteso" value={frac(a.ret)} sub={changed ? `originale ${frac(o.ret)}` : 'a 12 mesi, stima del report'} /><Kpi label="Volatilità attesa" value={frac(a.risk.vol)} sub={changed ? `originale ${frac(o.risk.vol)}` : `limite del mandato ${pct(LIMITS.vol, 0)}`} /><Kpi label="Sharpe atteso" value={num(a.sharpe)} sub={changed ? `originale ${num(o.sharpe)}` : `tasso privo di rischio ${pct(PUBLISHED.riskFree)}`} /><Kpi label="Nei primi cinque strumenti" value={pct(a.top5)} sub={`${num(a.effective, 1)} posizioni equivalenti`} /></Kpis>
    <div className="g-side">
      <Box title="Capitale per pilastro"><Donut data={pillarSlices(p.weights)} center={<Core value={eurC(p.capital)} name={`in ${HOLDINGS.filter((h) => p.weights[h.id] > 0).length} strumenti`} />} /><ul className="legend">{pillarSlices(p.weights).map((s) => <li key={s.id}><Swatch color={s.color} />{s.name}<b>{pct(s.value)}</b></li>)}</ul></Box>
      <div className="stack">
        <Box title="Dove va il capitale, da dove nasce il rischio"><T n={2} head={['Pilastro', 'Contenuto', 'Capitale', 'Rischio', 'Rischio per punto', ...(p.reweighted ? ['Originale'] : [])]} rows={PILLARS.map((x, i) => { const w = pillarWeight(p.weights, x.id); return [<><Swatch color={x.color} />{x.name}</>, x.tagline, pct(w), pct(risk[i]), w > 0 ? num(risk[i] / w) : '–', ...(p.reweighted ? [pct(x.weight)] : [])]; })} /><p className="hint">Rischio per punto: quota di rischio divisa per quota di capitale. Sopra 1 il pilastro rischia più di quanto pesa.</p></Box>
        <Box title="Limiti del mandato"><T head={['Limite', 'Valore', 'Margine', 'Esito']} rows={checks.map((x) => [x.label, x.detail, x.room === null ? '–' : !x.ok ? `oltre di ${num(-x.room, 1)} punti` : x.room < 0.05 ? 'al limite' : `${num(x.room, 1)} punti`, x.ok ? 'rispettato' : <b className="text-loss">superato</b>])} />{(volCovid || techs > 0.0005) && <p className="hint">{volCovid && `Contando anche il crollo COVID la volatilità sarebbe circa ${the('il', frac(volCovid, 0))}. `}{techs > 0.0005 && `La tecnologia è ${the('il', frac(techs))} del capitale e ${the('il', frac(over(a.risk.share, TECH)))} del rischio.`}</p>}</Box>
      </div>
    </div></> });
  const beta = P && betas(P), covid = M && replay(M, CRISES[0], ORIGINAL_VEC)?.moves;
  out.push({ section: 'Struttura', title: 'I 24 strumenti', lede: 'Peso, rischio misurato e rendimento implicito di ogni posizione.', body: <Box title="Ordinati per peso"><T className="dense many" n={2} head={['Strumento', 'Classe', 'Peso', ...(p.reweighted ? ['Originale'] : []), 'Volatilità', 'Rendimento implicito', 'Contributo marginale', 'Quota di rischio', ...(beta ? ['Beta'] : []), ...(covid ? ['Crollo COVID'] : [])]}
    rows={order.slice().sort((x, y) => a.w[y] - a.w[x]).map((i) => [<Named i={i} />, CLASS_NAME[HOLDINGS[i].assetClass], frac(a.w[i]), ...(p.reweighted ? [pct(ORIGINAL_WEIGHTS[HOLDINGS[i].id])] : []), frac(m.vols[i]), frac(m.mu[i]), num(a.risk.marginal[i], 3), frac(a.risk.share[i]), ...(beta ? [num(beta[i])] : []), ...(covid ? [covid[i] === null ? 'non quotato' : frac(covid[i], 1, true)] : [])])}
    foot={['Totale', '', frac(a.w.reduce((s, x) => s + x, 0)), ...(p.reweighted ? ['100,0%'] : []), frac(a.risk.vol), frac(a.ret), '', '100,0%', ...(beta ? [''] : []), ...(covid ? [''] : [])]} /></Box> });

  /* Risk */
  const h = history(p, c.rebalance, c.period), REB = { weekly: 'settimanale', quarterly: 'trimestrale', never: 'mai' };
  const lines = [...(h?.was ? [{ key: 'o', name: 'Originale', color: INK.was, dash: true }] : []), { key: 'n', name: p.reweighted ? 'Attuale' : 'Portafoglio', color: INK.navy }, ...(h?.world ? [{ key: 'w', name: bench, color: INK.bench }] : [])];
  const late = h && h.whole && h.dates[0] > COVID_LOW ? covidLine(p, c.rebalance) : null;
  if (h) {
    const vs = h.now.vs, ours = [h.now, ...(h.was ? [h.was] : [])], row = (label: string, f: (x: Line) => string, market = '–') => [label, ...ours.map(f), ...(h.world ? [market] : []), ...(h.blend ? [f(h.blend)] : []), f(h.plain)];
    out.push({ section: 'Rischio', title: 'Rendimento e rischio', lede: thesis('rischio'), body: <>
      <Kpis><Kpi label="Rendimento storico annuo" value={frac(h.now.s.annual)} sub={h.world ? `${bench} ${frac(h.world.s.annual)}` : undefined} /><Kpi label="Rendimento atteso annuo" value={frac(a.ret)} sub="stima separata dalla storia" /><Kpi label="Volatilità storica" value={frac(h.now.s.vol)} sub={`attesa ${frac(a.risk.vol)}`} /><Kpi label="Drawdown massimo" value={frac(h.now.s.maxDD)} sub={[...(h.world ? [`${bench} ${frac(h.world.s.maxDD)}`] : []), ...(late ? [`con il COVID ${frac(late.fall)}${late.world === null ? '' : ` contro ${frac(late.world)}`}`] : [])].join('; ')} /><Kpi label="Sharpe storico" value={num(h.now.s.sharpe)} sub={`atteso ${num(a.sharpe)}`} /></Kpis>
      <div className="g-2">
        <div className="stack"><Box title="Valore di 100 investiti"><Lines label="Valore di 100 investiti" data={h.value} series={lines} xFmt={(x) => month(String(x))} fmt={(v) => num(v, 0)} height={232} /></Box><Box title="Distanza dal massimo precedente"><Lines label="Drawdown" data={h.fall} series={lines} xFmt={(x) => month(String(x))} fmt={(v) => pct(v, 0)} height={146} /></Box></div>
        <div className="stack">{vs && h.world && <Box title={`Rispetto a ${bench}`}><T className="many" head={['', ...lines.filter((x) => x.key !== 'w').map((x) => x.name).reverse(), bench, ...(h.blend ? ['Stesse difese e indice'] : []), 'Pesi uguali']} rows={[row('Rendimento', (x) => frac(x.s.annual), frac(h.world.s.annual)), row('Drawdown', (x) => frac(x.s.maxDD), frac(h.world.s.maxDD)), row('Sharpe', (x) => num(x.s.sharpe), num(h.world.s.sharpe)), row('Sortino', (x) => num(x.s.sortino), num(h.world.s.sortino)), row('Beta', (x) => num(x.vs!.beta), '1'), row('Correlazione', (x) => num(x.vs!.correlation), '1'), row('Tracking error', (x) => frac(x.vs!.trackingError)), row('Information ratio', (x) => num(x.vs!.information))]} /></Box>}
          <Params original={!c.period && c.rebalance === 'quarterly' && p.slippage === 10 && !p.fee} rows={[['Periodo', `${day(h.dates[0])} – ${day(h.dates.at(-1)!)}`], ['Settimane', it(h.n)], ['Ribilanciamento', REB[c.rebalance]], ['Costi', `${num(p.slippage, 0)} pb per scambio, ${pct(p.fee, 2)} l’anno`]]} />
          <p className="note"><b>Attenzione al senno di poi.</b> I pesi di oggi sono applicati al passato e gli strumenti sono stati scelti conoscendo già i risultati: il rendimento storico è un limite massimo, non una previsione. Le chiusure sono settimanali, quindi le cadute interne alla settimana non si vedono.</p></div>
      </div></> });
    const falls = h.now.falls.slice(0, 5);
    out.push({ section: 'Rischio', title: 'Rendimento e rischio: perdite e cadute', lede: 'Quanto si può perdere in una settimana o in un anno, e quanto è servito per risalire.', body: <>
      <Box title="Perdite possibili, osservate e stimate"><T head={LOSS_HEAD} rows={lossRows(p, h.now.r, late?.r).map((x) => x.cells)} /></Box>
      {falls.length > 0 && <Box title={`Le ${falls.length === 5 ? 'cinque ' : ''}cadute peggiori del periodo`}><T n={3} head={['Dal massimo del', 'Minimo', 'Recuperata', 'Perdita', ...(h.world ? [`${bench}, stesse date`] : []), 'Settimane di discesa', 'Settimane di risalita']} rows={falls.map((e) => [day(h.dates[e.from]), day(h.dates[e.low]), e.to === null ? 'non ancora' : day(h.dates[e.to]), frac(e.depth, 1, true), ...(h.world ? [frac(h.world.path[e.low] / h.world.path[e.from] - 1, 1, true)] : []), e.low - e.from, e.to === null ? `${h.dates.length - 1 - e.low}, in corso` : e.to - e.low])} /></Box>}
      <div className="g-2 even"><Box title="Come leggere le soglie"><Points list={['VaR 95%: la perdita superata una volta su venti. CVaR 95%: la perdita media in quei casi.', 'Le soglie settimanali e quelle annuali rispondono a domande diverse: vanno confrontate solo tra righe con lo stesso orizzonte.', 'La riga osservata non presume alcuna distribuzione; le altre usano media e volatilità attese.']} /></Box>
        <Box title="Che cosa manca"><Points list={[`Un VaR annuale osservato: ${num(h.n / 52, 1)} anni di storia contengono appena ${it(Math.floor(h.n / 52))} anni indipendenti.`, ...(M && !p.own ? ['Nella storia, il crollo COVID: Siemens Energy non era quotata. Dove compare, è senza quel titolo.'] : []), 'Le perdite dentro la settimana: contano solo le chiusure del venerdì.']} /></Box></div></> });
  } else out.push({ section: 'Rischio', title: 'Rendimento e rischio', lede: 'Senza prezzi reali restano le sole stime.', body: <><Notice tone="warn">Prezzi reali non presenti in questo file: la storia non è mostrata e nessun valore viene sostituito.</Notice><Box title="Perdite stimate"><T head={LOSS_HEAD} rows={lossRows(p, null).map((x) => x.cells)} /></Box></> });

  /* Correlations */
  const eq = order.filter((i) => HOLDINGS[i].assetClass === 'Equity'), rest = order.filter((i) => HOLDINGS[i].assetClass !== 'Equity');
  const split = P && regimes(P), now = split && c.regime !== 'all' ? split[c.regime] : null, seen = now?.corr ?? m.corr, corr = stressCorrelation(seen, c.shock / 100), [pi, pj] = c.pair;
  const vol0 = decompose(a.w, covFrom(seen, m.vols)).vol, sum = dot(a.w, m.vols), breach = shockAt(a.w, m.vols, vol0, LIMITS.vol / 100);
  const crash = crashQuarter(M, a.w);
  const roll = P && pi !== pj && P.rets[0].length > 60 ? rollingCorrelation(P.rets[pi], P.rets[pj]).map((v, t) => ({ x: P.dates[t + 52], v })) : null;
  out.push({ section: 'Correlazioni', title: 'Correlazioni', lede: thesis('matrice'), body: <div className="g-heat">
    <Box title={c.shock ? `Matrice con shock del ${c.shock}%` : 'Matrice dei 24 strumenti'} className="heat"><Heatmap labels={HOLDINGS.map((x) => shortName(x.id))} matrix={corr} /></Box>
    <div className="stack">
      <Params original={!c.shock && c.regime === 'all' && pi === 0 && pj === 1} rows={[['Covarianza', p.basis === 'market' ? COV_NAME[p.cov] : 'calibrata sul report'], ['Settimane', REGIME_NAME[c.regime].toLowerCase()], ['Shock', `${c.shock}%`]]} />
      <Box title="Quando le correlazioni salgono"><T className="dense" head={['Shock verso 1', 'Correlazione media', 'Volatilità', 'Rischio tolto']} rows={[0, 0.25, 0.5, 0.75, 1].map((q) => { const v = volAt(a.w, m.vols, vol0, q); return [frac(q, 0), num(meanCorrelation(stressCorrelation(seen, q))), frac(v), frac(1 - v / sum, 0)]; })} /><p className="hint">{breach === null ? `Il limite del ${LIMITS.vol}% di volatilità non viene mai superato.` : breach === 0 ? `Il limite del ${LIMITS.vol}% è già superato.` : `Il limite del ${LIMITS.vol}% di volatilità si supera con uno shock ${the('del', pct(breach * 100, 0))}.`}{crash && ` Nelle ${crash.weeks} settimane del COVID la correlazione media salì a ${num(crash.mean)} e la diversificazione tolse solo ${the('il', frac(crash.removed, 0))} del rischio.`}</p></Box>
      {split && <Box title="Settimane calme e turbolente"><T className="dense" head={['Settimane', 'Numero', 'Correlazione media', 'A legami invariati']} rows={(['calm', 'turbulent'] as const).map((k) => [REGIME_NAME[k], it(split[k].weeks), num(meanCorrelation(split[k].corr)), num(meanCorrelation(split[k].unchanged))])} /><p className="hint">Conta la distanza dall’ultima colonna, non dalla media generale.</p></Box>}
      {roll && <Box title={`${shortName(HOLDINGS[pi].id)} e ${shortName(HOLDINGS[pj].id)}, ultime 52 settimane`}><Lines label="Correlazione mobile" data={roll} series={[{ key: 'v', name: 'Correlazione', color: INK.navy }]} fmt={(v) => num(v)} xFmt={(x) => month(String(x))} height={72} /></Box>}
      <p className="hint">Più legate: {pairs(seen).slice(0, 3).map((x) => `${shortName(HOLDINGS[x.i].id)} e ${shortName(HOLDINGS[x.j].id)} ${num(x.v)}`).join('; ')}. In media tra azioni {num(meanCorrelation(seen, eq))}, tra azioni e resto {num(eq.reduce((s, x) => s + rest.reduce((t, y) => t + seen[x][y], 0), 0) / (eq.length * rest.length))}.</p>
    </div></div> });

  /* Black-Litterman */
  const inp: BlInput = { views: c.views, prior: c.prior, tau: c.tau, aversion: c.aversion, mandate: c.mandate, uncertain: c.uncertain }, same = blUntouched(inp), bl = blSetup(base, inp);
  const solved = same ? null : optimise(blProblem(bl.cov, bl.mu, c.mandate), { type: 'riskAversion', value: bl.lambda }, 1);
  const w = solved?.ok ? solved.best.w : ORIGINAL_VEC, st = blStats(bl.cov, bl.mu, w), om = omega(base.cov, c.views);
  const avg = (v: number[]) => PILLARS.map((x) => over(v.map((y, i) => y * HOLDINGS[i].weight), (q) => q.pillar === x.id) / x.weight * 100), before = avg(bl.prior), after = avg(bl.mu), newMix = byPillar(w);
  out.push({ section: 'Black-Litterman', title: 'Black-Litterman', lede: thesis('bl'), body: <>
    <Kpis><Kpi label="Rendimento a priori" value={frac(dot(ORIGINAL_VEC, bl.prior))} sub="pesi originali, senza view" /><Kpi label="Portafoglio ottimo" value={frac(st.ret)} sub={`volatilità ${frac(st.vol)}, Sharpe ${num(st.sharpe)}`} /><Kpi label="Tracking error" value={frac(st.te)} sub="contro i pesi originali" /><Kpi label="Rotazione" value={frac(st.traded / 2)} sub="metà di acquisti più vendite" /><Kpi label="Costo degli scambi" value={eur(st.traded * p.capital * cost)} sub={`${num(p.slippage, 0)} punti base per lato`} /></Kpis>
    <div className="g-2">
      <div className="stack">
        <Box title="View del team"><T className="dense" head={['View', 'Rendimento', 'Fiducia', '√Ω annua', 'Prior', 'Posterior']} rows={VIEWS.map((v) => { const x = c.views[v.id], r = VIEW_ROWS[v.id]; return r ? [v.label, x.on ? pct(x.q, 1, true) : 'spenta', x.on ? pct(x.confidence, 0) : '–', om[v.id] ? frac(Math.sqrt(om[v.id])) : '–', frac(dot(r, bl.prior), 1, true), frac(dot(r, bl.mu), 1, true)] : [v.label, pct(v.q, 1, true), pct(v.confidence, 0), 'non applicabile', '–', '–']; })} /><p className="hint">Due view del report riguardano strumenti non posseduti: non possono spostare i pesi. Le view relative sono contro le 19 azioni del portafoglio.</p></Box>
        {!same && <Box title="Pesi per pilastro"><T className="dense" head={['', ...heads]} rows={[['Originale', ...PILLARS.map((x) => pct(x.weight))], ['Black-Litterman', ...newMix.map((x) => frac(x))]]} /></Box>}
        <Params original={same} rows={[['Prior Π', c.prior === 'report' ? 'ricostruito dal report' : 'equilibrio equipesato'], ['τ', num(c.tau, 3)], ['δ', `${num(bl.lambda)} (${c.aversion === null ? 'implicita nei pesi' : 'scelta'})`], ['Limiti del mandato', yn(c.mandate)], ['Rischio', c.uncertain ? 'Σ + M' : 'Σ']]} />
      </div>
      <Box title="Rendimento atteso per pilastro"><Bars vertical label="Prior e posterior" labelWidth={150} height={300} data={PILLARS.map((x, i) => ({ name: x.name, a: before[i], b: after[i] }))} series={[{ key: 'a', name: 'Prior', color: INK.grey }, { key: 'b', name: 'Posterior', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /><p className="formula">μ = Π + τΣPᵀ(PτΣPᵀ + Ω)⁻¹(q − PΠ)</p></Box>
    </div></> });
  out.push({ section: 'Black-Litterman', title: 'Black-Litterman: che cosa succede se…', lede: 'Una scelta cambiata alla volta: qui la carta sostituisce i cursori.', body: <>
    <Box title="Pesi ottimali al variare delle ipotesi"><T head={['Caso', 'Rendimento', 'Volatilità', 'Sharpe', 'Tracking error', 'Rotazione', ...heads]} rows={sens.map((s) => [s.name, frac(s.ret), frac(s.vol), num(s.sharpe), frac(s.te), frac(s.traded / 2), ...byPillar(s.w).map((x) => frac(x))])} /></Box>
    <div className="g-2 even"><Box title="Come leggere la tabella"><Points list={['La prima riga passa dall’ottimizzatore: ritrova i pesi del report, quindi verifica che il motore sia coerente.', 'Il rendimento è quello previsto da ciascuna ipotesi: serve a confrontare i pesi, non a dire quale caso renderà di più.', ...(sens.some((s) => s.vol > LIMITS.vol / 100 + 5e-4) ? [`Qualche caso supera il ${LIMITS.vol}% di volatilità: i vincoli riguardano i pesi.`] : []), 'Tracking error e rotazione: distanza dal portafoglio originale.']} /></Box>
      <Box title="Limiti"><Points list={[<>Il prior del team non è pubblicato: è ricostruito perché le view portino all’{pct(PUBLISHED.expectedReturn)} del report. La prima riga è quindi coerente per costruzione, non una conferma indipendente.</>, 'Il report usa la sola covarianza stimata. L’ultima riga aggiunge anche l’incertezza sulla media, che i pesi del report ignorano.']} /></Box></div></> });

  /* Monte Carlo */
  const r = mc[0], cases = mc.slice(1), f = c.mc, want = goal(r, c.target), hit = reaching(r, want), nu = P ? tails(p, a.w)!.s.nu : null, low = f.monthly ? null : lowerReturn(p, f.years);
  const mcSame = c.mcMethod === 't' && JSON.stringify(f) === JSON.stringify(CONTROLS.mc) && c.mcReb === 'quarterly' && c.target === CONTROLS.target && p.slippage === 10 && !p.fee;
  const rel = (q: MvResult, x: number) => frac((x - q.invested) / q.paidIn, 1, true), give = (x: number) => `± ${num(samplingError(x, r.input.sims) * 100, 1)} di errore campionario`;
  out.push({ section: 'Monte Carlo', title: 'Monte Carlo', lede: thesis('mc'), body: <>
    <Kpis><Kpi label="Valore mediano" value={eurM(r.finals[3])} sub={`${rel(r, r.finals[3])} in ${years(f.years)}`} /><Kpi label="Valore atteso" value={eurM(r.mean)} sub={`${rel(r, r.mean)}, la media`} /><Kpi label="P5 e P95" value={both(eurM(r.finals[0], 1), eurM(r.finals[6], 1), ' – ')} sub="nove percorsi su dieci" /><Kpi label="Probabilità di perdita" value={frac(r.probLoss)} sub={give(r.probLoss)} /><Kpi label={`Obiettivo ${pct(c.target, 0, true)}`} value={frac(hit)} sub={give(hit)} /><Kpi label="VaR 95%" value={frac(r.var95, 1, true)} sub={`CVaR ${frac(r.cvar95, 1, true)}`} /></Kpis>
    <div className="g-wide"><Box title="Valore nel tempo"><Fan r={r} height={300} bandsOnly target={want} /></Box><Box title="Valore finale"><Histogram r={r} height={262} marks={[{ at: r.finals[3], name: 'Mediana', color: '#10243a' }, { at: want, name: 'Obiettivo', color: INK.gold }]} /><p className="hint">La prima e l’ultima barra raccolgono anche i percorsi più estremi. Percorso peggiore {eurM(r.worst)}. Drawdown mediano {frac(-r.ddMedian)}; uno su venti oltre {frac(-r.dd95, 0)}.</p></Box></div>
    <Params original={mcSame} rows={[['Modello', MODEL[c.mcMethod]], ...(c.mcMethod === 't' ? [['Gradi di libertà', String(f.df)] as [string, Cell]] : c.mcMethod === 'bootstrap' ? [['Blocco', `${f.block} settimane`] as [string, Cell], ['Media riportata alle attese', yn(c.recentre)] as [string, Cell]] : []), ['Percorsi', it(f.sims)], ['Orizzonte', `${years(f.years)}, passi settimanali`], ['Seme', String(f.seed)], ['Versamento mensile', eur(f.monthly)], ['Ribilanciamento', c.mcReb === 'quarterly' ? 'trimestrale' : 'mai'], ['Costi', `${num(p.slippage, 0)} pb per scambio, ${pct(p.fee, 2)} l’anno`]]} /></> });
  out.push({ section: 'Monte Carlo', title: 'Monte Carlo: modelli e orizzonti a confronto', lede: 'La distanza tra i modelli dice quanto il risultato dipende dalle ipotesi.', body: <>
    <Box title={`Stesso portafoglio, stesso seme, ${it(f.sims)} percorsi`}><T n={1} head={['Modello', 'Anni', 'P5', 'Mediana', 'Media', 'P95', 'CVaR 95%', 'Perdita', 'Drawdown mediano', 'Drawdown oltre 20%']} rows={cases.map((q, i) => [MODEL[METHODS[Math.floor(i / YEARS.length)].id], num(q.input.years, 0), rel(q, q.finals[0]), rel(q, q.finals[3]), rel(q, q.mean), rel(q, q.finals[6]), frac(q.cvar95, 1, true), frac(q.probLoss, 0), frac(-q.ddMedian), frac(q.probDD20, 0)])} /></Box>
    <div className="g-2 even"><Box title="Pubblicato nel report"><T head={['Modello', 'Anni', 'P5', 'Mediana', 'P95', 'CVaR 95%', 'Perdita']} rows={PUBLISHED_MC.map((x) => [x.model, x.years, pct(x.p5, 1, true), pct(x.median, 1, true), pct(x.p95, 1, true), pct(x.cvar, 1, true), pct(x.loss, 0)])} /><p className="hint">Il bootstrap del report usa i rendimenti passati; qui la media è riportata alle attese, per non proiettare il senno di poi.</p></Box>
      <Box title="Che cosa mostra"><Points list={['Su più anni Student-t e normale tendono a coincidere: sommando molte settimane indipendenti, le code grasse si diluiscono. È un limite del modello, non una rassicurazione.', `Il bootstrap conserva le sequenze vere di ${f.block} settimane, ma può ripescare solo ciò che è già accaduto.`, `La media attesa è trattata come certa: l’incertezza reale è più ampia di queste bande.${low ? ` Se il rendimento atteso fosse ${frac(low.ret)} invece di ${frac(a.ret)}, si perderebbe ${the('nel', frac(low.loss, 0))} dei casi.` : ''}`, ...(nu ? [`La Student-t usa ${f.df} gradi di libertà. Le settimane osservate ne suggeriscono circa ${nu}: ${f.df < nu ? 'l’ipotesi è la più prudente delle due' : f.df > nu ? 'l’ipotesi è la meno prudente delle due' : 'l’ipotesi coincide'}.`] : [])]} /></Box></div></> });

  /* Stress */
  const real = crises(p, a.w, cost, c.weeks), was = p.reweighted ? crises(p, ORIGINAL_VEC, cost, c.weeks) : [];
  const absent = [...new Set(real.flatMap((x) => x.r.absent))];
  if (real.length) out.push({ section: 'Stress test', title: 'Stress test: crisi reali', lede: thesis('stress'), body: <>
    <Box title={`Dal massimo al minimo di ${bench}, poi con e senza ribilanciamento`}><T className="many" n={2} head={['Crisi', 'Periodo', p.reweighted ? 'Attuale' : 'Portafoglio', ...(p.reweighted ? ['Originale'] : []), bench, 'Caduta propria', ...(p.own ? [] : ['Report']), 'Per recuperare', 'Settimane dopo', 'Senza ribilanciare', 'Ribilanciando', 'Differenza']} rows={real.map(({ c: x, r: q }, i) => { const e = EPISODES.find((y) => y.id === x.id), d = q.rebalanced - q.hold; return [x.name + (q.absent.length ? ' *' : ''), `${day(q.start)} – ${day(q.end)}`, frac(q.loss, 1, true), ...(p.reweighted ? [frac(was[i].r.loss, 1, true)] : []), frac(q.bench, 1, true), frac(ownFall(M!, x, a.w)?.loss, 1, true), ...(p.own ? [] : [e ? pct(e.portfolio, 1, true) : '–']), q.loss < 0 ? frac(recovery(-q.loss), 1, true) : '–', q.weeksAfter, frac(q.hold, 1, true), frac(q.rebalanced, 1, true), signed(d, points(d, 2))]; })} />
      <p className="hint">{absent.length > 0 && `* ${absent.map((id) => HOLDING[id].name).join(', ')} non era quotata: esclusa, gli altri pesi salgono in proporzione. `}{!p.own && 'La colonna Report usa finestre proprie, non pubblicate: i valori non sono direttamente confrontabili. '}«Caduta propria»: la peggiore del portafoglio sulle proprie date, dentro lo stesso periodo. Ribilanciare esattamente al minimo è possibile solo a posteriori.</p></Box>
    <div className="g-3">{real.slice(0, 5).map(({ c: x, r: q }) => <Box key={x.id} title={x.name}><Lines label={x.name} height={105} yWidth={34} data={q.path.map((y) => ({ x: y.date, p: y.rebalanced * 100, w: y.bench * 100 }))} series={[{ key: 'p', name: 'Portafoglio', color: INK.navy }, { key: 'w', name: bench, color: INK.bench }]} xFmt={(d) => (q.path.length > 20 ? month(String(d)) : new Date(String(d)).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }))} fmt={(v) => num(v, 0)} /></Box>)}
      <Params original={c.weeks === CONTROLS.weeks && p.slippage === 10 && !p.reweighted} rows={[['Settimane dopo il minimo', c.weeks], ['Costo di scambio', `${num(p.slippage, 0)} pb`], ['Pesi', p.reweighted ? 'modificati' : 'originali'], ['Grafici', '100 al massimo precedente, ribilanciato al minimo']]} /></div></> });
  const custom = !SCENARIOS.some((s) => s.name === p.shockName);
  const list = [...(custom ? [{ id: 'custom', name: p.shockName, shock: p.shock }] : []), ...SCENARIOS];
  out.push({ section: 'Stress test', title: 'Stress test: shock ipotetici', lede: 'Dieci shock illustrativi in cifre tonde: ipotesi di lavoro, non previsioni.', body: <>
    <Box title="Perdita, contributo per pilastro e recupero"><T head={['Scenario', 'Perdita', ...heads, 'Per recuperare', 'Senza ribilanciare', 'Ribilanciando']} rows={list.map((s) => { const q = instrumentMoves(s.shock), v = HOLDINGS.map((x) => q[x.id]), b = rebound(a.w, v, c.back / 100, cost); return [s.name === p.shockName ? <b>{s.name}</b> : s.name, frac(b.loss, 1, true), ...byPillar(v.map((y, i) => y * a.w[i])).map((x) => frac(x, 1, true)), b.loss < 0 ? frac(recovery(-b.loss), 1, true) : '–', frac(b.hold, 1, true), frac(b.rebalanced, 1, true)]; })} /><p className="hint">In grassetto lo scenario attivo. Le ultime due colonne ipotizzano che ogni prezzo recuperi il {c.back}% del proprio movimento: per questo ribilanciare conviene sempre, il che nella realtà non è garantito.</p></Box>
    <Params original={p.shockName === SCENARIOS[0].name && c.back === CONTROLS.back} rows={[['Scenario attivo', p.shockName], ...(p.factors ? FACTORS.filter((x) => p.factors![x.id]).map((x) => [x.label, `${num(p.factors![x.id], p.factors![x.id] % 1 ? 1 : 0)} ${x.unit.replace(/[()]/g, '').split(',')[0]}`] as [string, Cell]) : []), ...BUCKETS.map((b) => [b.label, pct(p.shock.buckets[b.id], p.shock.buckets[b.id] % 1 ? 1 : 0, true)] as [string, Cell]), ['EUR/USD', pct(p.shock.eurusd, 0, true)]]} /></> });
  const chosen = real.find((x) => x.c.id === c.crisis) ?? real[0];
  if (chosen) {
    const at = (x: typeof chosen) => a.w.map((y) => y / (1 - x.r.absentWeight)), steps = lossSteps(at(chosen), chosen.r.moves);
    /** The holdings that weighed most on one side, with their contribution. */
    const most = (x: typeof chosen, side: 1 | -1) => at(x).map((y, i) => ({ i, v: y * (x.r.moves[i] ?? 0) })).filter((y) => y.v * side > 5e-4).sort((y, z) => (z.v - y.v) * side).slice(0, 3).map((y) => `${shortName(HOLDINGS[y.i].id)} ${frac(y.v, 1, true)}`).join(', ') || 'nessuno';
    out.push({ section: 'Stress test', title: 'Stress test: da dove vengono le perdite', lede: 'Contributi alla perdita, cioè peso per variazione del prezzo: insieme fanno il risultato del portafoglio.', body: <div className="g-2 even">
      <Box title={`${chosen.c.name}, ${day(chosen.r.start)} – ${day(chosen.r.end)}`}><Waterfall steps={steps} open={steps[0].id} total={chosen.r.loss} totalName="Portafoglio" fmt={(x) => frac(x, 1, true)} /><p className="hint">Ogni barra parte dove finisce la precedente. Il pilastro che pesa di più è aperto: accanto a ogni strumento, la variazione del suo prezzo.</p></Box>
      <div className="stack"><Box title="Contributo di ogni pilastro"><T head={['Crisi', ...PILLARS.map((x) => <><Swatch color={x.color} />{{ real: 'Reale', defensive: 'Difensivi', ai: 'AI', pqs: 'PQS', income: 'Reddito' }[x.id]}</>), 'Totale']} rows={real.map((x) => [x.c.name, ...byPillar(at(x).map((y, i) => y * (x.r.moves[i] ?? 0))).map((y) => frac(y, 1, true)), <b>{frac(x.r.loss, 1, true)}</b>])} /></Box>
        <Box title="Chi ha pesato e chi ha protetto"><T n={3} className="wrap" head={['Crisi', 'Hanno pesato di più', 'Hanno protetto di più']} rows={real.map((x) => [x.c.name, most(x, -1), most(x, 1)])} /></Box></div></div> });
  }

  /* Black Swan */
  const wk = tails(p, a.w), one = rarity;
  if (wk) { const s = wk.s, n = wk.n, exp = n * tailProbability(-c.z, 'normal'), fat = n * tailProbability(-c.z, 't5'), k = s.beyond(c.z);
    let term = Math.exp(-exp), below = 0; for (let j = 0; j < k; j++) { below += term; term *= exp / (j + 1); }
    out.push({ section: 'Black Swan', title: 'Black Swan: le code osservate', lede: thesis('swan'), body: <>
      <Kpis><Kpi label="Settimana peggiore" value={frac(s.worst, 1, true)} sub={`${day(wk.weeks[0].date)}, ${num(Math.abs(wk.weeks[0].z), 1)} deviazioni standard`} /><Kpi label={`Oltre ${num(c.z, 1)} dev. std., osservate`} value={it(k)} sub={`su ${it(n)} settimane`} /><Kpi label="Attese dai modelli" value={`${num(exp, exp < 1 ? 2 : 1)} / ${num(fat, fat < 1 ? 2 : 1)}`} sub="curva a campana / Student-t" /><Kpi label="Vederle per caso" value={frac(1 - below, 1)} sub="se la curva fosse a campana" /><Kpi label="Curtosi in eccesso" value={num(s.excess, 1)} sub={s.nu < 30 ? `circa ${s.nu} gradi di libertà` : 'nessuna coda grassa'} /><Kpi label="Asimmetria" value={num(s.skew, 2)} sub={s.skew < 0 ? 'cadute più brusche' : 'rialzi più bruschi'} /></Kpis>
      <div className="g-wide"><Box title="Probabilità di una settimana peggiore di x deviazioni standard"><Lines numericX height={384} yWidth={96} label="Code osservate e modelli" data={wk.curve} series={[{ key: 'n', name: 'Curva a campana', color: INK.grey }, { key: 't', name: 'Student-t, 5 gradi di libertà', color: INK.gold }, { key: 'o', name: 'Osservato', color: INK.navy }]} fmt={(v) => one(10 ** v)} xFmt={(x) => num(Number(x), Number(x) % 1 ? 1 : 0)} /></Box>
        <div className="stack"><Box title="Le cinque settimane peggiori"><T head={['Settimana al', 'Portafoglio', 'Deviazioni standard', bench]} rows={wk.weeks.slice(0, 5).map((y) => [day(y.date), frac(y.v, 1, true), num(y.z, 1), y.b === null ? '–' : frac(y.b, 1, true)])} /></Box><Box title="100 € senza le settimane estreme"><T head={['Settimane tolte', 'Le migliori', 'Le peggiori']} rows={[0, 5, 10, 20].map((q) => [q, eur(wk.out.best[q] * 100), eur(wk.out.worst[q] * 100)])} /></Box><p className="note">La linea osservata si ferma dove finiscono i dati. {it(n)} settimane sono poche per le code: una sola spiega {the('il', frac(s.dominance, 0))} della curtosi.</p></div></div></> }); }
  out.push({ section: 'Black Swan', title: 'Black Swan: quanto è raro lo shock ipotizzato', lede: 'Da un evento ai pilastri, fino ai singoli strumenti: lo spessore è il denaro perso.', body: <section className="panel on-dark flusso"><SwanFlow p={p} a={a} /></section> });
  const ratio = (l: number) => outcome(a.ret, a.risk.vol, 'crisis').below(l) / outcome(a.ret, a.risk.vol, 't5').below(l);
  out.push({ section: 'Black Swan', title: 'Black Swan: mille anni simulati', lede: 'Ogni punto è un anno possibile, se una crisi durasse tutto l’anno: in oro quelli oltre la soglia.', body: <><section className="panel on-dark anni"><YearsField fixed mu={a.ret} vol={a.risk.vol} capital={p.capital} /></section><div className="g-wide" style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)" }}><Box title="Quanto spesso capita un anno così, secondo le formule esatte"><T className="dense" head={LOSS_YEARS_HEAD} rows={lossYears(a.ret, a.risk.vol, p.capital).map((x) => x.cells)} /></Box><p className="note"><b>Mille anni non bastano.</b> Oltre il 30% i punti sono troppo pochi per distinguere i modelli. Se le settimane cattive si trascinano, una perdita così è {num(ratio(-0.3), 1)} volte più probabile che con settimane indipendenti. È il problema di Taleb: gli eventi che contano di più sono quelli su cui i dati dicono di meno.</p></div></> });
  const put = hedge(c, a.ret, a.risk.vol);
  out.push({ section: 'Black Swan', title: 'Black Swan: un esperimento con le put', lede: 'Una perdita piccola e certa in cambio di un limite alla perdita enorme. Il portafoglio non contiene opzioni.', body: <>
    <Kpis><Kpi label="Premio annuo" value={frac(put.cost, 2)} sub={eur(put.cost * p.capital)} /><Kpi label="Anno medio" value={frac(put.with.mean, 1, true)} sub={`senza la put ${frac(put.without.mean, 1, true)}`} /><Kpi label="CVaR 99%, 1 anno" value={frac(put.with.cvar99, 1, true)} sub={`senza la put ${frac(put.without.cvar99, 1, true)}`} /><Kpi label="La put conviene sotto" value={frac(put.even, 1, true)} sub="rendimento annuo del portafoglio" /></Kpis>
    <div className="g-wide">
      <Box title="Rendimento annuo con e senza la put"><Lines numericX height={410} label="Con e senza la put" data={Array.from({ length: 41 }, (_, j) => { const x = -60 + j * 2.5; return { x, a: x, b: put.f(x / 100) * 100 }; })} series={[{ key: 'a', name: 'Senza la put', color: INK.grey }, { key: 'b', name: 'Con la put', color: INK.navy }]} fmt={(v) => pct(v, 0)} xFmt={(x) => pct(Number(x), Number(x) % 1 ? 1 : 0, true)} /></Box>
      <div className="stack"><Params original={(['cover', 'strike', 'iv', 'rate'] as const).every((k) => c[k] === CONTROLS[k])} rows={[['Copertura', `${c.cover}%`], ['Strike', `${c.strike}%`], ['Volatilità implicita', `${c.iv}%, ipotesi`], ['Tasso', `${pct(c.rate, c.rate % 1 ? 2 : 0)}, ipotesi`]]} />
        <Box title="Esempi"><T head={['Anno', 'Senza la put', 'Con la put']} rows={[-0.6, -0.4, -0.2, 0, a.ret, 0.2].map((x) => [x === a.ret ? 'Atteso' : x === 0 ? 'Fermo' : x < 0 ? 'Caduta' : 'Rialzo', frac(x, 1, true), frac(put.f(x), 1, true)])} /></Box>
        <p className="note">Il prezzo viene da Black-Scholes, che presume proprio la curva a campana criticata qui: una put vera, così lontana dal prezzo, costerebbe di solito di più. {c.cover > 100 ? 'Oltre il 100% di copertura non è più una protezione, ma una scommessa a leva su un crollo.' : 'Oltre il 100% di copertura diventerebbe una scommessa a leva su un crollo, non una protezione.'}</p></div></div></> });

  /* Taleb, comparison, method, data */
  out.push({ section: 'Lettura critica', title: 'I modelli davanti alle code grasse', lede: 'Ogni strumento di questo dossier vale entro un’ipotesi: qui è scritta accanto a ciò che le sfugge.', body: <>
    <Box title="Che cosa presume, che cosa non vede, come lo si mostra"><T n={4} className="wrap" head={['Strumento', 'Presume', 'Che cosa gli sfugge', 'Come lo mostra il dossier']} rows={[
      ['Covarianza e volatilità', 'Che il passato recente descriva il rischio futuro', 'Con code grasse la varianza stimata è instabile e dipende da poche osservazioni', wk ? `Una sola settimana pesa ${the('il', frac(wk.s.dominance, 0))} del quarto momento` : 'Shock di correlazione'],
      ['Black-Litterman', 'Media e varianza bastano; la fiducia nelle view è misurabile', 'Gli errori sulla media passano nei pesi; un evento mai visto non entra in nessuna view', 'Undici casi con una sola ipotesi cambiata'],
      ['Monte Carlo', 'Settimane indipendenti, media e volatilità costanti', 'Crisi che si alimentano da sole, salti e cambi di regime', 'Tre modelli e tre orizzonti; bootstrap di settimane vere'],
      ['VaR e CVaR', 'Una forma nota della distribuzione', 'Il VaR tace su quanto si perde oltre la soglia; il CVaR dipende da pochi casi estremi', 'CVaR accanto a ogni VaR; percorso peggiore dichiarato'],
      ['Stress test', 'Che gli scenari scelti siano quelli giusti', 'Un evento che si può elencare prima è, per Taleb, al massimo un cigno grigio', 'Crisi reali e ipotetiche; la rarità calcolata è un esercizio, non una probabilità'],
      ['Protezione con put', 'Prezzi Black-Scholes e un venditore che paga', 'Costo vero più alto e rischio di controparte', 'Volatilità implicita dichiarata come ipotesi'],
    ]} /></Box>
    <div className="g-2 even"><Box title="Il portafoglio riletto con Taleb"><Points list={[<>Non è un bilanciere: tiene {the('il', pct(classWeight(p.weights, 'Equity'), 0))} in azioni e solo {the('il', pct(pillarWeight(p.weights, 'income'), 0))} in reddito e liquidità. In un crollo vero perde molto.</>, 'I limiti per titolo e per tema riducono la fragilità a un singolo errore, non a una caduta di tutto il mercato.', 'Nessuna posizione guadagna per costruzione dal disordine. Comprare put non basterebbe a renderlo antifragile: il premio si paga ogni anno, il crollo può non arrivare.']} /></Box>
      <Box title="Che cosa si può concludere"><Points list={['I numeri servono a confrontare scelte sotto le stesse ipotesi, non a prevedere.', 'Conta più la perdita che si riesce a sopportare della probabilità che le si assegna.', 'Dove i modelli non concordano, la differenza è l’informazione utile.']} /></Box></div></> });
  const setups: { name: string; setup: Setup }[] = [{ name: 'Originale', setup: { weights: ORIGINAL_WEIGHTS, capital: CAPITAL, volOverrides: {}, muOverrides: {} } }, ...(p.modified || p.edited ? [{ name: 'Attuale', setup: p as Setup }] : []), ...p.scenarios.slice(-4).map((s) => ({ name: s.name, setup: s as Setup }))];
  if (setups.length > 1) {
    const ground = { imported: p.imported, market: M, shock: p.shock, cost }, got = setups.map((x) => ({ ...x, m: measure(x.setup, ground) }));
    out.push({ section: 'Confronto', title: 'Configurazioni a confronto', lede: 'Stessa base di rischio, stessi prezzi, stesso shock: le differenze dipendono solo dai portafogli.', body: <Box title="Originale, attuale e configurazioni salvate"><T className="dense many" head={['Misura', ...got.map((x) => x.name)]} rows={[...measures(p.shockName).flatMap((g) => g.rows.map((q) => [q.color ? <><Swatch color={q.color} />Rischio da {q.label}</> : q.label, ...got.map((x) => { const v = 'error' in x.m ? null : q.of(x.m); return v === null ? '–' : q.show(v); })])), ['Limiti del mandato superati', ...got.map((x) => ('error' in x.m ? '–' : it(x.m.limits.filter((l) => !l.ok).length)))]]} /></Box> });
  }
  const mm = p.basis === 'market' && p.imported && 'minEigen' in p.imported ? p.imported : null;
  out.push({ section: 'Metodologia', title: 'Metodologia e ipotesi', lede: 'Tutto ciò che serve per rifare i conti.', body: <div className="g-2 even">
    <div className="stack"><Box title="Formule"><dl className="defs"><dt>Rendimenti</dt><dd>semplici, settimanali, in euro; dividendi inclusi</dd><dt>Covarianza</dt><dd>{p.basis === 'market' ? COV_NAME[p.cov] : 'calibrata sul report'}, × 52{mm ? `; shrinkage delle correlazioni ${frac(mm.shrinkage)}, autovalore minimo ${num(mm.minEigen, 3)}` : ''}</dd><dt>Quota di rischio</dt><dd>wᵢ(Σw)ᵢ ÷ wᵀΣw</dd><dt>Sharpe</dt><dd>(rendimento medio − tasso) ÷ volatilità; tasso {pct(PUBLISHED.riskFree)} atteso, {pct(PUBLISHED.riskFreeHistorical)} storico</dd><dt>VaR stimato</dt><dd>una settimana: zσ√t − μt; un anno: 52 settimane indipendenti e composte, normali o Student-t a 5 gradi di libertà</dd><dt>Black-Litterman</dt><dd>Ω = diag[(1 − c) ÷ c · τ₀pΣpᵀ], τ₀ = 0,05<br />pesi da max wᵀμ − (δ ÷ 2)wᵀΣw</dd><dt>Monte Carlo</dt><dd>rₜ = m + Lz√((ν − 2) ÷ χ²ᵥ), LLᵀ = Σ ÷ 52, m = (1 + μ)^(1/52) − 1</dd><dt>Bootstrap</dt><dd>blocchi circolari di settimane consecutive</dd><dt>Rotazione</dt><dd>metà della somma di acquisti e vendite; il costo si applica a entrambi</dd></dl></Box>
      {mm && <Box title="Report e prezzi a confronto"><Published p={p} /></Box>}</div>
    <Box title="Ipotesi dichiarate"><ol className="points"><li>Il rendimento atteso dell’{pct(PUBLISHED.expectedReturn)} viene dal report; quelli dei singoli strumenti sono impliciti nei pesi.</li><li>Il prior di Black-Litterman è ricostruito, perché il report non lo pubblica.</li><li>Volatilità e correlazioni sono costanti dentro ogni simulazione.</li><li>Nelle simulazioni la media è trattata come nota: il suo errore di stima non è incluso.</li><li>Il costo di {num(p.slippage, 0)} punti base per scambio e la commissione {the('del', pct(p.fee, 2))} sono ipotesi. Imposte escluse.</li><li>{p.own ? 'I prezzi importati sono presi come sono: valuta e dividendi dipendono dal file.' : 'Il cambio è quello di riferimento BCE; le borse chiudono a ore diverse, effetto attenuato dalla frequenza settimanale.'}</li><li>Il bilancio storico applica i pesi di oggi al passato: contiene il senno di poi.</li><li>Gli shock ipotetici sono cifre tonde scelte per la piattaforma, non stime.</li><li>I drawdown sono misurati su chiusure settimanali e sottostimano quelli giornalieri.</li><li>Le simulazioni sono riproducibili: stessi dati e stesso seme ({f.seed}), stesso risultato.</li></ol></Box></div> });
  if (M && P) {
    const src = [...HOLDINGS.map((x) => ({ id: x.id, name: x.name, color: PILLAR[x.pillar].color })), { id: 'benchmark', name: 'MSCI World (confronto)', color: INK.bench }], proxies = [...new Set(Object.values(M.meta).flatMap((y) => (y.proxy ? [y.proxy] : [])))];
    out.push({ section: 'Dati', title: 'Dati e provenienza', lede: `${M.source}; ${M.fxSource.charAt(0).toLowerCase() + M.fxSource.slice(1)}. Aggiornati al ${day(M.asOf)}, ${p.own ? 'importati' : 'scaricati'} il ${day(M.generatedAt)}.`, body: <Box title="Serie usate"><T n={5} className="dense" head={['Strumento', p.own ? 'Colonna' : 'Ticker', 'Denominazione della fonte', 'Valuta', 'Prima settimana', 'Settimane']} rows={src.map((x) => { const y = M.meta[x.id]; return [<><Swatch color={x.color} />{x.name}{y?.proxy ? ' †' : ''}</>, y ? (p.own ? x.id : y.ticker) : 'assente', y?.name ?? '–', y?.currency ?? '–', y ? day(y.first) : '–', it(M.series[x.id]?.filter((v) => v !== null).length ?? 0)]; })} />{proxies.length > 0 && <p className="hint">† Sostituto dichiarato. {proxies.join('. ')}.</p>}</Box> });
  }
  out.push({ section: 'Fonti', title: 'Registro, bibliografia e avvertenza', body: <div className="g-2 even">
    <Box title="Bibliografia"><ol className="biblio"><li>Black F., Litterman R. (1992). Global Portfolio Optimization. <i>Financial Analysts Journal</i>, 48(5), 28–43.</li><li>Black F., Scholes M. (1973). The Pricing of Options and Corporate Liabilities. <i>Journal of Political Economy</i>, 81(3), 637–654.</li><li>Forbes K. J., Rigobon R. (2002). No Contagion, Only Interdependence. <i>Journal of Finance</i>, 57(5), 2223–2261.</li><li>Idzorek T. (2005). <i>A Step-by-Step Guide to the Black-Litterman Model</i>. Ibbotson Associates.</li><li>Ledoit O., Wolf M. (2004). A Well-Conditioned Estimator for Large-Dimensional Covariance Matrices. <i>Journal of Multivariate Analysis</i>, 88(2), 365–411.</li><li>Politis D. N., Romano J. P. (1992). A Circular Block-Resampling Procedure for Stationary Data. In <i>Exploring the Limits of Bootstrap</i>, Wiley.</li><li>Rockafellar R. T., Uryasev S. (2000). Optimization of Conditional Value-at-Risk. <i>Journal of Risk</i>, 2(3), 21–41.</li><li>Taleb N. N. (2007). <i>The Black Swan</i>. Random House.</li><li>Taleb N. N. (2012). <i>Antifragile</i>. Random House.</li><li>Taleb N. N. (2020). <i>Statistical Consequences of Fat Tails</i>. STEM Academic Press.</li><li><i>Resilient Growth</i>, presentazione e report interattivo del team, dicembre 2026.</li></ol></Box>
    <div className="stack">{M && <Box title="Avvisi sulla qualità dei dati"><ul className="points small">{M.log.filter((l) => l.level !== 'info').slice(0, 8).map((l, i) => <li key={i}>{HOLDING[l.id]?.name ?? l.id}: {itText(l.msg).replace(/\.$/, '')}.</li>)}{notes.map((x) => <li key={x}>{x}</li>)}<li>{M.log.filter((l) => l.level === 'info').length} note informative su giorni senza prezzo, esclusi e mai riempiti.</li></ul></Box>}
      <Box title="Verificare e riprodurre"><p>Covarianza, contributi al rischio, VaR, storia, Black-Litterman, crisi reali, put e medie simulate sono ricalcolati sui prezzi inclusi con un secondo programma, in un altro linguaggio e con altre librerie: i risultati coincidono entro le tolleranze dei test.</p><dl className="defs mt-2"><dt>Prezzi</dt><dd><code>npm run data</code></dd><dt>Secondo calcolo</dt><dd><code>npm run validate</code></dd><dt>Test</dt><dd><code>npm test</code></dd><dt>Pagina e PDF</dt><dd><code>npm run build:giuria</code>, <code>npm run pdf</code></dd></dl></Box>
      <Box title="Avvertenza"><p>{DISCLAIMER} I risultati sono stime e simulazioni: non sono previsioni, né un invito a comprare o vendere. I rendimenti passati non garantiscono quelli futuri.</p></Box></div></div> });
  return out;
}
