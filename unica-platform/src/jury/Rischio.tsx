import { useDeferredValue, useMemo } from 'react';
import { drawdowns, episodes, historicalVar, summary, toReturns, versus, type Episode } from '../analytics/series';
import { INK, Lines, Switches, useSeries } from '../charts/charts';
import { Gate } from '../components/Gate';
import { Scroll, Seg } from '../components/ui';
import { PUBLISHED } from '../data/portfolio';
import type { Vec } from '../engine/linalg';
import { backtest, type Rebalance, WEEKS } from '../engine/market';
import { ORIGINAL_VEC } from '../engine/model';
import { parametricVar, type Confidence, type Tail } from '../engine/risk';
import { day, frac, it, num, pct } from '../utils/format';
import { usePortfolio, type Portfolio } from '../utils/store';
import { Card, Frame, Keep, Kpi, Kpis, NoMarket, Table, usePresenting } from './kit';
import { benchName, cautions, source, useControl, weeksOf } from './shared';

export const month = (d: string) => new Date(d).toLocaleDateString('it-IT', { month: 'short', year: '2-digit' });
const RF = PUBLISHED.riskFreeHistorical / 100;

/** The weights replayed over a stretch of real prices, next to the original ones and the market. */
export function history(p: Portfolio, reb: Rebalance, period: [string, string] | null) {
  const P = p.panel, w = p.current?.w;
  if (!P || !w) return null;
  const [a, b] = weeksOf(P.dates, period), cut = P.rets.map((r) => r.slice(a, b)), dates = P.dates.slice(a, b + 1), bench = P.bench?.slice(a, b) ?? null;
  const line = (path: Vec) => { const r = toReturns(path); return { path, r, s: summary(r, WEEKS, RF), dd: drawdowns(r).path, vs: bench && versus(r, bench, WEEKS), falls: episodes(path) }; };
  const run = (x: Vec) => line(backtest(cut, x, reb, p.slippage / 1e4, p.fee / 100));
  const now = run(w), was = p.reweighted ? run(ORIGINAL_VEC) : null, world = bench && line(bench.reduce((s, r) => [...s, s[s.length - 1] * (1 + r)], [1]));
  return { dates, n: cut[0].length, whole: a === 0 && b === P.dates.length - 1, now, was, world,
    value: dates.map((x, i) => ({ x, n: now.path[i] * 100, o: was ? was.path[i] * 100 : null, w: world ? world.path[i] * 100 : null })), fall: dates.map((x, i) => ({ x, n: now.dd[i] * 100, o: was ? was.dd[i] * 100 : null, w: world ? world.dd[i] * 100 : null })) };
}
const HORIZONS: { key: string; label: string; years: number; tail: Tail }[] = [{ key: 'wn', label: '1 settimana, normale', years: 1 / WEEKS, tail: 'normal' }, { key: 'wt', label: '1 settimana, Student-t', years: 1 / WEEKS, tail: 't5' }, { key: 'yn', label: '1 anno, normale', years: 1, tail: 'normal' }, { key: 'yt', label: '1 anno, Student-t', years: 1, tail: 't5' }];
/** Observed and modelled thresholds side by side, always over the same horizon. */
export function lossRows(p: Portfolio, r: Vec | null) {
  const a = p.current!, cells = (f: (c: Confidence) => { var: number; cvar: number } | null) => ([95, 99] as const).flatMap((c) => { const v = f(c); return v ? [frac(-v.var), frac(-v.cvar)] : ['–', '–']; });
  return [
    // Under a hundred weeks one week in a hundred has not been seen yet.
    ...(r ? [{ key: 'h', cells: ['1 settimana, osservato', ...cells((c) => (r.length * (100 - c) >= 100 ? historicalVar(r, c) : null))] }] : []),
    ...HORIZONS.map((h) => ({ key: h.key, cells: [h.label, ...cells((c) => parametricVar(a.ret, a.risk.vol, h.years, c, h.tail))] })),
  ];
}
export const LOSS_HEAD = ['Orizzonte e metodo', 'VaR 95%', 'CVaR 95%', 'VaR 99%', 'CVaR 99%'];
/** Weeks from the peak to the low and back up; a plus means that the way up is not over. */
export const spell = (e: Episode, n: number) => `${e.low - e.from}\u00a0giù, ${e.to === null ? `${n - 1 - e.low}+` : e.to - e.low}\u00a0su`;

export function Rischio() {
  const p = usePortfolio(), show = usePresenting();
  const [period, setPeriod] = useControl('period');
  const [reb, setReb] = useControl('rebalance');
  const late = useDeferredValue(period), bench = benchName(p);
  const h = useMemo(() => history(p, reb, late), [p.panel, p.current, p.reweighted, p.slippage, p.fee, reb, late]);
  const names = [...(p.reweighted ? [{ key: 'o', name: 'Originale', color: INK.grey }] : []), { key: 'n', name: p.reweighted ? 'Attuale' : 'Portafoglio', color: INK.navy }, ...(h?.world ? [{ key: 'w', name: bench, color: INK.gold }] : [])];
  const legend = useSeries(names), all = p.panel?.dates ?? [], last = all.length - 1;
  const preset = !period ? 'all' : (['260', '156', '52'].find((n) => period[1] === all[last] && period[0] === all[last - Number(n)]) ?? ''), back = (n: string) => setPeriod(n === 'all' ? null : [all[Math.max(0, last - Number(n))], all[last]]);
  // A few weeks before the peak and after the recovery, so the fall is seen in its surroundings.
  const zoom = (e: Episode) => { const at = all.indexOf(h!.dates[0]); setPeriod([all[Math.max(0, at + e.from - 6)], all[Math.min(last, at + (e.to ?? h!.n) + 6)]]); };
  const falls = h ? h.now.falls.slice(0, show ? 4 : 5) : [];
  return (
    <Gate p={p}>{(a, _, o) => (
      <Frame id="rischio" pick={h && <Seg label="Periodo" value={preset} onChange={back} options={[{ id: 'all', label: 'Tutto' }, { id: '260', label: '5 anni' }, { id: '156', label: '3 anni' }, { id: '52', label: '1 anno' }]} />}
        basis={[source.prices(p), ['historical', 'Pesi di oggi applicati al passato, costi inclusi: nessuno li ha tenuti davvero in quegli anni.'], source.risk(p), source.expected(p)]} cautions={cautions(p)}
        kpis={<Kpis>
          <Kpi label="Rendimento storico annuo" value={h ? frac(h.now.s.annual) : '–'} sub={h?.world ? `${bench} ${frac(h.world.s.annual)}` : undefined} hint="Composto. Strumenti scelti conoscendo già i risultati: è un limite massimo, non una previsione" />
          <Kpi label="Rendimento atteso annuo" value={frac(a.ret)} sub={p.reweighted || p.edited ? `originale ${frac(o.ret)}` : 'stima del report'} hint="Black-Litterman: non deriva dalla storia" />
          <Kpi label="Volatilità storica" value={h ? frac(h.now.s.vol) : '–'} sub={`attesa ${frac(a.risk.vol)}`} />
          <Kpi label="Drawdown massimo" value={h ? frac(h.now.s.maxDD) : '–'} tone="text-loss" sub={h?.world ? `${bench} ${frac(h.world.s.maxDD)}` : undefined} hint="Su chiusure settimanali" />
          <Kpi label="Sharpe storico" value={h ? num(h.now.s.sharpe) : '–'} sub={`atteso ${num(a.sharpe)}${h?.world ? `; ${bench} ${num(h.world.s.sharpe)}` : ''}`} hint={`Media aritmetica annualizzata, tasso ${num(PUBLISHED.riskFreeHistorical, 1)}% per la storia e ${num(PUBLISHED.riskFree, 1)}% per l’atteso`} />
        </Kpis>}
        details={<>
          <p><b>Drawdown</b> = V ÷ massimo precedente − 1. <b>Sharpe</b> = (media settimanale × 52 − 1,5%) ÷ volatilità; <b>Sortino</b> divide per la sola volatilità al ribasso. <b>Tracking error</b> = deviazione standard annua di rₚ − r<sub>b</sub>; <b>information ratio</b> = extrarendimento medio ÷ tracking error. <b>Beta</b> = Cov(rₚ, r<sub>b</sub>) ÷ Var(r<sub>b</sub>).</p>
          <p><b>VaR</b>: la soglia superata una volta su 20 (95%) o su 100 (99%). <b>CVaR</b>: la perdita media quando la soglia è superata. I valori osservati sono settimanali; quelli a un anno esistono solo come stima, perché sei anni di storia contengono appena sei anni indipendenti. Confronta quindi righe con lo stesso orizzonte.</p>
          <label className="check">Ribilanciamento nella simulazione storica <Seg label="Ribilanciamento" value={reb} onChange={setReb} options={[{ id: 'quarterly', label: 'Trimestrale' }, { id: 'weekly', label: 'Settimanale' }, { id: 'never', label: 'Mai' }]} /></label>
        </>}>
        <div className="split wide">
          <Keep on={[h, legend.off.join(), show, bench, p.reweighted, period]}><Card title="Andamento storico" kind="historical" right={h && <span className="dates"><input type="date" className="field" aria-label="Dal" min={all[0]} max={all[last]} value={h.dates[0]} onChange={(e) => e.target.value && setPeriod([e.target.value, h.dates.at(-1)!])} />–<input type="date" className="field" aria-label="Al" min={all[0]} max={all[last]} value={h.dates.at(-1)} onChange={(e) => e.target.value && setPeriod([h.dates[0], e.target.value])} /></span>}>
            {h ? <>
              {names.length > 1 && <Switches series={names} off={legend.off} toggle={legend.toggle} />}
              <h3 className="axis">Valore di 100 investiti</h3>
              <Lines label="Valore di 100 investiti all’inizio del periodo" sync="storia" bare off={legend.off} data={h.value} series={names} xFmt={(x) => day(String(x))} fmt={(v) => num(v, v < 1000 ? 1 : 0).replace(/,0$/, '')} height={330} onRange={(x, y) => setPeriod([String(x), String(y)])} />
              <h3 className="axis">Distanza dal massimo precedente (drawdown)</h3>
              <Lines label="Drawdown: distanza dal massimo precedente" sync="storia" off={legend.off} data={h.fall} series={names} xFmt={(x) => month(String(x))} fmt={(v) => pct(v, v % 1 ? 1 : 0)} height={198} onRange={(x, y) => setPeriod([String(x), String(y)])} />
              {!show && <p className="hint">{h.whole ? 'Trascina sul grafico per ingrandire un periodo: tutte le misure si ricalcolano.' : `${it(h.n)} settimane: tutte le misure storiche riguardano solo questo periodo.`}{!h.whole && <> <button type="button" className="link" onClick={() => setPeriod(null)}>Torna a tutta la storia</button></>}</p>}
            </> : <NoMarket what="L’andamento storico" />}
          </Card></Keep>
          <div className="view">
            <Card title="Perdite possibili, osservate e stimate"><Scroll><Table caption="VaR e CVaR per orizzonte e metodo" head={LOSS_HEAD} rows={lossRows(p, h?.now.r ?? null)} /></Scroll></Card>
            {h?.now.vs && !show && <Card title={`Rispetto a ${bench}`} kind="historical"><Scroll><Table caption="Misure relative al mercato" head={['', p.reweighted ? 'Attuale' : 'Portafoglio', ...(h.was ? ['Originale'] : []), bench]} rows={[
              { key: 'so', cells: ['Indice di Sortino', num(h.now.s.sortino), ...(h.was ? [num(h.was.s.sortino)] : []), num(h.world!.s.sortino)] }, { key: 'b', cells: ['Beta', num(h.now.vs.beta), ...(h.was ? [num(h.was.vs!.beta)] : []), '1'] }, { key: 'c', cells: ['Correlazione', num(h.now.vs.correlation), ...(h.was ? [num(h.was.vs!.correlation)] : []), '1'] },
              { key: 't', cells: ['Tracking error', frac(h.now.vs.trackingError), ...(h.was ? [frac(h.was.vs!.trackingError)] : []), '–'] }, { key: 'i', cells: ['Information ratio', num(h.now.vs.information), ...(h.was ? [num(h.was.vs!.information)] : []), '–'] }]} /></Scroll></Card>}
            {h && <Card title="Le cadute peggiori" kind="historical">{falls.length ? <Scroll><Table caption="Cadute dal massimo, dalla più profonda" head={['Dal massimo del', 'Minimo', 'Recuperata', 'Perdita', 'Settimane']} rows={falls.map((e) => ({ key: h.dates[e.from], cells: [show ? day(h.dates[e.from]) : <button type="button" className="row link" title="Ingrandisci questo periodo" onClick={() => zoom(e)}>{day(h.dates[e.from])}</button>, day(h.dates[e.low]), e.to === null ? 'non ancora' : day(h.dates[e.to]), <span className="text-loss">{frac(e.depth)}</span>, spell(e, h.dates.length)] }))} /></Scroll> : <p className="text-muted">Nessuna caduta in questo periodo.</p>}</Card>}
          </div>
        </div>
      </Frame>)}</Gate>
  );
}
