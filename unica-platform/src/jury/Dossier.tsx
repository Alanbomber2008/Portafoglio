import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { drawdowns, summary, toReturns } from '../analytics/series';
import { Bars, Donut, Fan, Histogram, INK, Lines, Still } from '../charts/charts';
import { Heatmap } from '../charts/special';
import { SwanFlow } from '../charts/SwanFlow';
import { YearsField } from '../charts/YearsField';
import { Notice, Swatch } from '../components/ui';
import { MARKET } from '../data/market';
import { EPISODES, HOLDING, HOLDINGS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED, PUBLISHED_MC, VIEWS } from '../data/portfolio';
import { omega, PUBLISHED_VIEWS, VIEW_ROWS, type ViewSet } from '../engine/bl';
import { BL_DEFAULT, blProblem, blSetup, blStats, blUntouched, type BlInput } from '../engine/blRun';
import { dot } from '../engine/linalg';
import { backtest, COV_NAME, CRISES, marketModel, PANEL, rebound, replay, rollingCorrelation, shape, WEEKS } from '../engine/market';
import { buildModel, ORIGINAL_VEC, type RiskModel } from '../engine/model';
import { checkLimits, classWeight, pillarWeight, type Analysis } from '../engine/portfolio';
import { decompose, meanCorrelation, stressCorrelation, tailProbability } from '../engine/risk';
import { BUCKETS, instrumentMoves, SCENARIOS } from '../engine/stress';
import { protectedReturn, putPrice, recovery, shortName } from '../engine/swan';
import { covFrom } from '../engine/linalg';
import { optimise } from '../optimization/optimizer';
import { CLASS_NAME, pillarRisk, pillarSlices } from '../pages/shared';
import type { McMethod, MvResult } from '../simulations/multivariate';
import { day, eur, eurM, frac, it, itText, num, pct } from '../utils/format';
import type { Portfolio } from '../utils/store';
import { useTask } from '../utils/useTask';
import { Kpi, Kpis } from './kit';
import { month } from './Rischio';
import { SLIDES } from './routes';
import { mcInput, useControls, type Controls } from './shared';

const DISCLAIMER = 'Progetto didattico, non consulenza finanziaria.';
const MODEL: Record<McMethod, string> = { t: 'Student-t', normal: 'Normale', bootstrap: 'Bootstrap a blocchi' };
const thesis = (id: string) => SLIDES.find((s) => s.id === id)!.thesis;
const yn = (b: boolean) => (b ? 'sì' : 'no');
const pp = (n: number, d = 1) => pct(n * 100, d, true).replace('%', ' p.p.');

type Cell = ReactNode;
/** `n` marks how many leading columns are text; the others are right-aligned figures. */
const T = ({ head, rows, n = 1, foot, className = '' }: { head: Cell[]; rows: Cell[][]; n?: number; foot?: Cell[]; className?: string }) => (
  <table className={`tbl ${className}`}><thead><tr>{head.map((h, i) => <th key={i} scope="col" className={i < n ? '' : 'num'}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, k) => <tr key={k}>{r.map((c, i) => <td key={i} className={i < n ? '' : 'num'}>{c}</td>)}</tr>)}</tbody>
    {foot && <tfoot><tr>{foot.map((c, i) => <td key={i} className={i < n ? '' : 'num'}>{c}</td>)}</tr></tfoot>}</table>
);
/** What the sliders were set to. On paper this replaces the controls. */
const Params = ({ rows, original }: { rows: [string, Cell][]; original: boolean }) => (
  <section className="params"><h3>Parametri usati <span>{original ? 'valori iniziali' : 'modificati nella pagina interattiva'}</span></h3><dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
);
const Box = ({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) => <section className={`panel ${className}`}><h3>{title}</h3>{children}</section>;
const Named = ({ i }: { i: number }) => <><Swatch color={PILLAR[HOLDINGS[i].pillar].color} />{HOLDINGS[i].name}</>;

interface Page { section: string; title: string; lede?: string; body: ReactNode }

const METHODS: McMethod[] = ['t', 'normal', 'bootstrap'], YEARS = [1, 3, 5];
/** Black-Litterman again with one choice changed at a time, always through the optimiser. */
function sensitivity(base: RiskModel) {
  const conf = (f: (c: number) => number): ViewSet => Object.fromEntries(Object.entries(PUBLISHED_VIEWS).map(([k, v]) => [k, { ...v, confidence: f(v.confidence) }]));
  const without = (id: string): ViewSet => ({ ...PUBLISHED_VIEWS, [id]: { ...PUBLISHED_VIEWS[id], on: false } });
  const cases: [string, Partial<BlInput>][] = [
    ['Impostazione del report', {}], ['Nessuna view, solo prior', { views: conf(() => 0) }], ['Fiducia dimezzata', { views: conf((c) => c / 2) }], ['Fiducia portata a metà strada verso 100%', { views: conf((c) => (c + 100) / 2) }],
    ['τ = 0,01', { tau: 0.01 }], ['τ = 0,25', { tau: 0.25 }], ['Senza la view post-quantistica', { views: without('pqs') }], ['Senza la view sull’oro', { views: without('gold') }],
    [`δ = ${num(PUBLISHED.delta, 1)}, come nel report`, { aversion: PUBLISHED.delta }], ['Prior di equilibrio equipesato', { prior: 'equal' }],
  ];
  return cases.map(([name, x]) => {
    const inp = { ...BL_DEFAULT, ...x }, s = blSetup(base, inp), r = optimise(blProblem(base, s.mu, true), { type: 'riskAversion', value: s.lambda }, 1);
    return r.ok ? { name, w: r.best.w, ...blStats(base, s.mu, r.best.w) } : null;
  }).filter((x) => x !== null);
}

function pages(p: Portfolio, a: Analysis, m: RiskModel, o: Analysis, c: Controls, mc: MvResult[], base: RiskModel, sens: ReturnType<typeof sensitivity>): Page[] {
  const cost = p.slippage / 1e4, real = p.basis === 'market' && !!MARKET && !!PANEL;
  const risk = pillarRisk(a), checks = checkLimits(p.weights, a.risk.vol), order = HOLDINGS.map((_, i) => i);
  const out: Page[] = [];

  /* Structure */
  out.push({ section: 'Struttura', title: 'Struttura del portafoglio', lede: checks.find((x) => x.id === 'stock')!.ok ? thesis('struttura') : 'Con questi pesi una singola azione supera il limite del 6%.', body: <>
    <Kpis><Kpi label="Capitale" value={eurM(p.capital, 1)} sub={`${HOLDINGS.filter((h) => p.weights[h.id] > 0).length} strumenti`} /><Kpi label="Rendimento atteso" value={frac(a.ret)} sub="12 mesi, dal report" /><Kpi label="Volatilità attesa" value={frac(a.risk.vol)} sub="annua" /><Kpi label="Sharpe atteso" value={num(a.sharpe)} sub={`tasso privo di rischio ${pct(PUBLISHED.riskFree)}`} /><Kpi label="Posizioni equivalenti" value={num(a.effective, 1)} sub="1 ÷ somma dei pesi al quadrato" /></Kpis>
    <div className="g-side">
      <Box title="Capitale per pilastro"><Donut data={pillarSlices(p.weights)} center={<span className="text-muted">Quota di<br />capitale</span>} /><ul className="legend">{pillarSlices(p.weights).map((s) => <li key={s.id}><Swatch color={s.color} />{s.name}<b>{pct(s.value)}</b></li>)}</ul></Box>
      <div className="stack">
        <Box title="Pilastri"><T n={2} head={['Pilastro', 'Contenuto', 'Capitale', 'Rischio', 'Originale']} rows={PILLARS.map((x, i) => [<><Swatch color={x.color} />{x.name}</>, x.tagline, pct(pillarWeight(p.weights, x.id)), pct(risk[i]), pct(x.weight)])} /></Box>
        <Box title="Limiti del mandato"><T head={['Limite', 'Valore', 'Esito']} rows={checks.map((x) => [x.label, x.detail, x.ok ? 'rispettato' : <b className="text-loss">superato</b>])} /></Box>
      </div>
    </div></> });
  out.push({ section: 'Struttura', title: 'I 24 strumenti', lede: 'Peso, rischio misurato e rendimento implicito di ogni posizione.', body: <Box title="Ordinati per peso"><T className="dense" n={3} head={['Strumento', 'Pilastro', 'Classe', 'Peso', 'Originale', 'Volatilità', 'Rend. atteso', 'Quota di rischio']}
    rows={order.slice().sort((x, y) => a.w[y] - a.w[x]).map((i) => [<Named i={i} />, PILLAR[HOLDINGS[i].pillar].name, CLASS_NAME[HOLDINGS[i].assetClass], frac(a.w[i]), pct(ORIGINAL_WEIGHTS[HOLDINGS[i].id]), frac(m.vols[i]), frac(m.mu[i]), frac(a.risk.share[i])])}
    foot={['Totale', '', '', frac(a.w.reduce((s, x) => s + x, 0)), '100,0%', frac(a.risk.vol), frac(a.ret), '100,0%']} /></Box> });

  /* Risk */
  const bt = PANEL && (() => {
    const v = backtest(PANEL.rets, a.w, 'quarterly', cost), b = PANEL.bench && PANEL.bench.reduce((s, r) => [...s, s[s.length - 1] * (1 + r)], [1]), rf = PUBLISHED.riskFreeHistorical / 100;
    const d = drawdowns(toReturns(v)).path, e = b && drawdowns(toReturns(b)).path;
    return { s: summary(toReturns(v), WEEKS, rf), b: PANEL.bench && summary(PANEL.bench, WEEKS, rf), value: PANEL.dates.map((x, i) => ({ x, n: v[i] * 100, w: b ? b[i] * 100 : null })), dd: PANEL.dates.map((x, i) => ({ x, n: d[i] * 100, w: e ? e[i] * 100 : null })) };
  })();
  const two = [{ key: 'n', name: 'Portafoglio', color: INK.navy }, { key: 'w', name: 'MSCI World', color: INK.gold }];
  out.push({ section: 'Rischio', title: 'Rendimento e rischio', lede: thesis('rischio'), body: <>
    <Kpis><Kpi label="Volatilità attesa" value={frac(a.risk.vol)} sub={bt ? `storica ${frac(bt.s.vol)}` : undefined} /><Kpi label="VaR 95%, 1 anno" value={frac(-a.var95)} sub={`CVaR ${frac(-a.cvar95)}, Student-t`} />{bt && <><Kpi label="Rendimento annuo, a posteriori" value={frac(bt.s.annual)} sub={bt.b ? `MSCI World ${frac(bt.b.annual)}` : undefined} /><Kpi label="Drawdown massimo" value={frac(bt.s.maxDD)} sub={bt.b ? `MSCI World ${frac(bt.b.maxDD)}` : undefined} /><Kpi label="VaR 95%, 1 settimana" value={frac(-bt.s.var95.var)} sub={`CVaR ${frac(-bt.s.var95.cvar)}, osservato`} /></>}</Kpis>
    <div className="g-2">
      {bt ? <div className="stack"><Box title="Valore di 100 investiti"><Lines label="Valore di 100 investiti" data={bt.value} series={two} xFmt={(x) => month(String(x))} fmt={(v) => num(v, 0)} height={196} /></Box><Box title="Distanza dal massimo"><Lines label="Drawdown" data={bt.dd} series={two} xFmt={(x) => month(String(x))} fmt={(v) => pct(v, 0)} height={130} /></Box></div> : <Notice tone="warn">Prezzi reali non presenti in questo file: la storia non è mostrata.</Notice>}
      <div className="stack"><Box title="Capitale e rischio per pilastro"><Bars label="Capitale e rischio" vertical height={250} labelWidth={150} data={PILLARS.map((x, i) => ({ name: x.name, c: pillarWeight(p.weights, x.id), r: risk[i] }))} series={[{ key: 'c', name: 'Capitale', color: INK.navy }, { key: 'r', name: 'Rischio', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></Box>
        <p className="note"><b>Attenzione al senno di poi.</b> Gli strumenti sono stati scelti conoscendo già i risultati: il rendimento storico è un limite massimo, non una previsione. Il drawdown usa chiusure settimanali, quindi le cadute interne alla settimana non si vedono.{bt && ` La finestra parte dal ${day(PANEL!.dates[0])}: il crollo COVID resta fuori ed è trattato negli stress test.`}</p></div>
    </div></> });

  /* Correlations */
  const eq = order.filter((i) => HOLDINGS[i].assetClass === 'Equity'), rest = order.filter((i) => HOLDINGS[i].assetClass !== 'Equity');
  const k = c.shock / 100, corr = stressCorrelation(m.corr, k), [pi, pj] = c.pair;
  const volAt = (q: number) => decompose(a.w, covFrom(stressCorrelation(m.corr, q), m.vols)).vol;
  const roll = PANEL && pi !== pj ? rollingCorrelation(PANEL.rets[pi], PANEL.rets[pj]).map((v, t) => ({ x: PANEL!.dates[t + 52], v })) : null;
  out.push({ section: 'Correlazioni', title: 'Correlazioni', lede: thesis('matrice'), body: <div className="g-heat">
    <Box title={k ? `Matrice con shock del ${c.shock}%` : 'Matrice dei 24 strumenti'} className="heat"><Heatmap labels={HOLDINGS.map((h) => shortName(h.id))} matrix={corr} /></Box>
    <div className="stack">
      <Params original={!c.shock && pi === 0 && pj === 1} rows={[['Covarianza', p.basis === 'market' ? COV_NAME[p.cov] : 'Calibrata sul report'], ['Shock verso 1', `${c.shock}%`], ['Coppia', `${shortName(HOLDINGS[pi].id)} e ${shortName(HOLDINGS[pj].id)}`]]} />
      <Box title="Quando le correlazioni salgono"><T head={['Shock verso 1', 'Correlazione media', 'Volatilità']} rows={[0, 0.25, 0.5, 0.75, 1].map((q) => [frac(q, 0), num(meanCorrelation(stressCorrelation(m.corr, q))), frac(volAt(q))])} /><p className="hint">Oggi: tra azioni {num(meanCorrelation(m.corr, eq))}, tra azioni e resto {num(eq.reduce((s, x) => s + rest.reduce((t, y) => t + m.corr[x][y], 0), 0) / (eq.length * rest.length))}.</p></Box>
      {roll && <Box title={`${shortName(HOLDINGS[pi].id)} e ${shortName(HOLDINGS[pj].id)}, ultime 52 settimane`}><Lines label="Correlazione mobile" data={roll} series={[{ key: 'v', name: 'Correlazione', color: INK.navy }]} fmt={(v) => num(v)} xFmt={(x) => month(String(x))} height={150} /></Box>}
    </div></div> });

  /* Black-Litterman */
  const inp: BlInput = { views: c.views, prior: c.prior, tau: c.tau, aversion: c.aversion, mandate: c.mandate }, same = blUntouched(inp), bl = blSetup(base, inp);
  const solved = same ? null : optimise(blProblem(base, bl.mu, c.mandate), { type: 'riskAversion', value: bl.lambda }, 1);
  const w = solved?.ok ? solved.best.w : ORIGINAL_VEC, st = blStats(base, bl.mu, w), om = omega(base.cov, c.views);
  const group = (id: string, v: number[]) => HOLDINGS.reduce((s, h, i) => s + (h.pillar === id ? v[i] : 0), 0) * 100;
  const avg = (id: string, v: number[]) => HOLDINGS.reduce((s, h, i) => s + (h.pillar === id ? v[i] * h.weight : 0), 0) / PILLAR[id as keyof typeof PILLAR].weight * 100;
  out.push({ section: 'Black-Litterman', title: 'Black-Litterman', lede: thesis('bl'), body: <>
    <Kpis><Kpi label="Rendimento a posteriori" value={frac(st.ret)} /><Kpi label="Volatilità" value={frac(st.vol)} /><Kpi label="Sharpe" value={num(st.sharpe)} /><Kpi label="Tracking error" value={frac(st.te)} sub="contro i pesi originali" /><Kpi label="Da scambiare" value={frac(st.traded)} sub={`costo ${eur(st.traded * p.capital * cost)}`} /></Kpis>
    <div className="g-2">
      <div className="stack">
        <Box title="View del team"><T className="dense" head={['View', 'Rendimento', 'Fiducia', '√Ω annua', 'Prior', 'Posterior']} rows={VIEWS.map((v) => { const x = c.views[v.id], row = VIEW_ROWS[v.id]; return row ? [v.label, x.on ? pct(x.q, 1, true) : 'spenta', x.on ? pct(x.confidence, 0) : '–', om[v.id] ? frac(Math.sqrt(om[v.id])) : '–', frac(dot(row, bl.prior), 1, true), frac(dot(row, bl.mu), 1, true)] : [v.label, pct(v.q, 1, true), pct(v.confidence, 0), 'non applicabile', '–', '–']; })} /><p className="hint">Due view del report riguardano strumenti non posseduti: non possono spostare i pesi. Le view relative sono contro le 19 azioni del portafoglio.</p></Box>
        <Params original={same} rows={[['Prior Π', c.prior === 'report' ? 'ricostruito dal report' : 'equilibrio equipesato'], ['τ', num(c.tau, 3)], ['δ', `${num(bl.lambda)} (${c.aversion === null ? 'implicita nei pesi' : 'scelta'})`], ['Limiti del mandato', yn(c.mandate)]]} />
      </div>
      <Box title="Rendimento atteso per pilastro"><Bars vertical label="Prior e posterior" labelWidth={150} height={300} data={PILLARS.map((x) => ({ name: x.name, a: avg(x.id, bl.prior), b: avg(x.id, bl.mu) }))} series={[{ key: 'a', name: 'Prior', color: INK.grey }, { key: 'b', name: 'Posterior', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /><p className="formula">μ = Π + τΣPᵀ(PτΣPᵀ + Ω)⁻¹(q − PΠ)</p></Box>
    </div></> });
  out.push({ section: 'Black-Litterman', title: 'Black-Litterman: che cosa succede se…', lede: 'Una scelta cambiata alla volta: qui la carta sostituisce i cursori.', body: <>
    <Box title="Pesi ottimali al variare delle ipotesi"><T head={['Caso', 'Rend.', 'Volatilità', 'Sharpe', 'Tracking error', 'Da scambiare', ...PILLARS.map((x) => <><Swatch color={x.color} />{x.name.replace('Post-Quantum Security', 'Post-Quantum').replace(' e coperture', '').replace(' e liquidità', '')}</>)]} rows={sens.map((s) => [s.name, frac(s.ret), frac(s.vol), num(s.sharpe), frac(s.te), frac(s.traded), ...PILLARS.map((x) => pct(group(x.id, s.w)))])} /></Box>
    <div className="g-2 even"><Box title="Come leggere la tabella"><ul className="points"><li>La prima riga passa dall’ottimizzatore: ritrova i pesi del report, quindi verifica che il motore sia coerente.</li><li>«Rend.» è quello previsto da ciascuna ipotesi: serve a confrontare i pesi, non a dire quale caso renderà di più.</li><li>Il tracking error misura quanto il nuovo portafoglio si allontana dall’originale.</li></ul></Box>
      <Box title="Limiti"><ul className="points"><li>Il prior del team non è pubblicato: è ricostruito perché le view portino all’{pct(PUBLISHED.expectedReturn)} del report. La riga di partenza è quindi coerente per costruzione, non una conferma indipendente.</li><li>La covarianza resta quella stimata: l’incertezza sulla media non viene aggiunta al rischio.</li></ul></Box></div></> });

  /* Monte Carlo */
  const r = mc[0], cases = mc.slice(1), f = c.mc, mcSame = c.mcMethod === 't' && f.years === 3 && f.sims === 5000 && !f.monthly && f.df === 5 && f.seed === 42 && c.mcReb === 'quarterly' && p.slippage === 10 && !p.fee;
  const rel = (q: MvResult, x: number) => frac((x - q.invested) / q.paidIn, 1, true);
  out.push({ section: 'Monte Carlo', title: 'Monte Carlo', lede: thesis('mc'), body: <>
    <Kpis><Kpi label="P5" value={eurM(r.finals[0])} sub={rel(r, r.finals[0])} /><Kpi label="Mediana, P50" value={eurM(r.finals[3])} sub={rel(r, r.finals[3])} /><Kpi label="P95" value={eurM(r.finals[6])} sub={rel(r, r.finals[6])} /><Kpi label="VaR 95%" value={frac(r.var95, 1, true)} sub={`CVaR ${frac(r.cvar95, 1, true)}, a ${num(f.years, f.years % 1 ? 2 : 0)} anni`} /><Kpi label="Drawdown mediano" value={frac(-r.ddMedian)} sub={`uno su venti oltre ${frac(-r.dd95, 0)}`} /><Kpi label="Rischio di perdita" value={frac(r.probLoss)} sub={`percorso peggiore ${eurM(r.worst)}`} /></Kpis>
    <div className="g-wide"><Box title="Valore nel tempo"><Fan r={r} height={300} /></Box><Box title="Valore finale"><Histogram r={r} height={280} /><p className="hint">Fuori dal grafico: lo 0,2% peggiore e l’1% migliore.</p></Box></div>
    <Params original={mcSame} rows={[['Modello', MODEL[c.mcMethod]], ...(c.mcMethod === 't' ? [['Gradi di libertà', String(f.df)] as [string, Cell]] : c.mcMethod === 'bootstrap' ? [['Blocco', `${f.block} settimane`] as [string, Cell], ['Media riportata alle attese', yn(c.recentre)] as [string, Cell]] : []), ['Percorsi', it(f.sims)], ['Orizzonte', `${num(f.years, f.years % 1 ? 2 : 0)} anni, passi settimanali`], ['Seme', String(f.seed)], ['Versamento mensile', eur(f.monthly)], ['Ribilanciamento', c.mcReb === 'quarterly' ? 'trimestrale' : 'mai'], ['Costi', `${num(p.slippage, 0)} pb per scambio, ${pct(p.fee, 2)} l’anno`]]} /></> });
  out.push({ section: 'Monte Carlo', title: 'Monte Carlo: modelli e orizzonti a confronto', lede: 'La distanza tra i modelli dice quanto il risultato dipende dalle ipotesi.', body: <>
    <Box title={`Stesso portafoglio, stesso seme, ${it(f.sims)} percorsi`}><T n={1} head={['Modello', 'Anni', 'P5', 'Mediana', 'P95', 'CVaR 95%', 'Perdita', 'Drawdown mediano', 'Drawdown oltre 20%']} rows={cases.map((q, i) => [MODEL[METHODS[Math.floor(i / 3)]], num(q.input.years, 0), rel(q, q.finals[0]), rel(q, q.finals[3]), rel(q, q.finals[6]), frac(q.cvar95, 1, true), frac(q.probLoss, 0), frac(-q.ddMedian), frac(q.probDD20, 0)])} /></Box>
    <div className="g-2 even"><Box title="Pubblicato nel report"><T head={['Modello', 'Anni', 'P5', 'Mediana', 'P95', 'CVaR 95%', 'Perdita']} rows={PUBLISHED_MC.map((x) => [x.model, x.years, pct(x.p5, 1, true), pct(x.median, 1, true), pct(x.p95, 1, true), pct(x.cvar, 1, true), pct(x.loss, 0)])} /><p className="hint">Il bootstrap del report usa i rendimenti passati; qui la media è riportata alle attese, per non proiettare il senno di poi.</p></Box>
      <Box title="Che cosa mostra"><ul className="points"><li>Su più anni Student-t e normale tendono a coincidere: sommando molte settimane indipendenti, le code grasse si diluiscono. È un limite del modello, non una rassicurazione.</li><li>Il bootstrap conserva le sequenze vere di {f.block} settimane, ma può ripescare solo ciò che è già accaduto.</li><li>La media attesa è trattata come certa: l’incertezza reale è più ampia di queste bande.</li></ul></Box></div></> });

  /* Stress */
  const now = MARKET ? CRISES.flatMap((x) => { const q = replay(MARKET!, x, a.w, cost, c.weeks); return q ? [{ x, q }] : []; }) : [];
  if (now.length) out.push({ section: 'Stress test', title: 'Stress test: crisi reali', lede: thesis('stress'), body: <>
    <Box title="Dal massimo al minimo di MSCI World, poi con e senza ribilanciamento"><T n={2} head={['Crisi', 'Periodo', 'Portafoglio', 'MSCI World', 'Report', 'Settimane dopo', 'Senza ribilanciare', 'Ribilanciando', 'Differenza']} rows={now.map(({ x, q }) => { const e = EPISODES.find((y) => y.id === x.id); return [x.name + (q.absent.length ? ' *' : ''), `${day(q.start)} – ${day(q.end)}`, frac(q.loss, 1, true), frac(q.bench, 1, true), e ? pct(e.portfolio, 1, true) : '–', q.weeksAfter, frac(q.hold, 1, true), frac(q.rebalanced, 1, true), pp(q.rebalanced - q.hold, 2)]; })} />
      <p className="hint">{now.some(({ q }) => q.absent.length) && `* ${[...new Set(now.flatMap(({ q }) => q.absent))].map((id) => HOLDING[id].name).join(', ')} non era quotata: esclusa, gli altri pesi salgono in proporzione. `}La colonna Report usa finestre proprie, non pubblicate: i valori non sono direttamente confrontabili.</p></Box>
    <div className="g-3">{now.slice(0, 5).map(({ x, q }) => <Box key={x.id} title={x.name}><Lines label={x.name} height={118} yWidth={34} data={q.path.map((y) => ({ x: y.date, p: y.rebalanced * 100, w: y.bench * 100 }))} series={[{ key: 'p', name: 'Portafoglio', color: INK.navy }, { key: 'w', name: 'MSCI World', color: INK.gold }]} xFmt={(d) => month(String(d))} fmt={(v) => num(v, 0)} /></Box>)}
      <Params original={c.weeks === 26 && p.slippage === 10} rows={[['Settimane dopo il minimo', c.weeks], ['Costo di scambio', `${num(p.slippage, 0)} pb`], ['Pesi', p.modified ? 'modificati' : 'originali'], ['Grafici', '100 al massimo precedente, ribilanciato al minimo']]} /></div></> });
  const mv = instrumentMoves(p.shock), custom = !SCENARIOS.some((s) => s.name === p.shockName);
  const rowsOf = (sh: typeof p.shock) => { const q = instrumentMoves(sh), v = HOLDINGS.map((h) => q[h.id]); return { v, b: rebound(a.w, v, c.back / 100, cost) }; };
  const list = [...(custom ? [{ id: 'custom', name: p.shockName, shock: p.shock }] : []), ...SCENARIOS];
  out.push({ section: 'Stress test', title: 'Stress test: shock ipotetici', lede: 'Dieci shock illustrativi in cifre tonde: ipotesi di lavoro, non previsioni.', body: <>
    <Box title="Perdita, contributo per pilastro e recupero"><T className="dense" head={['Scenario', 'Perdita', ...PILLARS.map((x) => <><Swatch color={x.color} />{x.name.replace('Post-Quantum Security', 'Post-Quantum').replace(' e coperture', '').replace(' e liquidità', '')}</>), 'Per recuperare', 'Senza ribil.', 'Ribilanciando']} rows={list.map((s) => { const { v, b } = rowsOf(s.shock); return [s.name === p.shockName ? <b>{s.name}</b> : s.name, frac(b.loss, 1, true), ...PILLARS.map((x) => pct(group(x.id, v.map((y, i) => y * a.w[i])), 1, true)), b.loss < 0 ? frac(recovery(-b.loss), 1, true) : '–', frac(b.hold, 1, true), frac(b.rebalanced, 1, true)]; })} /><p className="hint">In grassetto lo scenario attivo. Le ultime due colonne ipotizzano che ogni prezzo recuperi il {c.back}% del proprio movimento.</p></Box>
    <div className="g-side wide"><Params original={p.shockName === SCENARIOS[0].name && c.back === 50} rows={[['Scenario attivo', p.shockName], ...BUCKETS.map((b) => [b.label, pct(p.shock.buckets[b.id], p.shock.buckets[b.id] % 1 ? 1 : 0, true)] as [string, Cell]), ['EUR/USD', pct(p.shock.eurusd, 0, true)]]} />
      <Box title={`${p.shockName}: dove si perde`}><Bars label="Contributo per pilastro" vertical height={170} labelWidth={150} data={PILLARS.map((x) => ({ name: x.name, v: group(x.id, HOLDINGS.map((h, i) => mv[h.id] * a.w[i])), c: x.color }))} series={[{ key: 'v', name: 'Contributo', color: INK.navy }]} colorOf={(q) => String(q.c)} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></Box></div></> });

  /* Black Swan */
  const wk = PANEL && (() => { const x = PANEL.rets[0].map((_, t) => dot(a.w, PANEL!.rets.map((y) => y[t]))), s = shape(x), g = x.reduce((v, y) => v * (1 + y), 1); const up = [...x].sort((u, v) => v - u); const lack = (q: number) => g / up.slice(0, q).reduce((v, y) => v * (1 + y), 1) - 1; return { x, s, g, lack, low: x.map((v, t) => ({ v, d: PANEL!.dates[t + 1] })).sort((u, v) => u.v - v.v).slice(0, 5) }; })();
  const lg = (q: number) => (q > 0 ? Math.log10(q) : null), one = (q: number) => (q >= 0.1 ? frac(q, 0) : `1 su ${(1 / q) >= 1e6 ? `${it(Number((1 / q / 1e6).toPrecision(2)))} mln` : it(Number((1 / q).toPrecision(2)))}`);
  if (wk) { const n = wk.x.length, exp = n * tailProbability(-c.z, 'normal'), seen = wk.s.beyond(c.z);
    let term = Math.exp(-exp), below = 0; for (let j = 0; j < seen; j++) { below += term; term *= exp / (j + 1); }
    out.push({ section: 'Black Swan', title: 'Black Swan: le code osservate', lede: thesis('swan'), body: <>
      <Kpis><Kpi label="Settimana peggiore" value={frac(wk.s.worst, 1, true)} sub={`${num(Math.abs((wk.s.worst - wk.s.mean) / wk.s.sd), 1)} deviazioni standard`} /><Kpi label={`Oltre ${num(c.z, 1)}σ, osservate`} value={it(seen)} sub={`attese dalla normale ${num(exp, 2)}`} /><Kpi label="Probabilità di vederle per caso" value={frac(1 - below, 1)} sub="se la curva fosse a campana" /><Kpi label="Curtosi in eccesso" value={num(wk.s.excess, 1)} sub={`normale 0; asimmetria ${num(wk.s.skew, 1)}`} /><Kpi label="Peso di una sola settimana" value={frac(wk.s.dominance, 0)} sub={`del quarto momento, su ${it(n)}`} /></Kpis>
      <div className="g-wide"><Box title="Probabilità di una settimana peggiore di x deviazioni standard"><Lines numericX height={330} yWidth={96} label="Code osservate e curva a campana" data={Array.from({ length: 21 }, (_, j) => { const x = 1 + j * 0.2; return { x, o: lg(wk.s.beyond(x) / n), n: lg(tailProbability(-x, 'normal')) }; })} series={[{ key: 'n', name: 'Curva a campana', color: INK.grey }, { key: 'o', name: 'Osservato', color: INK.navy }]} fmt={(v) => one(10 ** v)} xFmt={(x) => `${num(Number(x), 1)}σ`} /></Box>
        <div className="stack"><Box title="Le cinque settimane peggiori"><T head={['Settimana al', 'Rendimento', 'Distanza']} rows={wk.low.map((y) => [day(y.d), frac(y.v, 1, true), `${num((y.v - wk.s.mean) / wk.s.sd, 1)}σ`])} /></Box><Box title="Poche settimane decidono anche i guadagni"><T head={['Settimane migliori tolte', 'Guadagno totale']} rows={[0, 5, 10, 20].map((q) => [q, frac(wk.lack(q), 0, true)])} /></Box><p className="note">La linea osservata si ferma dove finiscono i dati. Oltre quel punto nessuna settimana è avvenuta: non prova che non possa avvenire.</p></div></div></> }); }
  out.push({ section: 'Black Swan', title: `Black Swan: il flusso di uno shock`, lede: 'Da un evento ai pilastri, fino ai singoli strumenti: lo spessore è il denaro perso.', body: <section className="panel on-dark flusso"><SwanFlow p={p} a={a} /></section> });
  out.push({ section: 'Black Swan', title: 'Black Swan: mille anni simulati', lede: 'Ogni punto è un anno possibile, estratto con code grasse: in oro quelli oltre la soglia.', body: <><section className="panel on-dark anni"><YearsField fixed mu={a.ret} vol={a.risk.vol} capital={p.capital} /></section><div className="g-2 even"><Box title="Probabilità esatta di un anno peggiore"><T className="dense" head={['Perdita oltre', 'Code grasse', 'Curva a campana', 'Rapporto']} rows={[-0.2, -0.3, -0.4, -0.5].map((x) => { const z = (x - a.ret) / a.risk.vol, f5 = tailProbability(z, 't5'), g = tailProbability(z, 'normal'); return [frac(-x, 0), one(f5), one(g), `${num(f5 / g, f5 / g < 10 ? 1 : 0)} volte`]; })} /></Box><p className="note"><b>Mille anni non bastano.</b> Oltre il 30% i punti sono così pochi che i due conteggi possono coincidere per caso. La probabilità esatta con code grasse è però {num(tailProbability((-0.3 - a.ret) / a.risk.vol, 't5') / tailProbability((-0.3 - a.ret) / a.risk.vol, 'normal'), 1)} volte più alta, e il divario esplode oltre. È il problema di Taleb: gli eventi che contano di più sono quelli su cui i dati dicono di meno.</p></div></> });
  const rf = PUBLISHED.riskFree / 100, K = c.strike / 100, cov = c.cover / 100, hedge = (x: number) => protectedReturn(x, cov, K, c.iv / 100, rf), price = cov * putPrice(K, c.iv / 100, rf);
  out.push({ section: 'Black Swan', title: 'Black Swan: proteggersi invece di prevedere', lede: 'Una perdita piccola e certa in cambio di un limite alla perdita enorme.', body: <div className="g-wide">
    <Box title="Rendimento a un anno, con e senza put"><Lines numericX height={400} label="Con e senza protezione" data={Array.from({ length: 41 }, (_, j) => { const x = -60 + j * 2.5; return { x, a: x, b: hedge(x / 100) * 100 }; })} series={[{ key: 'a', name: 'Senza', color: INK.grey }, { key: 'b', name: 'Con protezione', color: INK.navy }]} fmt={(v) => pct(v, 0)} xFmt={(x) => pct(Number(x), Number(x) % 1 ? 1 : 0, true)} /></Box>
    <div className="stack"><Params original={c.cover === 100 && c.strike === 80 && c.iv === 22} rows={[['Copertura', `${c.cover}%`], ['Strike', `${c.strike}%`], ['Volatilità implicita', `${c.iv}% (ipotesi)`], ['Tasso', pct(PUBLISHED.riskFree)], ['Costo annuo', `${pct(price * 100, 2)}, cioè ${eurM(price * p.capital)}`]]} />
      <Box title="Esempi"><T head={['Mercato', 'Senza', 'Con protezione']} rows={[-0.6, -0.4, -0.2, 0, a.ret, 0.2].map((x) => [x === a.ret ? 'Anno atteso' : x === 0 ? 'Fermo' : x < 0 ? 'Caduta' : 'Rialzo', frac(x, 1, true), frac(hedge(x), 1, true)])} /></Box>
      <p className="note">Il prezzo viene da Black-Scholes, che presume proprio la curva a campana criticata qui: una put vera, così lontana dal prezzo, costerebbe di solito di più. Il portafoglio del report non contiene opzioni.</p></div></div> });

  /* Taleb, method, data */
  out.push({ section: 'Lettura critica', title: 'I modelli davanti alle code grasse', lede: 'Ogni strumento di questo dossier vale entro un’ipotesi: qui è scritta accanto a ciò che le sfugge.', body: <>
    <Box title="Che cosa presume, che cosa non vede, come lo si mostra"><T n={4} className="wrap" head={['Strumento', 'Presume', 'Che cosa gli sfugge', 'Come lo mostra il dossier']} rows={[
      ['Covarianza e volatilità', 'Che il passato recente descriva il rischio futuro', 'Con code grasse la varianza stimata è instabile e dipende da poche osservazioni', wk ? `Una sola settimana pesa il ${frac(wk.s.dominance, 0)} del quarto momento` : 'Shock di correlazione'],
      ['Black-Litterman', 'Media e varianza bastano; la fiducia nelle view è misurabile', 'Gli errori sulla media passano nei pesi; un evento mai visto non entra in nessuna view', 'Dieci casi con una sola ipotesi cambiata'],
      ['Monte Carlo', 'Settimane indipendenti, media e volatilità costanti', 'Crisi che si alimentano da sole, salti e cambi di regime', 'Tre modelli e tre orizzonti; bootstrap di settimane vere'],
      ['VaR e CVaR', 'Una forma nota della distribuzione', 'Il VaR tace su quanto si perde oltre la soglia; il CVaR dipende da pochi casi estremi', 'CVaR accanto a ogni VaR; percorso peggiore dichiarato'],
      ['Stress test', 'Che gli scenari scelti siano quelli giusti', 'Un evento che si può elencare prima è, per Taleb, al massimo un cigno grigio', 'Crisi reali e ipotetiche, senza assegnare probabilità'],
      ['Protezione con put', 'Prezzi Black-Scholes e un venditore che paga', 'Costo vero più alto e rischio di controparte', 'Volatilità implicita dichiarata come ipotesi'],
    ]} /></Box>
    <div className="g-2 even"><Box title="Il portafoglio riletto con Taleb"><ul className="points"><li>Non è un bilanciere: tiene il {pct(classWeight(p.weights, 'Equity'), 0)} in azioni e solo il {pct(pillarWeight(p.weights, 'income'), 0)} in reddito e liquidità. In un crollo vero perde molto.</li><li>I limiti per titolo e per tema riducono la fragilità a un singolo errore, non a una caduta di tutto il mercato.</li><li>Senza opzioni non ci guadagna mai dal disordine: è al più robusto, non antifragile.</li></ul></Box>
      <Box title="Che cosa si può concludere"><ul className="points"><li>I numeri servono a confrontare scelte sotto le stesse ipotesi, non a prevedere.</li><li>Conta più la perdita che si riesce a sopportare della probabilità che le si assegna.</li><li>Dove i modelli non concordano, la differenza è l’informazione utile.</li></ul></Box></div></> });
  const mm = p.basis === 'market' ? marketModel(p.cov) : null, h0 = PANEL && summary(toReturns(backtest(PANEL.rets, ORIGINAL_VEC, 'quarterly', cost)), WEEKS, PUBLISHED.riskFreeHistorical / 100);
  out.push({ section: 'Metodologia', title: 'Metodologia e ipotesi', lede: 'Tutto ciò che serve per rifare i conti.', body: <div className="g-2 even">
    <div className="stack"><Box title="Formule"><dl className="defs"><dt>Rendimenti</dt><dd>semplici, settimanali, in euro; dividendi inclusi</dd><dt>Covarianza</dt><dd>{p.basis === 'market' ? COV_NAME[p.cov] : 'calibrata sul report'}, × 52{mm ? `; shrinkage delle correlazioni ${frac(mm.shrinkage)}, autovalore minimo ${num(mm.minEigen, 3)}` : ''}</dd><dt>Quota di rischio</dt><dd>wᵢ(Σw)ᵢ ÷ wᵀΣw</dd><dt>Sharpe</dt><dd>(rendimento − tasso) ÷ volatilità; tasso {pct(PUBLISHED.riskFree)} atteso, {pct(PUBLISHED.riskFreeHistorical)} storico</dd><dt>VaR a 1 anno</dt><dd>zσ − μ, con Student-t a 5 gradi di libertà</dd><dt>Black-Litterman</dt><dd>Ω = diag[(1 − c) ÷ c · τ₀pΣpᵀ], τ₀ = 0,05; pesi da max wᵀμ − (δ ÷ 2)wᵀΣw</dd><dt>Monte Carlo</dt><dd>rₜ = m + Lz√((ν − 2) ÷ χ²ᵥ), LLᵀ = Σ ÷ 52, m = (1 + μ)^(1/52) − 1</dd><dt>Bootstrap</dt><dd>blocchi circolari di settimane consecutive</dd></dl></Box>
      {h0 && mm && <Box title="Report e prezzi reali a confronto, pesi originali"><T head={['Misura', 'Report', 'Ricalcolato']} rows={[['Volatilità attesa', pct(PUBLISHED.expectedVol), frac(o.risk.vol)], ['Correlazione media', num(PUBLISHED.meanCorrelation), num(meanCorrelation(mm.corr))], ['Sharpe storico', num(PUBLISHED.sharpeHistorical), num(h0.sharpe)], ['Drawdown massimo', pct(PUBLISHED.maxDrawdown), `${frac(h0.maxDD)}, senza COVID`], ['Settimane', it(PUBLISHED.weeks), it(PANEL!.rets[0].length)]]} /></Box>}</div>
    <Box title="Ipotesi dichiarate"><ol className="points"><li>Il rendimento atteso dell’{pct(PUBLISHED.expectedReturn)} viene dal report; quelli dei singoli strumenti sono impliciti nei pesi.</li><li>Il prior di Black-Litterman è ricostruito, perché il report non lo pubblica.</li><li>Volatilità e correlazioni sono costanti dentro ogni simulazione.</li><li>La media è trattata come nota: il suo errore di stima non è incluso.</li><li>Il costo di {num(p.slippage, 0)} punti base per scambio e la commissione del {pct(p.fee, 2)} sono ipotesi. Imposte escluse.</li><li>Il cambio è quello di riferimento BCE; le borse chiudono a ore diverse, effetto attenuato dalla frequenza settimanale.</li><li>Il bilancio storico applica i pesi di oggi al passato: contiene il senno di poi.</li><li>Gli shock ipotetici sono cifre tonde scelte per la piattaforma, non stime.</li><li>I drawdown sono misurati su chiusure settimanali e sottostimano quelli giornalieri.</li><li>Le simulazioni sono riproducibili: stesso seme ({f.seed}), stesso risultato.</li></ol></Box></div> });
  if (MARKET && real) {
    const src = [...HOLDINGS.map((h) => ({ id: h.id, name: h.name, color: PILLAR[h.pillar].color })), { id: 'benchmark', name: 'MSCI World (confronto)', color: INK.gold }];
    out.push({ section: 'Dati', title: 'Dati e provenienza', lede: `${MARKET.source}; ${MARKET.fxSource.charAt(0).toLowerCase() + MARKET.fxSource.slice(1)}. Aggiornati al ${day(MARKET.asOf)}, scaricati il ${day(MARKET.generatedAt)}.`, body: <Box title="Serie usate"><T n={5} className="dense" head={['Strumento', 'Ticker', 'Denominazione della fonte', 'Valuta', 'Prima settimana', 'Settimane']} rows={src.map((x) => { const y = MARKET!.meta[x.id]; return [<><Swatch color={x.color} />{x.name}{y?.proxy ? ' †' : ''}</>, y?.ticker ?? 'assente', y?.name ?? '–', y?.currency ?? '–', y ? day(y.first) : '–', it(MARKET!.series[x.id]?.filter((v) => v !== null).length ?? 0)]; })} /><p className="hint">† Sostituto dichiarato. {[...new Set(Object.values(MARKET.meta).flatMap((y) => (y.proxy ? [y.proxy] : [])))].join('. ')}.</p></Box> });
  }
  out.push({ section: 'Fonti', title: 'Registro, bibliografia e avvertenza', body: <div className="g-2 even">
    <Box title="Bibliografia"><ol className="biblio"><li>Black F., Litterman R. (1992). Global Portfolio Optimization. <i>Financial Analysts Journal</i>, 48(5), 28–43.</li><li>Black F., Scholes M. (1973). The Pricing of Options and Corporate Liabilities. <i>Journal of Political Economy</i>, 81(3), 637–654.</li><li>Idzorek T. (2005). <i>A Step-by-Step Guide to the Black-Litterman Model</i>. Ibbotson Associates.</li><li>Ledoit O., Wolf M. (2004). A Well-Conditioned Estimator for Large-Dimensional Covariance Matrices. <i>Journal of Multivariate Analysis</i>, 88(2), 365–411.</li><li>Politis D. N., Romano J. P. (1992). A Circular Block-Resampling Procedure for Stationary Data. In <i>Exploring the Limits of Bootstrap</i>, Wiley.</li><li>Rockafellar R. T., Uryasev S. (2000). Optimization of Conditional Value-at-Risk. <i>Journal of Risk</i>, 2(3), 21–41.</li><li>Taleb N. N. (2007). <i>The Black Swan</i>. Random House.</li><li>Taleb N. N. (2012). <i>Antifragile</i>. Random House.</li><li>Taleb N. N. (2020). <i>Statistical Consequences of Fat Tails</i>. STEM Academic Press.</li><li><i>Resilient Growth</i>, presentazione e report interattivo del team, dicembre 2026.</li></ol></Box>
    <div className="stack">{MARKET && <Box title="Avvisi del registro di ingestione"><ul className="points small">{MARKET.log.filter((l) => l.level !== 'info').map((l, i) => <li key={i}>{HOLDING[l.id]?.name ?? l.id}: {itText(l.msg)}.</li>)}<li>{MARKET.log.filter((l) => l.level === 'info').length} note informative su giorni senza prezzo, esclusi e mai riempiti.</li></ul></Box>}
      <Box title="Riprodurre il dossier"><dl className="defs"><dt>Prezzi</dt><dd><code>npm run data</code></dd><dt>Pagina</dt><dd><code>npm run build:giuria</code></dd><dt>PDF</dt><dd><code>npm run pdf</code></dd><dt>Verifiche</dt><dd><code>npm test</code></dd></dl></Box>
      <Box title="Avvertenza"><p>{DISCLAIMER} I risultati sono stime e simulazioni: non sono previsioni, né un invito a comprare o vendere. I rendimenti passati non garantiscono quelli futuri.</p></Box></div></div> });
  return out;
}

const KEY = 'unica-dossier.v1', FIELDS = [['autori', 'Autori'], ['corso', 'Corso'], ['docente', 'Docente'], ['data', 'Data']] as const;
type Names = Record<(typeof FIELDS)[number][0], string>;
const saved = (): Names => { const none = { autori: '', corso: '', docente: '', data: '' }; try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return Object.fromEntries(Object.keys(none).map((k) => [k, typeof s?.[k] === 'string' ? s[k] : ''])) as Names; } catch { return none; } };

export function Dossier({ p }: { p: Portfolio }) {
  const c = useControls();
  const [names, setNames] = useState(saved);
  const write = (k: keyof Names, v: string) => { const n = { ...names, [k]: v }; setNames(n); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* kept for this visit only */ } };
  // One background task per model, side by side. The first result is the simulation set in the slide.
  const tasks = [useTask<MvResult[]>(), useTask<MvResult[]>(), useTask<MvResult[]>()], [x, y, z] = tasks;
  const plan = useMemo(() => {
    const own = mcInput(p, c); if (!own) return null;
    const lists = METHODS.map((method) => (method === 'bootstrap' && !PANEL ? [] : YEARS.map((years) => mcInput(p, c, { method, years, monthly: 0 })!)));
    // Often the slide shows one of the nine comparison cases: no need to run it twice.
    const row = METHODS.indexOf(own.method), col = own.monthly ? -1 : YEARS.indexOf(own.years);
    if (col < 0) lists[row].push(own);
    return { lists, row, col: col < 0 ? lists[row].length - 1 : col };
  }, [p.current, p.model, p.capital, p.slippage, p.fee, c.mc, c.mcMethod, c.recentre, c.mcReb]);
  useEffect(() => { plan?.lists.forEach((inputs, i) => (inputs.length ? tasks[i].run({ kind: 'mvs', inputs }) : tasks[i].clear())); }, [plan, x.run, y.run, z.run]);
  const result = useMemo(() => {
    if (!plan) return null;
    const got = [x, y, z].map((t, i) => (!plan.lists[i].length ? [] : t.done?.kind === 'mvs' && t.done.inputs === plan.lists[i] ? t.result : null));
    return got.every((g) => g !== null) ? [got[plan.row]![plan.col], ...got.flatMap((g) => g!.slice(0, YEARS.length))] : null;
  }, [plan, x.result, y.result, z.result]);
  const error = x.error ?? y.error ?? z.error;
  const lab = useMemo(() => { const base = buildModel({ volOverrides: {}, muOverrides: {}, imported: p.imported }).model; return base && { base, sens: sensitivity(base) }; }, [p.imported]);
  const body = useMemo(() => (lab && result && p.current && p.model && p.original ? pages(p, p.current, p.model, p.original, c, result, lab.base, lab.sens) : null), [lab, result, p.current, p.model, p.original, p.shock, p.shockName, p.weights, c]);
  // Fit the fixed A4 sheets to narrow screens; paper ignores this.
  const [k, setK] = useState(1);
  useEffect(() => { const f = () => setK(Math.min(1, (document.documentElement.clientWidth - 20) / 1123)); f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  useEffect(() => { document.documentElement.classList.add('dossier'); return () => { document.documentElement.classList.remove('dossier', 'dossier-ready'); }; }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('dossier-ready', !!body);
    if (!body || !location.hash.endsWith('?stampa')) return;
    // Charts measure their box first, then draw.
    const t = setTimeout(() => { history.replaceState(null, '', location.hash.replace('?stampa', '')); window.print(); }, 600);
    return () => clearTimeout(t);
  }, [body]);

  const all = body ?? [], total = all.length + 2, a = p.current, r = result?.[0];
  const covid = MARKET && a ? replay(MARKET, CRISES[0], a.w, p.slippage / 1e4, 26) : null, risk = a ? pillarRisk(a) : [];
  const top = PILLARS.map((x, i) => ({ x, r: risk[i] })).sort((u, v) => v.r - u.r).slice(0, 3);
  const Sheet = (n: number, section: string, content: ReactNode, cls = '') => (
    <section key={n} className={`sheet ${cls}`} aria-label={`Pagina ${n}: ${section}`}><header className="sheet-top"><span>UNICA, Resilient Growth</span><span>{section}</span></header><div className="sheet-body">{content}</div><footer className="sheet-foot"><span>{DISCLAIMER}</span><span>{n} / {total}</span></footer></section>
  );
  const problem = p.modelError ?? (!a ? 'I pesi devono sommare a 100%: correggili nella slide Struttura.' : error);
  return (
    <Still value>
      <div className="dossier-tools">
        <div><h1>Dossier PDF</h1><p>{body ? `${total} pagine A4 con i parametri impostati nelle slide.` : problem ?? 'Preparo grafici e simulazioni…'}</p></div>
        {FIELDS.map(([f, l]) => <label key={f}>{l}<input className="field" name={f} maxLength={160} value={names[f]} onChange={(e) => write(f, e.target.value)} /></label>)}
        <button type="button" className="btn btn-primary" disabled={!body} onClick={() => window.print()}>Salva in PDF</button>
        <p className="hint">Nella finestra di stampa scegli «Salva come PDF» e tieni attiva la grafica di sfondo. Se non si apre, apri il file UNICA.html direttamente in Chrome o Edge.</p>
      </div>
      {problem && <Notice tone="error">{problem}</Notice>}
      {body && a && r && <div className="sheets-fit" style={{ height: k < 1 ? total * 794 * k + total * 16 * k : undefined }}><div className="sheets" style={{ transform: k < 1 ? `scale(${k})` : undefined }}>
        {Sheet(1, 'Copertina', <div className="cover"><div><h2>Resilient Growth</h2><p className="cover-sub">Dossier quantitativo del portafoglio: Black-Litterman, Monte Carlo, stress test e Black Swan</p>
          <dl className="cover-names">{FIELDS.filter(([f]) => names[f].trim()).map(([f, l]) => <div key={f}><dt>{l}</dt><dd>{names[f]}</dd></div>)}<div><dt>Prezzi</dt><dd>{p.basis === 'market' && MARKET ? `reali, aggiornati al ${day(MARKET.asOf)}` : 'assenti: rischio calibrato sul report'}</dd></div><div><dt>Portafoglio</dt><dd>{p.modified || p.edited ? 'modificato rispetto al report' : 'originale del report'}, {eurM(p.capital, 1)}</dd></div></dl></div>
          <nav aria-label="Indice"><h3>Indice</h3><ol>{[{ title: 'Sintesi' }, ...all].map((x, i) => <li key={i}><span>{x.title}</span><span>{i + 2}</span></li>)}</ol></nav></div>, 'is-cover')}
        {Sheet(2, 'Sintesi', <><div className="sheet-title"><h2>Sintesi</h2><p>Sei domande, la risposta in numeri e dove verificarla.</p></div>
          <Box title="Risultati"><T n={3} className="wrap answers" head={['Domanda', 'Risposta', 'Pagina']} rows={[
            ['Quanto può oscillare?', <><b>{frac(a.risk.vol)}</b> di volatilità attesa l’anno. In un anno su venti la perdita stimata supera il {frac(a.var95)}; in media, in quegli anni, è del {frac(a.cvar95)}.</>, 'Rendimento e rischio'],
            ['Da dove viene il rischio?', <><b>{pct(top.reduce((s, x) => s + x.r, 0), 0)}</b> da tre pilastri ({top.map((q) => q.x.name).join(', ')}), che usano il {pct(top.reduce((s, q) => s + pillarWeight(p.weights, q.x.id), 0), 0)} del capitale.</>, 'Struttura del portafoglio'],
            ['Quanto contano le opinioni del team?', <>Molto: dimezzare la fiducia nelle view farebbe scambiare il <b>{frac(lab!.sens.find((x) => x.name === 'Fiducia dimezzata')!.traded, 0)}</b> del capitale (acquisti più vendite); togliere la sola view sull’oro il {frac(lab!.sens.find((x) => x.name.includes('oro'))!.traded, 0)}.</>, 'Black-Litterman: che cosa succede se…'],
            [`Quanto può valere tra ${num(r.input.years, r.input.years % 1 ? 2 : 0)} anni?`, <>Da <b>{eurM(r.finals[0])}</b> a <b>{eurM(r.finals[6])}</b> in nove casi su dieci, con mediana {eurM(r.finals[3])}. Finisce in perdita il {frac(r.probLoss, 0)} dei percorsi.</>, 'Monte Carlo'],
            ...(covid ? [['E in una crisi vera?', <>Nel crollo COVID gli stessi pesi avrebbero perso il <b>{frac(-covid.loss)}</b>, contro il {frac(-covid.bench)} di MSCI World.</>, 'Stress test: crisi reali']] : []),
            ['Ci si può fidare delle probabilità?', <>Solo in parte: le settimane estreme sono più frequenti di quanto preveda la curva a campana. Per questo ogni stima è affiancata ai suoi limiti.</>, 'I modelli davanti alle code grasse'],
          ].map(([q, x, t]) => [<b key="q">{q}</b>, x, `p. ${all.findIndex((y) => y.title === t) + 3}`])} /></Box>
          <div className="g-2 even"><Box title="Che cosa è reale"><ul className="points"><li>{MARKET && PANEL ? `Prezzi settimanali di 24 strumenti e di MSCI World, ${it(PANEL.rets[0].length)} settimane comuni.` : 'Nessun prezzo in questo file.'}</li><li>Pesi, view, limiti e rendimento atteso: dal report del team.</li></ul></Box><Box title="Che cosa è ipotesi"><ul className="points"><li>Forma delle distribuzioni, costi di scambio, shock ipotetici, volatilità implicita della protezione.</li><li>Il prior di Black-Litterman, ricostruito.</li></ul></Box></div></>)}
        {all.map((x, i) => Sheet(i + 3, x.section, <><div className="sheet-title"><h2>{x.title}</h2>{x.lede && <p>{x.lede}</p>}</div>{x.body}</>))}
      </div></div>}
    </Still>
  );
}
